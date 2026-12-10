// 비밀번호 생성 (src/lib/password.ts)
import { describe, expect, it } from 'vitest';
import {
  SYMBOL_PRESETS,
  averageCrackSeconds,
  charSets,
  checkOptions,
  checkPassword,
  cleanSymbols,
  countPasswords,
  defaultPasswordOptions,
  generatePassword,
  humanDuration,
  log2Big,
  uniformIndex,
  type PasswordOptions,
} from '@/lib/password';

/** 테스트용 결정적 난수 (xorshift32) */
function seeded(seed = 0x12345678) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>>= 0);
  };
}
const opt = (o: Partial<PasswordOptions>): PasswordOptions => ({ ...defaultPasswordOptions, ...o });

describe('글자 모음', () => {
  it('기호 세트: 일반 28개(따옴표·백슬래시·백틱 없음), URL 안전 4개, Oracle 3개', () => {
    expect(SYMBOL_PRESETS.common.chars.length).toBe(28);
    for (const c of ['"', "'", '\\', '`', ' ']) expect(SYMBOL_PRESETS.common.chars).not.toContain(c);
    expect(SYMBOL_PRESETS.url.chars).toBe('-._~');
    expect(SYMBOL_PRESETS.oracle.chars).toBe('_$#');
    expect(charSets(defaultPasswordOptions).pool.length).toBe(26 + 26 + 10 + 28);
  });
  it('헷갈리는 글자 빼기, 직접 입력 기호 정리', () => {
    const s = charSets(opt({ excludeAmbiguous: true }));
    for (const c of '0O' + 'o1lI|') expect(s.pool).not.toContain(c);
    expect(s.pool.length).toBe(90 - 7);
    expect(cleanSymbols('!!@ a1#한')).toBe('!@#');
  });
  it('옵션 문제', () => {
    expect(checkOptions(opt({ upper: false, lower: false, digits: false, symbols: false }))).toBe('no-chars');
    expect(checkOptions(opt({ upper: false, lower: false, letterFirst: true }))).toBe('no-letters');
    expect(checkOptions(opt({ length: 3 }))).toBe('too-short');
    expect(checkOptions(opt({ length: 3, requireEach: false }))).toBeNull();
  });
});

describe('난수', () => {
  it('uniformIndex: 2^32를 n으로 나눈 나머지 구간은 버린다', () => {
    const vals = [0xffffffff, 0xfffffffe, 7];
    let i = 0;
    expect(uniformIndex(10, () => vals[i++])).toBe(7);
    expect(i).toBe(3);
  });
  it('고르게 나온다 (카이제곱, 숫자 한 글자 10만 번)', () => {
    const r = seeded(42);
    const counts = new Array(10).fill(0);
    for (let k = 0; k < 100_000; k++) counts[Number(generatePassword(opt({ length: 1, upper: false, lower: false, symbols: false }), r))]++;
    const chi = counts.reduce((s, c) => s + (c - 10_000) ** 2 / 10_000, 0);
    expect(chi).toBeLessThan(27.88); // 자유도 9, 유의수준 0.001
  });
});

describe('생성', () => {
  it('조건: 종류마다 하나 이상, 첫 글자 영문자, 길이', () => {
    const r = seeded(7);
    for (let k = 0; k < 300; k++) {
      const pw = generatePassword(opt({ length: 8, letterFirst: true }), r);
      expect(pw).toHaveLength(8);
      expect(pw).toMatch(/^[A-Za-z]/);
      expect(pw).toMatch(/[A-Z]/);
      expect(pw).toMatch(/[a-z]/);
      expect(pw).toMatch(/\d/);
      expect(pw).toMatch(/[^A-Za-z0-9]/);
    }
  });
  it('Oracle 프리셋 + 첫 글자 영문자면 늘 따옴표 없이 쓸 수 있다', () => {
    const r = seeded(9);
    for (let k = 0; k < 200; k++) expect(checkPassword(generatePassword(opt({ symbolPreset: 'oracle', letterFirst: true, length: 12 }), r)).oracleUnquoted).toBe(true);
  });
  it('URL 프리셋이면 늘 URL에 그대로 넣을 수 있다', () => {
    const r = seeded(11);
    for (let k = 0; k < 200; k++) expect(checkPassword(generatePassword(opt({ symbolPreset: 'url' }), r)).urlSafe).toBe(true);
  });
});

