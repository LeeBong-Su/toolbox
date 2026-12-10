// 비밀번호 생성 (순수 함수, 난수는 주입)
//
// 근거 (2026-12 확인):
// - Web Crypto getRandomValues: 암호학적으로 강한 난수 (MDN). Math.random은 암호용이 아니다
// - RFC 3986: unreserved = ALPHA / DIGIT / "-" / "." / "_" / "~" — URL(사용자 정보 자리 포함)에 인코딩 없이 쓸 수 있는 글자
// - MySQL 8.4 옵션 파일: # 와 ; 로 시작하는 줄은 주석, # 주석은 줄 중간에서도 시작, 값 안의 \ 는 이스케이프,
//   값은 작은·큰따옴표로 감쌀 수 있고 앞뒤 공백은 지워진다
// - MySQL validate_password: MEDIUM(기본) = 길이(기본 8) + 숫자·소문자·대문자·특수문자(영숫자 아닌 글자) 각 1개(기본값)
// - Oracle 19c CREATE USER: 비밀번호에 큰따옴표·줄바꿈 불가. 영문자가 아닌 글자로 시작하거나 영숫자·_·$·# 밖의 글자가 있으면
//   큰따옴표로 감싸야 한다

export const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const LOWER = 'abcdefghijklmnopqrstuvwxyz';
export const DIGITS = '0123456789';

export type SymbolPreset = 'common' | 'url' | 'oracle' | 'custom';
export const SYMBOL_PRESETS: Record<Exclude<SymbolPreset, 'custom'>, { label: string; chars: string }> = {
  common: { label: '일반 기호 (따옴표·백슬래시·` 제외)', chars: '!#$%&()*+,-./:;<=>?@[]^_{|}~' },
  url: { label: 'URL·설정 파일에 안전한 기호 (- . _ ~)', chars: '-._~' },
  oracle: { label: 'Oracle에서 따옴표 없이 쓰는 기호 (_ $ #)', chars: '_$#' },
};

/** 헷갈리는 글자: 숫자 0·1과 영문 O·o·I·l, 세로줄 */
export const AMBIGUOUS = '0O o1lI|'.replace(/ /g, '');

export interface PasswordOptions {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  symbolPreset: SymbolPreset;
  customSymbols: string;
  excludeAmbiguous: boolean;
  /** 고른 종류마다 하나 이상 */
  requireEach: boolean;
  /** 첫 글자는 영문자 */
  letterFirst: boolean;
}

export const defaultPasswordOptions: PasswordOptions = {
  length: 16,
  upper: true,
  lower: true,
  digits: true,
  symbols: true,
  symbolPreset: 'common',
  customSymbols: '',
  excludeAmbiguous: false,
  requireEach: true,
  letterFirst: false,
};

