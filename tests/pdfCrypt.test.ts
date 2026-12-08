import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { ALL_ALLOWED, buildEncryptArgs, decryptPdf, encryptPdf, inspectEncryption, type QpdfRunner } from '@/lib/pdfCrypt';

// 브라우저 워커와 같은 qpdf wasm(12.2.0)을 node에서 돌리는 runner. 결과는 pdf.js(별도 구현)로 교차 확인
const require = createRequire(import.meta.url);
const createModule = require('@neslinesli93/qpdf-wasm');
const wasm = require.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm');
const dec = new TextDecoder();
const run: QpdfRunner = async (args, files, outputs) => {
  const out: number[] = [];
  const err: number[] = [];
  const q = await createModule({
    locateFile: () => wasm,
    noInitialRun: true,
    preRun: [(m: { FS: { init: (a: null, b: (c: number | null) => void, c: (c: number | null) => void) => void } }) => m.FS.init(null, (c) => c !== null && out.push(c), (c) => c !== null && err.push(c))],
  });
  for (const [n, d] of Object.entries(files)) q.FS.writeFile(n, d);
  let code: number;
  try {
    code = q.callMain(args);
  } catch (e) {
    code = (e as { status?: number }).status ?? 1;
  }
  const res: Record<string, Uint8Array | null> = {};
  for (const n of outputs) {
    try {
      res[n] = q.FS.readFile(n);
    } catch {
      res[n] = null;
    }
  }
  return { code, out: dec.decode(new Uint8Array(out)), err: dec.decode(new Uint8Array(err)), files: res };
};

// 3쪽짜리 PDF (각 쪽에 'a page n/3')
const plain = new Uint8Array(readFileSync('tests/fixtures/three-pages.pdf'));

async function openWithPdfjs(bytes: Uint8Array, password?: string) {
  try {
    const task = pdfjs.getDocument({ data: bytes.slice(), password, verbosity: 0 });
    const doc = await task.promise;
    const text = (await (await doc.getPage(2)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('');
    const perms = await doc.getPermissions();
    const n = doc.numPages;
    await task.destroy();
    return { ok: true as const, text, perms: perms ? [...perms].sort((a, b) => a - b) : null, n };
  } catch (e) {
    return { ok: false as const, name: (e as Error).name };
  }
}

describe('비밀번호 걸기', () => {
  it('AES-256 + 한글 열기 비밀번호: 비밀번호 없이는 안 열리고, 넣으면 내용 그대로', async () => {
    const r = await encryptPdf(run, plain, { userPassword: '비밀번호1234', ownerPassword: 'owner!@#' });
    expect(await openWithPdfjs(r.bytes)).toEqual({ ok: false, name: 'PasswordException' });
    expect(await openWithPdfjs(r.bytes, '틀림')).toEqual({ ok: false, name: 'PasswordException' });
    const o = await openWithPdfjs(r.bytes, '비밀번호1234');
    expect(o).toMatchObject({ ok: true, text: 'a page 2/3', n: 3 });
    const info = await inspectEncryption(run, r.bytes, '비밀번호1234');
    expect([info.revision, info.method, info.ownerPasswordUsed]).toEqual([6, 'AES-256', false]);
    expect((await inspectEncryption(run, r.bytes, 'owner!@#')).ownerPasswordUsed).toBe(true);
  });

  it('권한 제한: pdf.js가 읽는 권한 비트와 일치 (인쇄 저화질, 복사 금지)', async () => {
    const perms = { ...ALL_ALLOWED, print: 'low' as const, copy: false };
    const r = await encryptPdf(run, plain, { userPassword: '', ownerPassword: 'own', permissions: perms });
    // 열기 비밀번호가 없으니 그냥 열리고 권한만 제한된다
    const o = await openWithPdfjs(r.bytes);
    // PDF 권한 비트: 4 인쇄, 8 편집, 16 복사, 32 주석, 256 양식, 512 접근성, 1024 조립, 2048 고화질 인쇄
    expect(o).toMatchObject({ ok: true, perms: [4, 8, 32, 256, 512, 1024] });
    expect((await inspectEncryption(run, r.bytes)).permissions).toEqual(perms);
  });

  it('AES-128도 된다 (오래된 뷰어용)', async () => {
    const r = await encryptPdf(run, plain, { userPassword: 'pw', ownerPassword: 'own', bits: 128 });
    expect(await inspectEncryption(run, r.bytes, 'pw')).toMatchObject({ revision: 4, method: 'AES-128' });
    expect(await openWithPdfjs(r.bytes, 'pw')).toMatchObject({ ok: true, text: 'a page 2/3' });
  });

  it('권한 비밀번호를 비우면 무작위 32자, 입력 검사', () => {
    const a = buildEncryptArgs({ userPassword: 'u' });
    expect(a.generatedOwner).toBe(true);
    expect(a.ownerPassword).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(a.args).toContain(`--owner-password=${a.ownerPassword}`);
    expect(() => buildEncryptArgs({ userPassword: '' })).toThrow('열기 비밀번호');
    expect(() => buildEncryptArgs({ userPassword: 'x', ownerPassword: 'x', permissions: { ...ALL_ALLOWED, copy: false } })).toThrow('같으면');
  });
});

describe('비밀번호 풀기', () => {
  it('열기 비밀번호로 풀면 암호화가 완전히 없어진다', async () => {
    const enc = (await encryptPdf(run, plain, { userPassword: 'open-me', permissions: { ...ALL_ALLOWED, copy: false } })).bytes;
    const d = await decryptPdf(run, enc, 'open-me');
    expect(await openWithPdfjs(d.bytes)).toMatchObject({ ok: true, text: 'a page 2/3', perms: null, n: 3 });
    expect((await inspectEncryption(run, d.bytes)).encrypted).toBe(false);
  });
  it('틀린 비밀번호는 알아듣기 쉬운 오류', async () => {
    const enc = (await encryptPdf(run, plain, { userPassword: 'right' })).bytes;
    await expect(decryptPdf(run, enc, 'wrong')).rejects.toMatchObject({ kind: 'password', message: '비밀번호가 맞지 않아요' });
    await expect(inspectEncryption(run, enc)).rejects.toMatchObject({ kind: 'password' });
  });
  it('권한만 걸린 파일은 비밀번호 없이 제한이 풀린다', async () => {
    const enc = (await encryptPdf(run, plain, { userPassword: '', permissions: { ...ALL_ALLOWED, print: 'none' } })).bytes;
    const d = await decryptPdf(run, enc);
    expect(await openWithPdfjs(d.bytes)).toMatchObject({ ok: true, perms: null });
  });
  it('PDF가 아니면', async () => {
    await expect(decryptPdf(run, new TextEncoder().encode('hello'))).rejects.toMatchObject({ kind: 'damaged' });
  });
});