describe('경우의 수', () => {
  const brute = (o: PasswordOptions) => {
    const { groups, pool, first } = charSets(o);
    let n = 0;
    const rec = (s: string) => {
      if (s.length === o.length) {
        if (!o.requireEach || groups.every((g) => [...s].some((c) => g.chars.includes(c)))) n++;
        return;
      }
      for (const c of s.length === 0 ? first : pool) rec(s + c);
    };
    rec('');
    return BigInt(n);
  };
  it('포함·배제 계산 = 전부 세어 본 값', () => {
    const cases: Partial<PasswordOptions>[] = [
      { length: 3, upper: false, lower: false, digits: true, symbols: true, symbolPreset: 'custom', customSymbols: '!@' },
      { length: 3, upper: true, lower: false, digits: true, symbols: true, symbolPreset: 'oracle', letterFirst: true },
      { length: 4, upper: false, lower: false, digits: true, symbols: true, symbolPreset: 'url', requireEach: false },
      { length: 2, upper: true, lower: false, digits: true, symbols: false, letterFirst: true },
    ];
    for (const c of cases) expect(countPasswords(opt(c)), JSON.stringify(c)).toBe(brute(opt(c)));
  });
  it('기본값(16자, 90글자, 종류마다 1개 이상)은 90^16보다 조금 적다', () => {
    const n = countPasswords(defaultPasswordOptions);
    expect(n < 90n ** 16n).toBe(true);
    expect(log2Big(n)).toBeGreaterThan(103.5);
    expect(log2Big(n)).toBeLessThan(16 * Math.log2(90));
  });
  it('log2Big·평균 시간·말', () => {
    expect(log2Big(2n ** 100n)).toBeCloseTo(100, 10);
    expect(log2Big(3n * 2n ** 80n)).toBeCloseTo(80 + Math.log2(3), 10);
    expect(averageCrackSeconds(2n * 10n ** 12n)).toBeCloseTo(1, 6); // 절반(10^12)을 초당 10^12번
    expect(humanDuration(0.5)).toBe('1초 미만');
    expect(humanDuration(90)).toBe('약 1.5분');
    expect(humanDuration(3 * 86400)).toBe('약 3일');
    expect(humanDuration(50 * 365.25 * 86400)).toBe('약 50년');
    expect(humanDuration(3e20 * 365.25 * 86400)).toBe('약 10^20년');
  });
});

describe('검사', () => {
  it('MySQL MEDIUM·Oracle·URL·옵션 파일', () => {
    expect(checkPassword('Abcdef1!')).toMatchObject({ mysqlMedium: true, oracleUnquoted: false, urlSafe: false, optionFileSafe: true });
    expect(checkPassword('Abcdef12')).toMatchObject({ mysqlMedium: false, oracleUnquoted: true, urlSafe: true });
    expect(checkPassword('Abc_1$#x').oracleUnquoted).toBe(true);
    expect(checkPassword('1Abc').oracleUnquoted).toBe(false);
    expect(checkPassword('Ab-c.d_e~1')).toMatchObject({ urlSafe: true, mysqlMedium: true });
    expect(checkPassword('a#b').optionFileSafe).toBe(false);
    expect(checkPassword('a\\b').optionFileSafe).toBe(false);
    expect(checkPassword("'ab").optionFileSafe).toBe(false);
    expect(checkPassword('a;b').optionFileSafe).toBe(true);
  });
});
