// CSV 행 → SQL INSERT (순수 함수). 방언별 규칙은 각 DB 공식 문서로 확인했다:
// - MySQL 8.4: 백슬래시가 이스케이프 문자(NO_BACKSLASH_ESCAPES 모드가 아닐 때), 식별자는 백틱, 여러 행 VALUES 가능
// - PostgreSQL: 따옴표 없는 이름은 소문자로 접히고 따옴표 친 이름은 대소문자 구분, 여러 행 VALUES 가능
// - Oracle 19c: 따옴표 없는 이름은 대문자로 해석, DATE '…'·TIMESTAMP '…' 리터럴, 여러 행은 INSERT ALL … SELECT (DUAL은 한 행)
// - SQL Server: INSERT … VALUES 한 문장에 1,000행까지(오류 10738), 유니코드 문자열은 N 접두사,
//   ISO 8601(yyyy-MM-ddTHH:mm:ss)·yyyyMMdd는 SET DATEFORMAT·LANGUAGE에 영향받지 않음
// - SQLite: 작은따옴표 두 번, 백슬래시 이스케이프 없음

export type SqlDialect = 'mysql' | 'postgresql' | 'oracle' | 'sqlserver' | 'sqlite';
export const SQL_DIALECTS: { value: SqlDialect; label: string }[] = [
  { value: 'mysql', label: 'MySQL·MariaDB' },
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'oracle', label: 'Oracle' },
  { value: 'sqlserver', label: 'SQL Server' },
  { value: 'sqlite', label: 'SQLite' },
];

/** SQL Server는 INSERT … VALUES 한 문장에 1,000행까지 */
export const SQLSERVER_MAX_ROWS = 1000;

// ── 값 판별 ─────────────────────────────────────────────────

export interface NumberValue {
  /** SQL에 쓸 숫자 (천 단위 쉼표 뺀 것, 원문 자릿수 그대로) */
  text: string;
  intDigits: number;
  scale: number;
  commas: boolean;
}

const NUM_PLAIN = /^-?(?:0|[1-9]\d*)(?:\.(\d+))?$/;
const NUM_COMMA = /^-?[1-9]\d{0,2}(?:,\d{3})+(?:\.(\d+))?$/;

/** 숫자로 볼 값인지. 0으로 시작하는 '007'·'0101'은 자릿수를 지켜야 하는 코드일 수 있어 숫자로 보지 않는다 */
export function parseNumber(s: string): NumberValue | null {
  let m = NUM_PLAIN.exec(s);
  let commas = false;
  if (!m) {
    m = NUM_COMMA.exec(s);
    if (!m) return null;
    commas = true;
  }
  const text = commas ? s.replace(/,/g, '') : s;
  const intPart = text.replace(/^-/, '').split('.')[0];
  return { text, intDigits: intPart === '0' ? 1 : intPart.length, scale: m[1]?.length ?? 0, commas };
}

export interface DateTimeValue {
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM:SS
  frac: string; // 소수 초 (없으면 '')
}

