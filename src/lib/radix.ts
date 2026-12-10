// 진법 변환 (순수 함수, BigInt): 2~36진수, 비트 폭·2의 보수, DB 정수형, SQL 변환식
//
// 근거 (2026-12 확인, 실제 실행 포함):
// - MySQL 8.4 CONV(N,from_base,to_base): 2~36진, from_base가 음수면 N을 부호 있는 수로, 64비트 정밀도.
//   HEX(N)·BIN(N)·OCT(N)은 N을 BIGINT로 보고 CONV(N,10,16|2|8)과 같다. 0xval은 숫자 문맥에서 BIGINT UNSIGNED.
//   MariaDB 11.4 실행: CONV('-255',10,16) → FFFFFFFFFFFFFF01, CONV('-255',10,-16) → -FF, CONV('0x1f',16,10) → 0,
//   CONV('1_000',10,16) → 1, CONV('FFFFFFFFFFFFFFFFFF',16,10) → 18446744073709551615(잘림), X'0FFF'+0 → 0(경고)
// - MySQL 정수형 범위 (integer-types): TINYINT 1·SMALLINT 2·MEDIUMINT 3·INT 4·BIGINT 8바이트, 각각 SIGNED/UNSIGNED
// - PostgreSQL: smallint·integer·bigint(부호 있음만), 0x·0o·0b 정수 상수와 _ 묶기는 16부터, to_hex는 모든 버전,
//   to_bin·to_oct는 17부터(2의 보수). PG 17 실행: to_hex(-1) → ffffffff (int), to_hex(-1::bigint) → ffffffffffffffff
// - Oracle 19c 형식 모델 X: 0 이상 정수만, X 개수가 자릿수보다 적으면 ###. 23ai Free에서 2^100까지 확인

export const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';

export type Detected = 'prefix-0x' | 'prefix-0b' | 'prefix-0o' | 'sql-x' | 'sql-b' | 'hex-letters' | 'decimal' | 'chosen';

export interface Parsed {
  value: bigint;
  base: number;
  /** 부호·접두사·묶음 문자를 뺀 숫자만 (SQL CONV에 넣을 꼴) */
  digits: string;
  detected: Detected;
  /** 0으로 시작하는 10진수(C·Java·chmod에서는 8진수) */
  leadingZero: boolean;
}

export type ParseError = { error: string };

/** 묶음 문자: 밑줄·공백·쉼표·작은따옴표(1'000) */
const GROUP = /[_\s,']/g;

/**
 * 정수 읽기. base가 'auto'면 접두사(0x 0b 0o, SQL X'…' B'…')를 보고, 없으면 a~f가 있으면 16진, 아니면 10진
 */
export function parseNumber(input: string, base: number | 'auto'): Parsed | ParseError {
  let s = input.trim();
  if (!s) return { error: '수를 적어 주세요' };
  let sign = 1n;
  if (s[0] === '-' || s[0] === '+') {
    if (s[0] === '-') sign = -1n;
    s = s.slice(1).trimStart();
  }
  let b: number | null = base === 'auto' ? null : base;
  let detected: Detected = 'chosen';
  const sql = /^([xXbB])'([^']*)'$/.exec(s);
  const pre = /^0([xXbBoO])/.exec(s);
  if (sql) {
    const sb = /[xX]/.test(sql[1]) ? 16 : 2;
    if (b !== null && b !== sb) return { error: `${sql[1]}'…'는 ${sb}진수 표기예요` };
    b = sb;
    detected = sb === 16 ? 'sql-x' : 'sql-b';
    s = sql[2];
  } else if (pre) {
    // 진법을 직접 골랐으면 그 진법의 접두사만 뗀다 (16진에서 0b12는 접두사가 아니라 숫자)
    const pb = { x: 16, b: 2, o: 8 }[pre[1].toLowerCase() as 'x' | 'b' | 'o'];
    if (b === null || b === pb) {
      b = pb;
      detected = pb === 16 ? 'prefix-0x' : pb === 2 ? 'prefix-0b' : 'prefix-0o';
      s = s.slice(2);
    }
  }
  const digits = s.replace(GROUP, '').toLowerCase();
  if (!digits) return { error: '숫자가 없어요' };
  if (b === null) {
    if (/^[0-9]+$/.test(digits)) {
      b = 10;
      detected = 'decimal';
    } else if (/^[0-9a-f]+$/.test(digits)) {
      b = 16;
      detected = 'hex-letters';
    } else return { error: '2·8·10·16진수로 읽을 수 없어요. 36진수까지 쓰려면 진법을 직접 고르세요' };
  }
  let value = 0n;
  const bb = BigInt(b);
  for (let i = 0; i < digits.length; i++) {
    const d = DIGITS.indexOf(digits[i]);
    if (d < 0 || d >= b) return { error: `'${digits[i]}'는 ${b}진수에 쓸 수 없는 글자예요 (${i + 1}번째 숫자)` };
    value = value * bb + BigInt(d);
  }
  return { value: sign * value, base: b, digits: digits.replace(/^0+(?=.)/, ''), detected, leadingZero: b === 10 && detected === 'decimal' && digits.length > 1 && digits[0] === '0' };
}

