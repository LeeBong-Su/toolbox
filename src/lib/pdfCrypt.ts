// PDF 비밀번호 걸기·풀기 (qpdf). qpdf를 실제로 돌리는 부분(runner)은 바깥에서 받는다:
// 브라우저는 웹 워커(src/workers/qpdf.worker.ts), 테스트는 node에서 같은 wasm

export interface QpdfResult {
  /** 0 성공, 3 경고와 함께 성공, 2 오류 */
  code: number;
  out: string;
  err: string;
  files: Record<string, Uint8Array | null>;
}
export type QpdfRunner = (args: string[], files: Record<string, Uint8Array>, outputs: string[]) => Promise<QpdfResult>;

export class PdfCryptError extends Error {
  constructor(
    message: string,
    readonly kind: 'password' | 'damaged' | 'input' | 'other',
  ) {
    super(message);
  }
}

export type PrintPerm = 'full' | 'low' | 'none';
export interface Permissions {
  print: PrintPerm;
  /** 텍스트·이미지 복사 */
  copy: boolean;
  /** 내용 편집 */
  modify: boolean;
  /** 주석·서명 */
  annotate: boolean;
  /** 양식 채우기 */
  fillForm: boolean;
  /** 쪽 추가·삭제·회전 */
  assemble: boolean;
}
export const ALL_ALLOWED: Permissions = { print: 'full', copy: true, modify: true, annotate: true, fillForm: true, assemble: true };

export interface EncryptOptions {
  /** 열 때 묻는 비밀번호 (비우면 누구나 열 수 있고 권한만 제한) */
  userPassword: string;
  /** 권한 비밀번호 (비우면 무작위 값: 제한을 아무도 못 풀게) */
  ownerPassword?: string;
  bits?: 256 | 128;
  permissions?: Permissions;
}

const IN = '/in.pdf';
const OUT = '/out.pdf';
const yn = (b: boolean) => (b ? 'y' : 'n');

/** 권한 비밀번호를 비웠을 때 쓰는 무작위 값 (32자) */
export function randomPassword(len = 32): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(len)), (b) => abc[b % abc.length]).join('');
}

export function buildEncryptArgs(o: EncryptOptions): { args: string[]; ownerPassword: string; generatedOwner: boolean } {
  const p = o.permissions ?? ALL_ALLOWED;
  const restricted = JSON.stringify(p) !== JSON.stringify(ALL_ALLOWED);
  if (!o.userPassword && !restricted) throw new PdfCryptError('열기 비밀번호를 넣거나 제한할 권한을 하나 이상 골라 주세요', 'input');
  const generatedOwner = !o.ownerPassword;
  const ownerPassword = o.ownerPassword || randomPassword();
  if (ownerPassword === o.userPassword && restricted) throw new PdfCryptError('권한 비밀번호가 열기 비밀번호와 같으면 열 수 있는 사람은 누구나 제한을 풀 수 있어요. 다르게 넣어 주세요', 'input');
  const bits = o.bits ?? 256;
  const args = [
    '--encrypt',
    `--user-password=${o.userPassword}`,
    `--owner-password=${ownerPassword}`,
    `--bits=${bits}`,
    ...(bits === 128 ? ['--use-aes=y'] : []),
    `--print=${p.print}`,
    `--extract=${yn(p.copy)}`,
    `--modify-other=${yn(p.modify)}`,
    `--annotate=${yn(p.annotate)}`,
    `--form=${yn(p.fillForm)}`,
    `--assemble=${yn(p.assemble)}`,
    '--',
    IN,
    OUT,
  ];
  return { args, ownerPassword, generatedOwner };
}

