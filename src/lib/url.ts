// URL 퍼센트 인코딩·디코딩, URL 분석

export type EncodeMode = 'component' | 'uri' | 'form';

export const ENCODE_LABEL: Record<EncodeMode, string> = {
  component: '값 (encodeURIComponent)',
  uri: '전체 URL (encodeURI)',
  form: '폼 (공백 → +)',
};

/**
 * - component: 쿼리 값처럼 URL 일부에 넣을 문자열. & = / ? 까지 전부 인코딩
 * - uri: 이미 완성된 URL. : / ? # & = 같은 구분 문자는 그대로 둔다
 * - form: application/x-www-form-urlencoded. component와 같고 공백만 +
 */
export function encodeUrl(text: string, mode: EncodeMode): string {
  try {
    if (mode === 'uri') return encodeURI(text);
    const out = encodeURIComponent(text);
    return mode === 'form' ? out.replace(/%20/g, '+') : out;
  } catch {
    throw new Error('인코딩할 수 없는 문자(짝이 맞지 않는 서로게이트)가 들어 있어요');
  }
}

export type Charset = 'auto' | 'utf-8' | 'euc-kr';

/** '%XX'는 바이트로, 나머지 문자는 UTF-8 바이트로 바꾼다. 잘못된 % 표기는 위치와 함께 에러 */
function percentToBytes(s: string): Uint8Array {
  const out: number[] = [];
  const enc = new TextEncoder();
  for (let i = 0; i < s.length; ) {
    if (s[i] === '%') {
      const hex = s.slice(i + 1, i + 3);
      if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw new Error(`${i + 1}번째 글자의 '%' 뒤에 16진수 두 자리가 없어요`);
      out.push(parseInt(hex, 16));
      i += 3;
    } else {
      const cp = s.codePointAt(i)!;
      const ch = String.fromCodePoint(cp);
      out.push(...enc.encode(ch));
      i += ch.length;
    }
  }
  return new Uint8Array(out);
}

export interface DecodeResult {
  text: string;
  /** 실제로 쓴 문자셋 (auto일 때 어떤 걸로 풀렸는지) */
  charset: 'utf-8' | 'euc-kr';
}

/** 퍼센트 디코딩. auto는 UTF-8을 먼저 시도하고, 안 되면 EUC-KR(옛 한국 사이트)로 푼다 */
export function decodeUrl(text: string, opt: { plusAsSpace?: boolean; charset?: Charset } = {}): DecodeResult {
  const { plusAsSpace = false, charset = 'auto' } = opt;
  const bytes = percentToBytes(plusAsSpace ? text.replace(/\+/g, ' ') : text);
  const tryDecode = (cs: 'utf-8' | 'euc-kr') => new TextDecoder(cs, { fatal: true }).decode(bytes);
  if (charset !== 'euc-kr') {
    try {
      return { text: tryDecode('utf-8'), charset: 'utf-8' };
    } catch {
      if (charset === 'utf-8') throw new Error('UTF-8로 풀 수 없어요. 옛 한국 사이트 주소라면 EUC-KR을 골라 보세요');
    }
  }
  try {
    return { text: tryDecode('euc-kr'), charset: 'euc-kr' };
  } catch {
    throw new Error('UTF-8로도 EUC-KR로도 풀 수 없는 바이트가 들어 있어요');
  }
}

export interface UrlParts {
  protocol: string;
  host: string;
  port: string;
  path: string;
  params: [string, string][];
  hash: string;
}

/** 완성된 URL이면 구성 요소와 쿼리 파라미터(디코딩된 값)를 돌려준다. 아니면 null */
export function parseUrlParts(text: string): UrlParts | null {
  const s = text.trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    let path = u.pathname;
    try {
      path = decodeURIComponent(u.pathname);
    } catch {
      /* 잘못된 %는 원문 그대로 */
    }
    // URLSearchParams는 UTF-8로만 풀어서 EUC-KR 값이 깨진다. 파라미터마다 직접 푼다(자동: UTF-8 → EUC-KR)
    const dec = (x: string) => {
      try {
        return decodeUrl(x, { plusAsSpace: true }).text;
      } catch {
        return x;
      }
    };
    const params = u.search
      .slice(1)
      .split('&')
      .filter(Boolean)
      .map((kv): [string, string] => {
        const i = kv.indexOf('=');
        return i < 0 ? [dec(kv), ''] : [dec(kv.slice(0, i)), dec(kv.slice(i + 1))];
      });
    return {
      protocol: u.protocol.replace(/:$/, ''),
      host: u.hostname,
      port: u.port,
      path,
      params,
      hash: u.hash ? dec(u.hash.slice(1)) : '',
    };
  } catch {
    return null;
  }
}