/** v를 base진수 문자열로 (음수는 -부호) */
export function toBase(v: bigint, base: number, upper = false): string {
  const s = v.toString(base);
  return upper ? s.toUpperCase() : s;
}

/** 오른쪽부터 size자리씩 묶기 (부호는 그대로) */
export function groupDigits(s: string, size: number, sep: string): string {
  const neg = s.startsWith('-');
  const d = neg ? s.slice(1) : s;
  const out: string[] = [];
  for (let end = d.length; end > 0; end -= size) out.unshift(d.slice(Math.max(0, end - size), end));
  return (neg ? '-' : '') + out.join(sep);
}

// ── 비트 폭 ────────────────────────────────────────────────

export interface WidthInfo {
  bits: number;
  /** 이 폭의 비트 패턴(2의 보수, 0 이상). 안 들어가면 null */
  pattern: bigint | null;
  fitsSigned: boolean;
  fitsUnsigned: boolean;
  /** 같은 비트를 부호 있는/없는 정수로 읽은 값 */
  asSigned: bigint | null;
  asUnsigned: bigint | null;
}

export function widthInfo(v: bigint, bits: number): WidthInfo {
  const full = 1n << BigInt(bits);
  const half = full >> 1n;
  const fitsSigned = v >= -half && v < half;
  const fitsUnsigned = v >= 0n && v < full;
  const pattern = fitsSigned || fitsUnsigned ? (v < 0n ? v + full : v) : null;
  return {
    bits,
    pattern,
    fitsSigned,
    fitsUnsigned,
    asUnsigned: pattern,
    asSigned: pattern === null ? null : pattern >= half ? pattern - full : pattern,
  };
}

export const WIDTHS = [8, 16, 32, 64] as const;

/** 켜진 비트 위치 (0 이상, 128비트 이하일 때만) */
export function setBits(v: bigint): number[] | null {
  if (v < 0n || v >= 1n << 128n) return null;
  const out: number[] = [];
  for (let i = 0; v >> BigInt(i) > 0n; i++) if ((v >> BigInt(i)) & 1n) out.push(i);
  return out;
}

// ── DB 정수형 ───────────────────────────────────────────────

const MYSQL_INTS = [
  ['TINYINT', 8],
  ['SMALLINT', 16],
  ['MEDIUMINT', 24],
  ['INT', 32],
  ['BIGINT', 64],
] as const;

/** MySQL에서 이 값이 들어가는 가장 작은 정수형 (부호 있는 것·UNSIGNED 각각) */
export function mysqlFit(v: bigint): { signed: string | null; unsigned: string | null } {
  const signed = MYSQL_INTS.find(([, b]) => widthInfo(v, b).fitsSigned)?.[0] ?? null;
  const unsigned = v < 0n ? null : (MYSQL_INTS.find(([, b]) => widthInfo(v, b).fitsUnsigned)?.[0] ?? null);
  return { signed, unsigned: unsigned && `${unsigned} UNSIGNED` };
}

/** PostgreSQL에서 이 값이 들어가는 가장 작은 정수형 (부호 있는 것만) */
export function pgFit(v: bigint): string {
  return v >= -(1n << 15n) && v < 1n << 15n ? 'smallint' : v >= -(1n << 31n) && v < 1n << 31n ? 'integer' : v >= -(1n << 63n) && v < 1n << 63n ? 'bigint' : 'numeric';
}

// ── SQL 변환식 ─────────────────────────────────────────────

export interface SqlLine {
  sql: string;
  /** 실행하면 나오는 값 */
  result: string;
  note?: string;
}

export interface SqlGroup {
  db: 'mysql' | 'postgresql' | 'oracle';
  lines: SqlLine[];
  /** 변환식을 못 만드는 이유 */
  unavailable?: string;
}

