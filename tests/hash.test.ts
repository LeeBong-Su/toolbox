import { describe, expect, it } from 'vitest';
import { digest, hmac, matchesHash, toBase64, toHex } from '@/lib/hash';

const t = (s: string) => new TextEncoder().encode(s);

describe('해시 (표준 테스트 벡터)', () => {
  it('MD5', async () => {
    expect(toHex(await digest('MD5', t('')))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(toHex(await digest('MD5', t('abc')))).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(toHex(await digest('MD5', t('한글')))).toBe('52b8c54ab4ea672ee6cdfdfef0a31db4');
  });
  it('MD5를 2MB 조각으로 나눠 계산해도 같다 (5MiB)', async () => {
    // 파이썬 hashlib.md5(bytes(5 << 20)).hexdigest()
    expect(toHex(await digest('MD5', new Uint8Array(5 << 20)))).toBe('5f363e0e58a95f06cbe9bbc662c5dfb6');
  });
  it('SHA 계열', async () => {
    expect(toHex(await digest('SHA-1', t('abc')))).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(toHex(await digest('SHA-256', t('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(toHex(await digest('SHA-256', t('한글')))).toBe('bd87f9bb68b67d2fa1cb82b6751820e946d5b1316d25d5fd96512fb4be44a2a8');
    expect(toHex(await digest('SHA-512', t('abc'))).slice(0, 32)).toBe('ddaf35a193617abacc417349ae204131');
  });
});

describe('HMAC', () => {
  const fox = t('The quick brown fox jumps over the lazy dog');
  it('HMAC-SHA256 / SHA1 (위키백과 예제)', async () => {
    expect(toHex(await hmac('SHA-256', t('key'), fox))).toBe('f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8');
    expect(toHex(await hmac('SHA-1', t('key'), fox))).toBe('de7c9b85b8b78aa6bc8a7a36f70a90701c9db4d9');
  });
});

describe('기대값 비교', () => {
  it('16진수(대소문자·콜론·접두어 무시)와 base64', async () => {
    const h = await digest('SHA-256', t('abc'));
    expect(matchesHash('BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD', h)).toBe(true);
    expect(matchesHash('sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', h)).toBe(true);
    expect(matchesHash(toBase64(h), h)).toBe(true);
    expect(matchesHash('ba7816bf', h)).toBe(false);
    expect(matchesHash('', h)).toBe(false);
  });
});