/** 직접 입력한 기호: 출력 가능한 ASCII 기호만, 한 번씩 */
export function cleanSymbols(s: string): string {
  return [...new Set([...s].filter((c) => /^[!-/:-@[-`{-~]$/.test(c)))].join('');
}

export interface CharSets {
  /** 쓰는 종류별 글자 (서로 겹치지 않음) */
  groups: { key: 'upper' | 'lower' | 'digits' | 'symbols'; chars: string }[];
  pool: string;
  /** 첫 글자 후보 (letterFirst일 때 영문자만) */
  first: string;
}

export function charSets(o: PasswordOptions): CharSets {
  const drop = (s: string) => (o.excludeAmbiguous ? [...s].filter((c) => !AMBIGUOUS.includes(c)).join('') : s);
  const sym = o.symbolPreset === 'custom' ? cleanSymbols(o.customSymbols) : SYMBOL_PRESETS[o.symbolPreset].chars;
  const groups = (
    [
      ['upper', o.upper, UPPER],
      ['lower', o.lower, LOWER],
      ['digits', o.digits, DIGITS],
      ['symbols', o.symbols, sym],
    ] as const
  )
    .filter(([, on]) => on)
    .map(([key, , chars]) => ({ key, chars: drop(chars) }))
    .filter((g) => g.chars.length > 0);
  const pool = groups.map((g) => g.chars).join('');
  const letters = groups.filter((g) => g.key === 'upper' || g.key === 'lower').map((g) => g.chars).join('');
  return { groups, pool, first: o.letterFirst ? letters : pool };
}

export type PasswordProblem = 'no-chars' | 'no-letters' | 'too-short';

export function checkOptions(o: PasswordOptions): PasswordProblem | null {
  const s = charSets(o);
  if (!s.pool) return 'no-chars';
  if (o.letterFirst && !s.first) return 'no-letters';
  if (o.requireEach && o.length < s.groups.length) return 'too-short';
  return null;
}

/** 0 이상 n 미만 정수를 고르게: 2^32를 n으로 나눈 나머지만큼은 버리고 다시 뽑는다 (치우침 방지) */
export function uniformIndex(n: number, rand32: () => number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  for (;;) {
    const r = rand32();
    if (r < limit) return r % n;
  }
}

/** 브라우저의 암호학적 난수 (Uint32) */
export function cryptoRand32(): () => number {
  const buf = new Uint32Array(256);
  let i = buf.length;
  return () => {
    if (i >= buf.length) {
      crypto.getRandomValues(buf);
      i = 0;
    }
    return buf[i++];
  };
}

/**
 * 비밀번호 하나. requireEach면 조건을 만족할 때까지 통째로 다시 뽑아서(거절 표본) 조건을 만족하는 모든 비밀번호가 같은 확률이 되게 한다.
 */
export function generatePassword(o: PasswordOptions, rand32: () => number): string {
  const problem = checkOptions(o);
  if (problem) throw new Error(problem);
  const { groups, pool, first } = charSets(o);
  for (let attempt = 0; attempt < 100_000; attempt++) {
    let pw = first[uniformIndex(first.length, rand32)];
    for (let i = 1; i < o.length; i++) pw += pool[uniformIndex(pool.length, rand32)];
    if (!o.requireEach || groups.every((g) => [...pw].some((c) => g.chars.includes(c)))) return pw;
  }
  throw new Error('retry-limit');
}

/** 이 옵션으로 나올 수 있는 비밀번호 수 (포함·배제 원리, 정확한 값) */
export function countPasswords(o: PasswordOptions): bigint {
  if (checkOptions(o)) return 0n;
  const { groups, pool, first } = charSets(o);
  const req = o.requireEach ? groups : [];
  let total = 0n;
  for (let mask = 0; mask < 1 << req.length; mask++) {
    const missing = req.filter((_, i) => mask & (1 << i));
    const removed = new Set(missing.flatMap((g) => [...g.chars]));
    const p = BigInt([...pool].filter((c) => !removed.has(c)).length);
    const f = BigInt([...first].filter((c) => !removed.has(c)).length);
    const term = f * p ** BigInt(o.length - 1);
    total += missing.length % 2 ? -term : term;
  }
  return total;
}

/** log2(n) — BigInt도 앞쪽 53비트로 정확히 */
export function log2Big(n: bigint): number {
  if (n <= 0n) return 0;
  const bits = n.toString(2);
  if (bits.length <= 53) return Math.log2(Number(n));
  return bits.length - 53 + Math.log2(Number(BigInt('0b' + bits.slice(0, 53))));
}

/** 초당 rate번 무작위 대입할 때 평균 걸리는 시간(초): 경우의 수의 절반 */
export function averageCrackSeconds(count: bigint, rate = 1e12): number {
  return 2 ** (log2Big(count) - 1) / rate;
}

/** 초 → '약 3.2년', '약 10^15년' 같은 말 */
export function humanDuration(sec: number): string {
  if (!Number.isFinite(sec)) return '셀 수 없을 만큼';
  if (sec < 1) return '1초 미만';
  const units: [number, string][] = [
    [60, '초'],
    [60, '분'],
    [24, '시간'],
    [365.25, '일'],
  ];
  let v = sec;
  for (const [n, name] of units) {
    if (v < n) return `약 ${v < 10 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v).toLocaleString('ko-KR')}${name}`;
    v /= n;
  }
  if (v < 1e6) return `약 ${v < 10 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v).toLocaleString('ko-KR')}년`;
  return `약 10^${Math.floor(Math.log10(v))}년`;
}

export interface PasswordChecks {
  /** MySQL validate_password MEDIUM 기본값(길이 8, 대·소문자·숫자·특수문자 각 1) 통과 */
  mysqlMedium: boolean;
  /** Oracle에서 큰따옴표 없이 쓸 수 있음 */
  oracleUnquoted: boolean;
  /** URL에 퍼센트 인코딩 없이 넣을 수 있음 (RFC 3986 unreserved만) */
  urlSafe: boolean;
  /** MySQL 옵션 파일(my.cnf)에서 따옴표 없이 써도 되는지: # \ 가 없고, 따옴표로 시작하지 않고, 앞뒤 공백이 없음 */
  optionFileSafe: boolean;
}

export function checkPassword(pw: string): PasswordChecks {
  return {
    mysqlMedium: pw.length >= 8 && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw) && /[^A-Za-z0-9]/.test(pw),
    oracleUnquoted: /^[A-Za-z][A-Za-z0-9_$#]*$/.test(pw),
    urlSafe: /^[A-Za-z0-9\-._~]*$/.test(pw),
    optionFileSafe: !/[#\\]/.test(pw) && !/^['"]/.test(pw) && pw === pw.trim(),
  };
}