/** qpdf 오류 문구 → 한국어 */
export function explainQpdfError(err: string): PdfCryptError {
  const e = err.replace(/^(this\.program|qpdf):\s*/gm, '').replace(/\/in\.pdf:\s*/g, '').trim();
  if (/invalid password/i.test(e)) return new PdfCryptError('비밀번호가 맞지 않아요', 'password');
  if (/can't find PDF header|startxref|not a PDF|unable to find trailer|file is damaged/i.test(e)) return new PdfCryptError('PDF 파일이 아니거나 손상됐어요', 'damaged');
  return new PdfCryptError(`처리하지 못했어요: ${e.split('\n').filter(Boolean).slice(-1)[0] ?? '알 수 없는 오류'}`, 'other');
}

function takeOutput(r: QpdfResult): Uint8Array {
  // 3 = 경고는 있었지만 결과는 만들어짐
  const bytes = r.files[OUT];
  if ((r.code === 0 || r.code === 3) && bytes) return bytes;
  throw explainQpdfError(r.err);
}

export async function encryptPdf(run: QpdfRunner, pdf: Uint8Array, o: EncryptOptions) {
  const { args, ownerPassword, generatedOwner } = buildEncryptArgs(o);
  const r = await run(args, { [IN]: pdf }, [OUT]);
  return { bytes: takeOutput(r), ownerPassword, generatedOwner, warnings: r.code === 3 ? r.err.trim() : '' };
}

/** 비밀번호 풀기: 열기 비밀번호 또는 권한 비밀번호. 권한만 걸린 파일은 비밀번호 없이 풀린다 */
export async function decryptPdf(run: QpdfRunner, pdf: Uint8Array, password = '') {
  const r = await run(['--decrypt', `--password=${password}`, IN, OUT], { [IN]: pdf }, [OUT]);
  return { bytes: takeOutput(r), warnings: r.code === 3 ? r.err.trim() : '' };
}

export interface EncryptionInfo {
  encrypted: boolean;
  /** 보안 처리기 버전: 2·3 = RC4, 4 = AES-128 또는 RC4, 6 = AES-256 */
  revision?: number;
  method?: string;
  /** 비밀번호를 넣었을 때 그것이 권한 비밀번호였는지 */
  ownerPasswordUsed?: boolean;
  permissions?: Permissions;
}

const METHOD_LABEL: Record<string, string> = { AESv3: 'AES-256', AESv2: 'AES-128', RC4: 'RC4 (오래된 방식, 약함)', none: '없음' };

/** qpdf --show-encryption 출력 해석 */
export function parseShowEncryption(text: string): EncryptionInfo {
  if (/File is not encrypted/i.test(text)) return { encrypted: false };
  const get = (k: string) => new RegExp(`^${k}:\\s*(.+)$`, 'mi').exec(text)?.[1].trim();
  const allowed = (k: string) => get(k) === 'allowed';
  const R = Number(/^R = (\d+)/m.exec(text)?.[1]);
  const fileMethod = get('file encryption method') ?? get('stream encryption method') ?? '';
  return {
    encrypted: true,
    revision: Number.isFinite(R) ? R : undefined,
    method: METHOD_LABEL[fileMethod] ?? fileMethod,
    ownerPasswordUsed: /Supplied password is owner password/i.test(text),
    permissions: {
      print: allowed('print high resolution') ? 'full' : allowed('print low resolution') ? 'low' : 'none',
      copy: allowed('extract for any purpose'),
      modify: allowed('modify other'),
      annotate: allowed('modify annotations'),
      fillForm: allowed('modify forms'),
      assemble: allowed('modify document assembly'),
    },
  };
}

/** 암호화 정보 보기. 열기 비밀번호가 걸린 파일은 password가 있어야 한다 */
export async function inspectEncryption(run: QpdfRunner, pdf: Uint8Array, password = ''): Promise<EncryptionInfo> {
  const r = await run(['--show-encryption', `--password=${password}`, IN], { [IN]: pdf }, []);
  if (r.code !== 0 && r.code !== 3) throw explainQpdfError(r.err);
  return parseShowEncryption(r.out);
}

export const PERM_LABEL: Record<Exclude<keyof Permissions, 'print'>, string> = {
  copy: '내용 복사 (텍스트·이미지)',
  modify: '내용 편집',
  annotate: '주석·서명',
  fillForm: '양식 채우기',
  assemble: '쪽 추가·삭제·회전',
};
export const PRINT_LABEL: Record<PrintPerm, string> = { full: '인쇄 허용', low: '저화질 인쇄만', none: '인쇄 금지' };
