// JWT 디코딩과 서명 확인 (Web Crypto). 토큰은 브라우저 밖으로 나가지 않는다.
import { base64ToBytes } from './base64';

export interface DecodedJwt {
  header: Record<string, unknown>;
  /** JSON이면 객체, 아니면 문자열 */
  payload: unknown;
  /** base64url 서명 문자열 */
  signature: string;
  /** 서명 대상 'header.payload' */
  signingInput: string;
  parts: [string, string, string];
}

const utf8 = (b: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(b);

function decodePart(part: string, label: string): string {
  try {
    return utf8(base64ToBytes(part));
  } catch {
    throw new Error(`${label}을(를) base64url로 풀 수 없어요`);
  }
}

export function decodeJwt(input: string): DecodedJwt {
  const token = input.trim().replace(/^Bearer\s+/i, '');
  const parts = token.split('.');
  if (parts.length === 5) throw new Error('암호화된 JWT(JWE)는 키 없이 내용을 볼 수 없어요');
  if (parts.length !== 3) throw new Error(`JWT는 점(.)으로 나뉜 세 부분이어야 해요 (지금 ${parts.length}부분)`);
  const headerText = decodePart(parts[0], '헤더');
  let header: Record<string, unknown>;
  try {
    header = JSON.parse(headerText);
  } catch {
    throw new Error('헤더가 JSON이 아니에요');
  }
  if (!header || typeof header !== 'object' || Array.isArray(header)) throw new Error('헤더가 JSON 객체가 아니에요');
  const payloadText = decodePart(parts[1], '페이로드');
  let payload: unknown = payloadText;
  try {
    payload = JSON.parse(payloadText);
  } catch {
    /* JSON이 아닌 페이로드도 허용 (문자열 그대로) */
  }
  return { header, payload, signature: parts[2], signingInput: `${parts[0]}.${parts[1]}`, parts: parts as [string, string, string] };
}

export interface TimeClaim {
  name: 'exp' | 'iat' | 'nbf' | 'auth_time';
  label: string;
  /** 초 단위 원래 값 */
  value: number;
}

const CLAIM_LABEL: Record<TimeClaim['name'], string> = { exp: '만료 시각', iat: '발급 시각', nbf: '유효 시작', auth_time: '인증 시각' };

export function timeClaims(payload: unknown): TimeClaim[] {
  if (!payload || typeof payload !== 'object') return [];
  const p = payload as Record<string, unknown>;
  return (Object.keys(CLAIM_LABEL) as TimeClaim['name'][])
    .filter((k) => typeof p[k] === 'number' && Number.isFinite(p[k]))
    .map((k) => ({ name: k, label: CLAIM_LABEL[k], value: p[k] as number }));
}

/** 만료·유효 전 여부 (nowMs 기준) */
export function jwtValidity(payload: unknown, nowMs = Date.now()): 'valid' | 'expired' | 'not-yet' | 'unknown' {
  const c = Object.fromEntries(timeClaims(payload).map((x) => [x.name, x.value]));
  const now = nowMs / 1000;
  if (c.nbf !== undefined && now < c.nbf) return 'not-yet';
  if (c.exp !== undefined) return now >= c.exp ? 'expired' : 'valid';
  return 'unknown';
}

const HASH: Record<string, string> = { '256': 'SHA-256', '384': 'SHA-384', '512': 'SHA-512' };
const CURVE: Record<string, string> = { '256': 'P-256', '384': 'P-384', '512': 'P-521' };

/** '-----BEGIN PUBLIC KEY-----' PEM → DER 바이트 */
export function pemToDer(pem: string): Uint8Array {
  const m = /-----BEGIN ([A-Z ]+)-----([\s\S]+?)-----END \1-----/.exec(pem);
  if (!m) throw new Error('PEM 형식의 공개키를 넣어 주세요 (-----BEGIN PUBLIC KEY-----)');
  if (m[1] !== 'PUBLIC KEY') throw new Error(`${m[1]}는 지원하지 않아요. SPKI 공개키(BEGIN PUBLIC KEY)를 넣어 주세요`);
  return base64ToBytes(m[2]);
}

const buf = (b: Uint8Array) => b.slice().buffer as ArrayBuffer;

/**
 * 서명 확인. HS 계열은 비밀키(문자열, 또는 base64), RS·PS·ES 계열은 PEM 공개키.
 * 지원하지 않는 알고리즘이나 키 형식 오류는 Error를 던지고, 서명이 틀리면 false.
 */
export async function verifyJwt(jwt: DecodedJwt, key: string, opt: { secretIsBase64?: boolean } = {}): Promise<boolean> {
  const alg = String(jwt.header.alg ?? '');
  const m = /^(HS|RS|PS|ES)(256|384|512)$/.exec(alg);
  if (!m) throw new Error(alg === 'none' ? "alg가 'none'이라 서명이 없어요" : `${alg || '(없음)'} 알고리즘은 지원하지 않아요`);
  const [, kind, bits] = m;
  const hash = HASH[bits];
  const data = new TextEncoder().encode(jwt.signingInput);
  let sig: Uint8Array;
  try {
    sig = base64ToBytes(jwt.signature);
  } catch {
    return false;
  }
  const subtle = globalThis.crypto.subtle;
  if (kind === 'HS') {
    if (!key) throw new Error('비밀키를 입력해 주세요');
    const raw = opt.secretIsBase64 ? base64ToBytes(key) : new TextEncoder().encode(key);
    const k = await subtle.importKey('raw', buf(raw), { name: 'HMAC', hash }, false, ['verify']);
    return subtle.verify('HMAC', k, buf(sig), buf(data));
  }
  const der = buf(pemToDer(key));
  if (kind === 'RS') {
    const k = await subtle.importKey('spki', der, { name: 'RSASSA-PKCS1-v1_5', hash }, false, ['verify']);
    return subtle.verify('RSASSA-PKCS1-v1_5', k, buf(sig), buf(data));
  }
  if (kind === 'PS') {
    const k = await subtle.importKey('spki', der, { name: 'RSA-PSS', hash }, false, ['verify']);
    return subtle.verify({ name: 'RSA-PSS', saltLength: Number(bits) / 8 }, k, buf(sig), buf(data));
  }
  // ES*: JWS 서명은 r||s 원시 형식이라 Web Crypto ECDSA와 그대로 맞는다
  const k = await subtle.importKey('spki', der, { name: 'ECDSA', namedCurve: CURVE[bits] }, false, ['verify']);
  return subtle.verify({ name: 'ECDSA', hash }, k, buf(sig), buf(data));
}