const DT_RE = /^(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})\.?(?:(?:\s+|T)(?:(오전|오후|AM|PM)\s*)?(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(?:\s*(AM|PM))?)?$/i;

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const p2 = (n: number) => String(n).padStart(2, '0');

/** 2026-12-10, 2026/12/10, 2026.12.10, 2026. 1. 5., 뒤에 시각(14:30, 14:30:00.123, 오후 2:30, 2:30 PM, T14:30:00) */
export function parseDateTime(s: string): DateTimeValue | null {
  const m = DT_RE.exec(s);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (mo < 1 || mo > 12 || d < 1 || d > daysIn(y, mo)) return null;
  const date = `${m[1]}-${p2(mo)}-${p2(d)}`;
  if (m[5] === undefined) return { date, time: null, frac: '' };
  let h = +m[5];
  const ampm = (m[4] ?? m[9] ?? '').toUpperCase();
  if (m[4] && m[9]) return null;
  if (ampm) {
    if (h < 1 || h > 12) return null;
    const pm = ampm === 'PM' || ampm === '오후';
    h = (h % 12) + (pm ? 12 : 0);
  }
  const mi = +m[6];
  const sec = m[7] === undefined ? 0 : +m[7];
  if (h > 23 || mi > 59 || sec > 59) return null;
  return { date, time: `${p2(h)}:${p2(mi)}:${p2(sec)}`, frac: m[8] ?? '' };
}

// ── 컬럼 ────────────────────────────────────────────────────

export type ColType = 'integer' | 'decimal' | 'date' | 'datetime' | 'text';
/** 사용자가 고르는 처리 방식 */
export type ColChoice = 'auto' | 'number' | 'date' | 'text';

export const COL_TYPE_LABEL: Record<ColType, string> = { integer: '정수', decimal: '소수', date: '날짜', datetime: '날짜·시각', text: '텍스트' };

export interface ValueRules {
  /** 빈 칸: NULL로(기본) / 빈 문자열로 (숫자·날짜 컬럼의 빈 칸은 늘 NULL) */
  emptyAs: 'null' | 'empty';
  /** NULL·\N이라고 적힌 칸을 NULL로 */
  nullTokens: boolean;
  /** 값 앞뒤 공백 지우기 */
  trim: boolean;
}

export interface ColumnInfo {
  index: number;
  header: string;
  detected: ColType;
  /** 값이 있는 칸 수 (NULL 아닌 것) */
  filled: number;
  nulls: number;
  /** 가장 긴 값: 코드 포인트·UTF-8 바이트·UTF-16 단위 */
  maxLen: number;
  maxBytes: number;
  maxUtf16: number;
  intDigits: number;
  scale: number;
  /** 정수 범위: 32비트 / 64비트 / 그 밖 */
  intRange: 32 | 64 | 0;
  maxFrac: number;
  commas: boolean;
  /** 4바이트(보조 평면) 글자가 든 칸 수 */
  supplementary: number;
  sample: string;
}

const INT32 = [-(2n ** 31n), 2n ** 31n - 1n];
const INT64 = [-(2n ** 63n), 2n ** 63n - 1n];

export function cellValue(raw: string | undefined, rules: ValueRules): string | null {
  const v = rules.trim ? (raw ?? '').trim() : (raw ?? '');
  if (v === '') return rules.emptyAs === 'null' || raw === undefined ? null : '';
  if (rules.nullTokens && (v.toUpperCase() === 'NULL' || v === '\\N')) return null;
  return v;
}

const utf8Len = (s: string) => {
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
};

/** 컬럼마다 값을 훑어 타입과 길이를 잡는다 */
export function inferColumns(headers: string[], rows: string[][], rules: ValueRules): ColumnInfo[] {
  return headers.map((header, index) => {
    let allInt = true;
    let allNum = true;
    let allDate = true;
    let anyTime = false;
    const c: ColumnInfo = { index, header, detected: 'text', filled: 0, nulls: 0, maxLen: 0, maxBytes: 0, maxUtf16: 0, intDigits: 0, scale: 0, intRange: 32, maxFrac: 0, commas: false, supplementary: 0, sample: '' };
    for (const row of rows) {
      const v = cellValue(row[index], rules);
      if (v === null || v === '') {
        if (v === null) c.nulls++;
        continue;
      }
      c.filled++;
      if (!c.sample) c.sample = v;
      const cps = [...v].length;
      c.maxLen = Math.max(c.maxLen, cps);
      c.maxUtf16 = Math.max(c.maxUtf16, v.length);
      c.maxBytes = Math.max(c.maxBytes, utf8Len(v));
      if (v.length > cps) c.supplementary++;
      if (allNum) {
        const n = parseNumber(v);
        if (!n) allNum = allInt = false;
        else {
          c.intDigits = Math.max(c.intDigits, n.intDigits);
          c.scale = Math.max(c.scale, n.scale);
          c.commas ||= n.commas;
          if (n.scale > 0) allInt = false;
          else if (c.intRange !== 0) {
            const b = BigInt(n.text);
            if (b < INT64[0] || b > INT64[1]) c.intRange = 0;
            else if (c.intRange === 32 && (b < INT32[0] || b > INT32[1])) c.intRange = 64;
          }
        }
      }
      if (allDate) {
        const d = parseDateTime(v);
        if (!d) allDate = false;
        else if (d.time) {
          anyTime = true;
          c.maxFrac = Math.max(c.maxFrac, d.frac.length);
        }
      }
    }
    if (c.filled === 0) c.detected = 'text';
    else if (allNum) c.detected = allInt ? 'integer' : 'decimal';
    else if (allDate) c.detected = anyTime ? 'datetime' : 'date';
    return c;
  });
}

/** 고른 처리 방식 → 실제 타입 */
export function effectiveType(c: ColumnInfo, choice: ColChoice): ColType {
  if (choice === 'auto') return c.detected;
  if (choice === 'text') return 'text';
  if (choice === 'number') return c.detected === 'integer' || c.detected === 'decimal' ? c.detected : c.scale > 0 ? 'decimal' : 'integer';
  return c.detected === 'date' || c.detected === 'datetime' ? c.detected : 'datetime';
}

// ── 식별자 ──────────────────────────────────────────────────

/**
 * 컬럼 이름으로 자주 쓰이는데 다섯 DB 중 하나 이상에서 예약어인 것 (전체 목록이 아니다).
 * '필요할 때만'에서 이 이름은 따옴표로 감싼다.
 */
export const COMMON_RESERVED = new Set(
  (
    'access add all alter and any as asc between both by case char check column comment constraint create cross current current_date ' +
    'current_time current_timestamp current_user database date default delete desc distinct drop else end exists false fetch file for ' +
    'foreign from full function grant group groups having identity if in index inner insert int integer interval into is join key ' +
    'leading left level like limit lock long minus mode natural not null number of offset on option or order outer percent plan primary ' +
    'prior public range rank raw read references rename replace revoke right row rowid rownum rows rule schema select session ' +
    'session_user set share size start sysdate system_user table then to trailing trigger true uid union unique update usage use user ' +
    'using values varchar view when where while window with write'
  ).split(' '),
);

export type QuoteMode = 'auto' | 'always';

/** 따옴표 없이 쓸 수 있는 이름인지: 영문·숫자·밑줄, 숫자로 시작하지 않음, 흔한 예약어 아님 */
export const isPlainIdent = (name: string) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !COMMON_RESERVED.has(name.toLowerCase());

export function quoteIdent(name: string, dialect: SqlDialect, mode: QuoteMode): string {
  if (mode === 'auto' && isPlainIdent(name)) return name;
  if (dialect === 'mysql') return '`' + name.replace(/`/g, '``') + '`';
  if (dialect === 'sqlserver') return '[' + name.replace(/]/g, ']]') + ']';
  return '"' + name.replace(/"/g, '""') + '"';
}

/** 'schema.table'은 점으로 나눠 부분마다 감싼다 */
export const quoteTable = (name: string, dialect: SqlDialect, mode: QuoteMode) =>
  name
    .split('.')
    .map((p) => quoteIdent(p.trim(), dialect, mode))
    .join('.');

// ── 값 리터럴 ───────────────────────────────────────────────

export interface LiteralOptions {
  dialect: SqlDialect;
  /** MySQL: 백슬래시를 \\로 (NO_BACKSLASH_ESCAPES를 켠 서버면 끈다) */
  backslash: boolean;
  /** SQL Server: ASCII 밖 글자가 있는 문자열에 N 접두사 */
  nPrefix: boolean;
}

export function stringLiteral(s: string, o: LiteralOptions): string {
  let body = s;
  if (o.dialect === 'mysql' && o.backslash) body = body.replace(/\\/g, '\\\\');
  body = body.replace(/'/g, "''");
  const n = o.dialect === 'sqlserver' && o.nPrefix && /[^\x00-\x7f]/.test(s) ? 'N' : '';
  return `${n}'${body}'`;
}

export function dateLiteral(d: DateTimeValue, withTime: boolean, dialect: SqlDialect): string {
  const time = withTime ? (d.time ?? '00:00:00') + (d.frac ? '.' + d.frac : '') : '';
  if (dialect === 'oracle') return withTime ? `TIMESTAMP '${d.date} ${time}'` : `DATE '${d.date}'`;
  if (dialect === 'sqlserver') return withTime ? `'${d.date}T${time}'` : `'${d.date.replace(/-/g, '')}'`;
  return withTime ? `'${d.date} ${time}'` : `'${d.date}'`;
}

// ── CREATE TABLE 타입 ───────────────────────────────────────

export function sqlType(c: ColumnInfo, t: ColType, dialect: SqlDialect): string {
  const d = dialect;
  if (t === 'integer' || t === 'decimal') {
    const scale = t === 'integer' ? 0 : c.scale;
    const p = Math.max(1, c.intDigits) + scale;
    if (t === 'integer' && c.intRange !== 0) {
      if (d === 'oracle') return `NUMBER(${p})`;
      if (d === 'sqlite') return 'INTEGER';
      if (c.intRange === 32) return d === 'postgresql' ? 'INTEGER' : 'INT';
      return 'BIGINT';
    }
    const maxP = d === 'mysql' ? 65 : d === 'postgresql' || d === 'sqlite' ? 1000 : 38;
    if (p <= maxP && (d !== 'mysql' || scale <= 30)) {
      if (d === 'oracle') return scale ? `NUMBER(${p},${scale})` : `NUMBER(${p})`;
      if (d === 'sqlite') return 'NUMERIC';
      if (d === 'postgresql') return `NUMERIC(${p},${scale})`;
      return `DECIMAL(${p},${scale})`;
    }
    // 자릿수가 너무 크면 글로
  }
  if (t === 'date') return d === 'sqlite' ? 'TEXT' : 'DATE';
  if (t === 'datetime') {
    const f = c.maxFrac;
    if (d === 'mysql') return f ? `DATETIME(${Math.min(f, 6)})` : 'DATETIME';
    if (d === 'postgresql') return f ? `TIMESTAMP(${Math.min(f, 6)})` : 'TIMESTAMP';
    if (d === 'oracle') return f ? `TIMESTAMP(${Math.min(f, 9)})` : 'DATE';
    if (d === 'sqlserver') return `DATETIME2(${Math.min(f, 7)})`;
    return 'TEXT';
  }
  const n = Math.max(1, c.maxLen);
  if (d === 'mysql') {
    if (n <= 1000) return `VARCHAR(${n})`;
    return c.maxBytes <= 65_535 ? 'TEXT' : c.maxBytes <= 16_777_215 ? 'MEDIUMTEXT' : 'LONGTEXT';
  }
  if (d === 'postgresql') return `VARCHAR(${n})`;
  if (d === 'oracle') return c.maxBytes <= 4000 ? `VARCHAR2(${n} CHAR)` : 'CLOB';
  if (d === 'sqlserver') return c.maxUtf16 <= 4000 ? `NVARCHAR(${Math.max(1, c.maxUtf16)})` : 'NVARCHAR(MAX)';
  return 'TEXT';
}

// ── 만들기 ──────────────────────────────────────────────────

export interface SqlOptions extends ValueRules, LiteralOptions {
  table: string;
  /** 첫 줄은 컬럼 이름 */
  header: boolean;
  /** 한 INSERT 문에 넣을 행 수 (1이면 행마다 한 문장) */
  batch: number;
  quote: QuoteMode;
  /** INSERT에 컬럼 이름 목록 적기 */
  columnList: boolean;
  transaction: boolean;
  createTable: boolean;
}

export const defaultSqlOptions: SqlOptions = {
  dialect: 'mysql',
  table: 'my_table',
  header: true,
  batch: 500,
  quote: 'auto',
  columnList: true,
  transaction: false,
  createTable: false,
  emptyAs: 'null',
  nullTokens: true,
  trim: false,
  backslash: true,
  nPrefix: true,
};

export interface ColumnSetting {
  /** SQL에 쓸 이름 */
  name: string;
  choice: ColChoice;
  include: boolean;
}

export interface Table {
  headers: string[];
  rows: string[][];
  /** 각 행의 원문 줄 번호 */
  lines: number[];
  /** 비었거나 겹쳐서 바꾼 이름: [원래, 바꾼] */
  renamed: [string, string][];
  /** 칸이 모자란·넘치는 행의 줄 번호 */
  short: number[];
  long: number[];
  /** 모든 칸이 빈 행 (건너뜀) */
  blank: number;
}

/** 파싱한 행 → 머리글·데이터. 머리글이 없으면 col1, col2… */
export function toTable(rows: string[][], lines: number[], header: boolean): Table {
  const keep: number[] = [];
  let blank = 0;
  rows.forEach((r, i) => (r.every((v) => v.trim() === '') ? blank++ : keep.push(i)));
  const data = keep.map((i) => rows[i]);
  const dataLines = keep.map((i) => lines[i]);
  const width = header && data.length ? data[0].length : Math.max(0, ...data.map((r) => r.length));
  const rawHeaders = header && data.length ? data[0] : Array.from({ length: width }, (_, i) => `col${i + 1}`);
  const renamed: [string, string][] = [];
  const used = new Set<string>();
  const headers = rawHeaders.map((h, i) => {
    let name = h.replace(/^\ufeff/, '').trim() || `col${i + 1}`;
    if (used.has(name.toLowerCase())) {
      let k = 2;
      while (used.has(`${name}_${k}`.toLowerCase())) k++;
      name = `${name}_${k}`;
    }
    used.add(name.toLowerCase());
    if (name !== h.replace(/^\ufeff/, '').trim()) renamed.push([h, name]);
    return name;
  });
  const body = header ? data.slice(1) : data;
  const bodyLines = header ? dataLines.slice(1) : dataLines;
  const short: number[] = [];
  const long: number[] = [];
  body.forEach((r, i) => {
    if (r.length < width) short.push(bodyLines[i]);
    else if (r.length > width) long.push(bodyLines[i]);
  });
  return { headers, rows: body, lines: bodyLines, renamed: header ? renamed : [], short, long, blank };
}

export interface SqlResult {
  sql: string;
  statements: number;
  rows: number;
  columns: number;
  /** 고른 타입으로 못 읽어 문자열로 넣은 값: 컬럼 이름 → 개수 */
  fallback: Record<string, number>;
  /** 4바이트 글자가 든 칸 수 (MySQL utf8mb3 컬럼이면 안 들어감) */
  supplementary: number;
  /** SQL Server 1,000행 제한으로 줄인 배치 크기 (안 줄였으면 null) */
  batchClamped: number | null;
  /** MySQL: VARCHAR 최대 바이트 합 (utf8mb4 기준, 행 크기 한도 65,535 비교용) */
  varcharBytes: number;
}

export function buildSql(table: Table, cols: ColumnInfo[], settings: ColumnSetting[], o: SqlOptions): SqlResult {
  const d = o.dialect;
  const active = cols.filter((c) => settings[c.index]?.include !== false);
  const types = active.map((c) => effectiveType(c, settings[c.index]?.choice ?? 'auto'));
  const names = active.map((c) => quoteIdent(settings[c.index]?.name.trim() || c.header, d, o.quote));
  const tbl = quoteTable(o.table.trim() || 'my_table', d, o.quote);
  const target = o.columnList ? `${tbl} (${names.join(', ')})` : tbl;
  const fallback: Record<string, number> = {};
  let supplementary = 0;

  const values = table.rows.map((row) => {
    const cells = active.map((c, k) => {
      const t = types[k];
      const v = cellValue(row[c.index], o);
      if (v === null) return 'NULL';
      if (v === '' && t !== 'text') return 'NULL';
      if (t === 'integer' || t === 'decimal') {
        const n = parseNumber(v);
        if (n) return n.text;
      } else if (t === 'date' || t === 'datetime') {
        const dt = parseDateTime(v);
        if (dt) return dateLiteral(dt, t === 'datetime', d);
      }
      if (t !== 'text') fallback[c.header] = (fallback[c.header] ?? 0) + 1;
      if (v.length > [...v].length) supplementary++;
      return stringLiteral(v, o);
    });
    return `(${cells.join(', ')})`;
  });

  let batch = Math.max(1, Math.floor(o.batch) || 1);
  let batchClamped: number | null = null;
  if (d === 'sqlserver' && batch > SQLSERVER_MAX_ROWS) {
    batch = SQLSERVER_MAX_ROWS;
    batchClamped = batch;
  }

  const parts: string[] = [];
  if (o.createTable) {
    const defs = active.map((c, k) => `  ${names[k]} ${sqlType(c, types[k], d)}`);
    parts.push(`CREATE TABLE ${tbl} (\n${defs.join(',\n')}\n);`);
  }
  if (o.transaction && d !== 'oracle') parts.push(d === 'mysql' ? 'START TRANSACTION;' : d === 'postgresql' ? 'BEGIN;' : 'BEGIN TRANSACTION;');

  let statements = 0;
  if (active.length) {
    const inserts: string[] = [];
    for (let i = 0; i < values.length; i += batch) {
      const chunk = values.slice(i, i + batch);
      statements++;
      if (chunk.length === 1) inserts.push(`INSERT INTO ${target} VALUES ${chunk[0]};`);
      else if (d === 'oracle') inserts.push(`INSERT ALL\n${chunk.map((v) => `  INTO ${target} VALUES ${v}`).join('\n')}\nSELECT 1 FROM DUAL;`);
      else inserts.push(`INSERT INTO ${target} VALUES\n${chunk.join(',\n')};`);
    }
    if (inserts.length) parts.push(inserts.join(batch === 1 ? '\n' : '\n\n'));
  }
  if (o.transaction) parts.push('COMMIT;');

  const varcharBytes =
    d === 'mysql' ? active.reduce((s, c, k) => (sqlType(c, types[k], d).startsWith('VARCHAR(') ? s + Math.max(1, c.maxLen) * 4 : s), 0) : 0;
  return { sql: parts.join('\n\n') + (parts.length ? '\n' : ''), statements, rows: active.length ? values.length : 0, columns: active.length, fallback, supplementary, batchClamped, varcharBytes };
}
