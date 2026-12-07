// UTF-8 안전한 Base64 인코딩/디코딩 (btoa는 한글을 직접 못 다룸)

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000; // 큰 입력에서 call stack 초과 방지
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

export function encodeBase64(text: string, urlSafe = false): string {
  const out = bytesToBase64(new TextEncoder().encode(text));
  return urlSafe ? out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : out;
}

export function base64ToBytes(input: string): Uint8Array {
  // 공백 제거, URL-safe 문자(-, _)를 표준으로 되돌리고 패딩 보충
  let s = input.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('Base64에 쓸 수 없는 문자가 들어 있어요');
  s = s.replace(/=+$/, '');
  if (s.length % 4 === 1) throw new Error('Base64 길이가 올바르지 않아요');
  s += '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function decodeBase64(input: string): string {
  const bytes = base64ToBytes(input);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('디코딩 결과가 UTF-8 텍스트가 아니에요 (이미지 같은 바이너리일 수 있어요)');
  }
}
