// 해시·HMAC. SHA 계열은 Web Crypto, MD5는 spark-md5 (Web Crypto에 MD5가 없음)
import SparkMD5 from 'spark-md5';
import { base64ToBytes, bytesToBase64 } from './base64';

export type HashAlg = 'MD5' | 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512';
export const HASH_ALGS: HashAlg[] = ['MD5', 'SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];
export type HmacAlg = Exclude<HashAlg, 'MD5'>;
export const HMAC_ALGS: HmacAlg[] = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];

const buf = (b: Uint8Array) => (b.byteOffset === 0 && b.byteLength === b.buffer.byteLength ? b.buffer : b.slice().buffer) as ArrayBuffer;

/** MD5를 2MB씩 나눠 계산 (큰 파일에서 한 번에 문자열을 만들지 않게) */
function md5(data: Uint8Array): Uint8Array {
  const spark = new SparkMD5.ArrayBuffer();
  const CHUNK = 2 * 1024 * 1024;
  for (let i = 0; i < data.length; i += CHUNK) spark.append(buf(data.subarray(i, i + CHUNK)));
  const hex = spark.end();
  return Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16));
}

export async function digest(alg: HashAlg, data: Uint8Array): Promise<Uint8Array> {
  if (alg === 'MD5') return md5(data);
  return new Uint8Array(await globalThis.crypto.subtle.digest(alg, buf(data)));
}

export async function hmac(alg: HmacAlg, key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await globalThis.crypto.subtle.importKey('raw', buf(key.length ? key : new Uint8Array(0)), { name: 'HMAC', hash: alg }, false, ['sign']);
  return new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', k, buf(data)));
}

export const toHex = (b: Uint8Array, upper = false) => {
  const s = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return upper ? s.toUpperCase() : s;
};

export const toBase64 = (b: Uint8Array) => bytesToBase64(b);

/**
 * 붙여 넣은 기대값과 비교. 16진수(대소문자·공백·콜론 무시)나 base64 둘 다 받는다.
 * 'sha256:abcd…'처럼 앞에 알고리즘 이름이 붙어 있어도 된다.
 */
export function matchesHash(expected: string, bytes: Uint8Array): boolean {
  const s = expected.trim().replace(/^[a-z0-9-]+[:=]/i, '');
  if (!s) return false;
  const hex = s.replace(/[\s:]/g, '').toLowerCase();
  if (/^[0-9a-f]+$/.test(hex) && hex.length === bytes.length * 2) return hex === toHex(bytes);
  try {
    const b = base64ToBytes(s);
    return b.length === bytes.length && b.every((x, i) => x === bytes[i]);
  } catch {
    return false;
  }
}
