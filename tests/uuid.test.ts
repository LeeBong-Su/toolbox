import { describe, expect, it } from 'vitest';
import { NAMESPACES, formatUuid, generate, joinList, mysqlSwap, parseUuid, toMixedEndianHex, ulid } from '@/lib/uuid';

// 기대값: Python uuid 모듈, RFC 9562 부록 예시, MySQL 매뉴얼 UUID_TO_BIN 예시, ULID 스펙 예시
describe('UUID 만들기', () => {
  it('v4·v7·v1·v6 형식과 버전 자리', () => {
    for (const [k, ver] of [['v4', '4'], ['v7', '7'], ['v1', '1'], ['v6', '6']] as const) {
      const [u] = generate(k);
      expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(u[14]).toBe(ver);
    }
  });
  it('v7·ULID 여러 개는 만든 순서대로 정렬된다 (같은 ms 안에서도)', () => {
    const a = generate('v7', { count: 500 });
    expect([...a].sort()).toEqual(a);
    const t = Date.now();
    const u = [ulid(t), ulid(t), ulid(t)];
    expect([...u].sort()).toEqual(u);
    expect(new Set(generate('v4', { count: 1000 })).size).toBe(1000);
  });
  it('v5·v3 이름 기반 (Python uuid와 같은 값)', () => {
    expect(generate('v5', { namespace: NAMESPACES.DNS, names: ['www.example.com'] })).toEqual(['2ed6657d-e927-568b-95e1-2665a8aea6a2']);
    expect(generate('v3', { namespace: NAMESPACES.DNS, names: ['www.example.com'] })).toEqual(['5df41881-3aed-3515-88a7-2f4a814cf09e']);
    expect(generate('v5', { namespace: NAMESPACES.URL, names: ['https://example.com/한글'] })).toEqual(['de9bab8e-fea2-5f17-a64f-c31e79068fa5']);
    expect(() => generate('v5', { namespace: 'abc', names: ['x'] })).toThrow('네임스페이스');
  });
  it('표기·묶기', () => {
    const u = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f';
    expect(formatUuid(u, { upper: true, hyphens: false, braces: true })).toBe('{017F22E279B07CC398C4DC0C0C07398F}');
    expect(joinList(['a', 'b'], 'quoted')).toBe("'a',\n'b'");
    expect(JSON.parse(joinList(['a', 'b'], 'json'))).toEqual(['a', 'b']);
  });
});

describe('UUID 분석', () => {
  it('v7: RFC 9562 예시 → 2022-02-22T19:22:22Z', () => {
    const i = parseUuid('017F22E2-79B0-7CC3-98C4-DC0C0C07398F');
    expect([i.version, i.variant]).toEqual([7, 'RFC 9562']);
    expect(new Date(i.timeMs!).toISOString()).toBe('2022-02-22T19:22:22.000Z');
    expect(i.forms.find((f) => f.label === 'Base64')?.value).toBe('AX8i4nmwfMOYxNwMDAc5jw==');
  });
  it('v1·v6: 같은 시각, clock_seq 13256, node', () => {
    const a = parseUuid('C232AB00-9414-11EC-B3C8-9F6BDECED846');
    const b = parseUuid('1EC9414C-232A-6B00-B3C8-9F6BDECED846');
    for (const i of [a, b]) {
      expect(new Date(i.timeMs!).toISOString()).toBe('2022-02-22T19:22:22.000Z');
      expect(i.subMs100ns).toBe(0);
      expect(i.clockSeq).toBe(13256);
      expect(i.node).toBe('9f:6b:de:ce:d8:46');
      expect(i.nodeRandom).toBe(true);
    }
  });
  it('MySQL UUID_TO_BIN(u, 1) 매뉴얼 예시, .NET 바이트 순서', () => {
    expect(mysqlSwap('6ccd780cbaba102695645b8c656024db').toUpperCase()).toBe('1026BABA6CCD780C95645B8C656024DB');
    expect(parseUuid('6ccd780c-baba-1026-9564-5b8c656024db').forms.find((f) => f.note === 'UUID_TO_BIN(uuid, 1)')?.value).toBe('0x1026BABA6CCD780C95645B8C656024DB');
    expect(toMixedEndianHex('00112233445566778899aabbccddeeff').toUpperCase()).toBe('33221100554477668899AABBCCDDEEFF');
  });
  it('여러 입력 표기: 중괄호·urn·0x·Base64·ULID', () => {
    const c = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f';
    for (const s of [`{${c}}`, `urn:uuid:${c}`, '0x017F22E279B07CC398C4DC0C0C07398F', 'AX8i4nmwfMOYxNwMDAc5jw==', 'AX8i4nmwfMOYxNwMDAc5jw']) expect(parseUuid(s).canonical).toBe(c);
    const u = parseUuid('01ARYZ6S41TSV4RRFFQ69G5FAV');
    expect([u.inputForm, u.timeMs, u.canonical]).toEqual(['ULID', 1469918176385, '01563df3-6481-d676-4c61-efb99302bd5b']);
    expect(u.forms.find((f) => f.label === 'ULID 표기')?.value).toBe('01ARYZ6S41TSV4RRFFQ69G5FAV');
  });
  it('NIL·MAX·잘못된 값', () => {
    expect(parseUuid('00000000-0000-0000-0000-000000000000').versionLabel).toBe('NIL');
    expect(parseUuid('ffffffff-ffff-ffff-ffff-ffffffffffff').versionLabel).toBe('MAX');
    expect(() => parseUuid('hello')).toThrow();
    expect(() => parseUuid('8ZZZZZZZZZZZZZZZZZZZZZZZZZ')).toThrow('0~7');
  });
});