const U64 = 1n << 64n;
const I64_MIN = -(1n << 63n);
const I32_MIN = -(1n << 31n);
const I32_MAX = (1n << 31n) - 1n;
const I64_MAX = (1n << 63n) - 1n;

/**
 * p = 읽은 결과. 26개 값에서 나온 178줄을 MariaDB 11.4·PostgreSQL 17·Oracle 23 Free에서 실행해 result와 모두 같음을 확인했다
 * (tests/radix.test.ts에 일부를 고정 사례로 남김)
 */
export function sqlConversions(p: Parsed): SqlGroup[] {
  const v = p.value;
  const neg = v < 0n;
  const src = (neg ? '-' : '') + p.digits;
  const hex = toBase(neg ? -v : v, 16, true);
  const groups: SqlGroup[] = [];

  // MySQL·MariaDB: CONV는 64비트 (−2^63 ~ 2^64−1)
  if (v >= I64_MIN && v < U64) {
    const t = neg ? -1 : 1; // 음수면 to_base를 음수로 → 부호 있는 결과
    const lines: SqlLine[] = [10, 16, 2]
      .filter((to) => to !== p.base)
      .map((to) => ({ sql: `SELECT CONV('${src}', ${p.base}, ${to * t});`, result: toBase(v, to, true) }));
    if (neg) lines.push({ sql: `SELECT HEX(${v});`, result: toBase(v + U64, 16, true), note: '음수는 64비트 2의 보수로' });
    else lines.push({ sql: `SELECT 0x${hex} + 0;`, result: v.toString(), note: '0x…는 + 0 같은 숫자 문맥에서만 숫자' });
    groups.push({ db: 'mysql', lines });
  } else groups.push({ db: 'mysql', lines: [], unavailable: 'CONV·HEX는 64비트(−9223372036854775808 ~ 18446744073709551615)까지만 정확해요. 넘는 값은 잘려요 (CONV(\'FFFFFFFFFFFFFFFFFF\', 16, 10) → 18446744073709551615)' });

  // PostgreSQL
  {
    const lines: SqlLine[] = [{ sql: `SELECT ${neg ? '-' : ''}0x${hex.toLowerCase()};`, result: v.toString(), note: 'PostgreSQL 16부터' }];
    // 음수 상수는 부호까지 묶어서 타입을 정한다 (PG 17 실행: pg_typeof(-2147483648) = integer, -9223372036854775808 = bigint)
    if (v >= I64_MIN && v <= I64_MAX) {
      const isInt = v >= I32_MIN && v <= I32_MAX;
      const pat = neg ? v + (isInt ? 1n << 32n : U64) : v;
      lines.push({ sql: `SELECT to_hex(${v});`, result: toBase(pat, 16), note: neg ? `${isInt ? 'integer라 32' : 'bigint라 64'}비트 2의 보수` : undefined });
      lines.push({ sql: `SELECT to_bin(${v});`, result: toBase(pat, 2), note: 'PostgreSQL 17부터' });
      if (v >= 0n) lines.push({ sql: `SELECT ('x' || lpad('${hex.toLowerCase()}', 16, '0'))::bit(64)::bigint;`, result: v.toString(), note: '16 이전 버전에서 16진 문자열 → 수' });
    }
    groups.push({ db: 'postgresql', lines });
  }

  // Oracle: X 형식은 0 이상, NUMBER 38자리
  if (v >= 0n && v < 10n ** 38n) {
    const xs = 'X'.repeat(hex.length);
    groups.push({
      db: 'oracle',
      lines: [
        { sql: `SELECT TO_CHAR(${v}, 'FM${xs}') FROM dual;`, result: hex, note: 'X 개수가 자릿수보다 적으면 ###' },
        { sql: `SELECT TO_NUMBER('${hex}', '${xs}') FROM dual;`, result: v.toString() },
      ],
    });
  } else groups.push({ db: 'oracle', lines: [], unavailable: neg ? '형식 모델 X는 음수를 받지 않아요' : 'NUMBER 정밀도(38자리)를 넘어요' });
  return groups;
}

export const DETECTED_LABEL: Record<Detected, string> = {
  'prefix-0x': '0x 접두사 → 16진수',
  'prefix-0b': '0b 접두사 → 2진수',
  'prefix-0o': '0o 접두사 → 8진수',
  'sql-x': "SQL X'…' → 16진수",
  'sql-b': "SQL B'…' → 2진수",
  'hex-letters': 'a~f가 있어서 16진수',
  decimal: '10진수',
  chosen: '',
};
