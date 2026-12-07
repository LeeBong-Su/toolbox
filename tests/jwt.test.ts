import { describe, expect, it } from 'vitest';
import { bytesToBase64 } from '@/lib/base64';
import { decodeJwt, jwtValidity, pemToDer, timeClaims, verifyJwt } from '@/lib/jwt';

// jwt.io 기본 예제 (HS256, 비밀키 'your-256-bit-secret')
const SAMPLE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

const b64url = (b: Uint8Array) => bytesToBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

/** 테스트용 토큰을 Web Crypto로 직접 서명해서 만든다 */
async function makeToken(alg: string, params: RsaHashedKeyGenParams | EcKeyGenParams, signAlg: AlgorithmIdentifier | RsaPssParams | EcdsaParams) {
  const pair = (await crypto.subtle.generateKey(params, true, ['sign', 'verify'])) as CryptoKeyPair;
  const input = `${enc({ alg, typ: 'JWT' })}.${enc({ sub: 'u1', name: '홍길동' })}`;
  const sig = new Uint8Array(await crypto.subtle.sign(signAlg, pair.privateKey, new TextEncoder().encode(input)));
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const pem = `-----BEGIN PUBLIC KEY-----\n${bytesToBase64(spki).replace(/(.{64})/g, '$1\n')}\n-----END PUBLIC KEY-----`;
  return { token: `${input}.${b64url(sig)}`, pem };
}

describe('JWT 디코딩', () => {
  it('헤더·페이로드·서명을 나눈다', () => {
    const j = decodeJwt(`Bearer ${SAMPLE}`);
    expect(j.header).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(j.payload).toEqual({ sub: '1234567890', name: 'John Doe', iat: 1516239022 });
    expect(j.signature).toBe('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c');
  });
  it('한글 페이로드도 UTF-8로 푼다', () => {
    expect(decodeJwt(`${enc({ alg: 'none' })}.${enc({ name: '홍길동' })}.`).payload).toEqual({ name: '홍길동' });
  });
  it('형식 오류', () => {
    expect(() => decodeJwt('abc.def')).toThrow(/세 부분/);
    expect(() => decodeJwt('a.b.c.d.e')).toThrow(/JWE/);
    expect(() => decodeJwt('!!!.e30.x')).toThrow(/헤더/);
  });
});

describe('시간 클레임', () => {
  const p = { iat: 1_800_000_000, nbf: 1_800_000_000, exp: 1_800_003_600 };
  it('exp·iat·nbf를 찾는다', () => {
    expect(timeClaims(p).map((c) => c.name)).toEqual(['exp', 'iat', 'nbf']);
  });
  it('유효 / 만료 / 아직 유효 전', () => {
    expect(jwtValidity(p, 1_800_000_100_000)).toBe('valid');
    expect(jwtValidity(p, 1_800_003_600_000)).toBe('expired');
    expect(jwtValidity(p, 1_799_999_000_000)).toBe('not-yet');
    expect(jwtValidity({ sub: 'x' })).toBe('unknown');
  });
});

describe('서명 확인', () => {
  it('HS256: jwt.io 예제는 맞는 키로만 통과', async () => {
    const j = decodeJwt(SAMPLE);
    expect(await verifyJwt(j, 'your-256-bit-secret')).toBe(true);
    expect(await verifyJwt(j, 'wrong')).toBe(false);
    // base64로 넣은 같은 키
    expect(await verifyJwt(j, bytesToBase64(new TextEncoder().encode('your-256-bit-secret')), { secretIsBase64: true })).toBe(true);
  });
  it('페이로드를 바꾸면 실패', async () => {
    const [h, , s] = SAMPLE.split('.');
    expect(await verifyJwt(decodeJwt(`${h}.${enc({ sub: 'admin' })}.${s}`), 'your-256-bit-secret')).toBe(false);
  });
  it('RS256 / PS256 / ES256 공개키 확인', async () => {
    const rsa = { modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
    const rs = await makeToken('RS256', { name: 'RSASSA-PKCS1-v1_5', ...rsa }, 'RSASSA-PKCS1-v1_5');
    const ps = await makeToken('PS256', { name: 'RSA-PSS', ...rsa }, { name: 'RSA-PSS', saltLength: 32 });
    const es = await makeToken('ES256', { name: 'ECDSA', namedCurve: 'P-256' }, { name: 'ECDSA', hash: 'SHA-256' });
    expect(await verifyJwt(decodeJwt(rs.token), rs.pem)).toBe(true);
    expect(await verifyJwt(decodeJwt(ps.token), ps.pem)).toBe(true);
    expect(await verifyJwt(decodeJwt(es.token), es.pem)).toBe(true);
    // 다른 키로는 실패
    expect(await verifyJwt(decodeJwt(rs.token), ps.pem)).toBe(false);
  });
  it('지원 안 하는 경우는 이유를 알려 준다', async () => {
    await expect(verifyJwt(decodeJwt(`${enc({ alg: 'none' })}.${enc({})}.`), 'k')).rejects.toThrow(/none/);
    expect(() => pemToDer('-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----')).toThrow(/PUBLIC KEY/);
  });
});
