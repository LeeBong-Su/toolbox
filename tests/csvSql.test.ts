// CSV 읽기 (src/lib/csv.ts) · SQL INSERT 만들기 (src/lib/csvSql.ts)
import { describe, expect, it } from 'vitest';
import { decodeTextFile, detectDelimiter, parseDelimited } from '@/lib/csv';
import { encodeCp949 } from '@/lib/cp949';
import {
  buildSql,
  defaultSqlOptions,
  inferColumns,
  parseDateTime,
  parseNumber,
  quoteIdent,
  quoteTable,
  sqlType,
  toTable,
  type ColumnSetting,
  type SqlOptions,
} from '@/lib/csvSql';

describe('CSV 파싱', () => {
  it('따옴표 안의 쉼표·줄바꿈·"" , CRLF, 끝 줄바꿈', () => {
    const r = parseDelimited('a,b,c\r\n1,"x, y","say ""hi"""\r\n2,"여러\n줄",\r\n', ',');
    expect(r.rows).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
      ['2', '여러\n줄', ''],
    ]);
    expect(r.lines).toEqual([1, 2, 3]);
    expect(r.unclosedQuoteLine).toBeNull();
  });

  it('줄 번호는 따옴표 안 줄바꿈까지 센다, 칸 중간 따옴표는 글자, BOM은 뺀다', () => {
    const r = parseDelimited('\ufeffh\n"a\nb"\nab"c\n', ',');
    expect(r.rows).toEqual([['h'], ['a\nb'], ['ab"c']]);
    expect(r.lines).toEqual([1, 2, 4]);
  });

  it('닫히지 않은 따옴표', () => {
    const r = parseDelimited('a,b\n1,"oops\n2,3', ',');
    expect(r.unclosedQuoteLine).toBe(2);
    expect(r.rows[1]).toEqual(['1', 'oops\n2,3']);
  });

  it('구분자 감지: 엑셀에서 복사한 탭, 쉼표, 세미콜론, 따옴표 안 쉼표는 무시', () => {
    expect(detectDelimiter('이름\t주소\n홍길동\t서울, 종로\n')).toBe('\t');
    expect(detectDelimiter('a,b,c\n1,2,3\n')).toBe(',');
    expect(detectDelimiter('a;b;c\n1;2,5;3\n')).toBe(';');
    expect(detectDelimiter('name|memo\n"x,y,z"|1\n')).toBe('|');
    expect(detectDelimiter('한 칸짜리\n값\n')).toBe(',');
  });
});

describe('파일 인코딩', () => {
  const csv = '이름,나이\n홍길동,30\n';
  it('UTF-8(BOM 있음·없음), 엑셀 CSV(CP949), UTF-16 LE(BOM)', () => {
    const utf8 = new TextEncoder().encode(csv);
    expect(decodeTextFile(utf8)).toMatchObject({ text: csv, encoding: 'utf-8', bom: false, lossy: false });
    expect(decodeTextFile(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]))).toMatchObject({ text: csv, encoding: 'utf-8', bom: true });
    expect(decodeTextFile(encodeCp949(csv)!)).toMatchObject({ text: csv, encoding: 'cp949', lossy: false });
    const u16 = new Uint8Array(2 + csv.length * 2);
    u16.set([0xff, 0xfe]);
    for (let i = 0; i < csv.length; i++) [u16[2 + i * 2], u16[3 + i * 2]] = [csv.charCodeAt(i) & 0xff, csv.charCodeAt(i) >> 8];
    expect(decodeTextFile(u16)).toMatchObject({ text: csv, encoding: 'utf-16le', bom: true });
  });
  it('직접 고르면 그 인코딩으로, 못 푸는 바이트는 lossy', () => {
    const cp = encodeCp949(csv)!;
    expect(decodeTextFile(cp, 'utf-8').lossy).toBe(true);
    expect(decodeTextFile(cp, 'cp949').text).toBe(csv);
  });
});

describe('값 판별', () => {
  it('숫자: 0으로 시작하는 코드는 글, 천 단위 쉼표는 뺀다, 지수 표기는 글', () => {
    expect(parseNumber('123')).toMatchObject({ text: '123', intDigits: 3, scale: 0 });
    expect(parseNumber('-0.50')).toMatchObject({ text: '-0.50', intDigits: 1, scale: 2 });
    expect(parseNumber('1,234,567.5')).toMatchObject({ text: '1234567.5', intDigits: 7, scale: 1, commas: true });
    expect(parseNumber('0')).toMatchObject({ text: '0' });
    for (const s of ['007', '01012345678', '1e5', '1,23', '12,3456', '.5', '1.', '+1', ' 1']) expect(parseNumber(s), s).toBeNull();
  });

  it('날짜·시각: 여러 표기, 오전/오후, 없는 날짜는 아님', () => {
    expect(parseDateTime('2026-12-10')).toEqual({ date: '2026-12-10', time: null, frac: '' });
    expect(parseDateTime('2026/1/5')!.date).toBe('2026-01-05');
    expect(parseDateTime('2026. 1. 5.')!.date).toBe('2026-01-05');
    expect(parseDateTime('2026-12-10 14:30')).toEqual({ date: '2026-12-10', time: '14:30:00', frac: '' });
    expect(parseDateTime('2026-12-10T09:05:07.123')).toEqual({ date: '2026-12-10', time: '09:05:07', frac: '123' });
    expect(parseDateTime('2026-12-10 오후 2:30:00')!.time).toBe('14:30:00');
    expect(parseDateTime('2026-12-10 오전 12:10')!.time).toBe('00:10:00');
    expect(parseDateTime('2026-12-10 12:00 PM')!.time).toBe('12:00:00');
    for (const s of ['2026-02-29', '2026-13-01', '2026-12-10 24:00', '2026-12-10 오후 13:00', '20261210', '12/10/2026']) expect(parseDateTime(s), s).toBeNull();
    expect(parseDateTime('2028-02-29')).not.toBeNull();
  });
});

const rules = { emptyAs: 'null' as const, nullTokens: true, trim: false };
const SAMPLE = [
  'id,name,phone,joined,point,memo',
  '1,홍길동,010-1234-5678,2026-01-05,1200,',
  '2,"O\'Neil, Kim",01098765432,2026-03-17 14:30:00,35.5,"여러 줄',
  '메모"',
  '3,김철수,,2026.12.10,0,NULL',
].join('\n');

function prepare(text: string, header = true) {
  const p = parseDelimited(text, detectDelimiter(text));
  const t = toTable(p.rows, p.lines, header);
  const cols = inferColumns(t.headers, t.rows, rules);
  const settings: ColumnSetting[] = cols.map((c) => ({ name: c.header, choice: 'auto', include: true }));
  return { t, cols, settings };
}
const opts = (o: Partial<SqlOptions>): SqlOptions => ({ ...defaultSqlOptions, table: 'members', ...o });

describe('컬럼 추정', () => {
  it('정수·글·날짜시각·소수, 0으로 시작하는 전화번호는 글', () => {
    const { cols } = prepare(SAMPLE);
    expect(cols.map((c) => c.detected)).toEqual(['integer', 'text', 'text', 'datetime', 'decimal', 'text']);
    expect(cols[4]).toMatchObject({ intDigits: 4, scale: 1 });
    expect(cols[5]).toMatchObject({ filled: 1, nulls: 2, maxLen: 7 }); // '여러 줄\n메모'
    expect(cols[1]).toMatchObject({ maxLen: 11, sample: '홍길동' });
  });

  it('머리글: 빈 이름·겹치는 이름, 칸 수가 다른 행, 빈 행', () => {
    const p = parseDelimited('a,,a,A\n1,2,3,4\n\n5,6\n7,8,9,10,11\n,,,\n', ',');
    const t = toTable(p.rows, p.lines, true);
    expect(t.headers).toEqual(['a', 'col2', 'a_2', 'A_3']);
    expect(t.renamed).toEqual([['', 'col2'], ['a', 'a_2'], ['A', 'A_3']]);
    expect(t.rows.length).toBe(3);
    expect([t.short, t.long, t.blank]).toEqual([[4], [5], 2]);
    const noHeader = toTable(p.rows, p.lines, false);
    expect(noHeader.headers).toEqual(['col1', 'col2', 'col3', 'col4', 'col5']);
  });

  it('정수 범위: INT → BIGINT → DECIMAL', () => {
    const t = (v: string) => inferColumns(['n'], [[v]], rules)[0];
    expect(t('2147483647').intRange).toBe(32);
    expect(t('2147483648').intRange).toBe(64);
    expect(t('-9223372036854775808').intRange).toBe(64);
    expect(t('9223372036854775808').intRange).toBe(0);
  });
});

describe('식별자', () => {
  it('필요할 때만: 영문·숫자·밑줄이면 그대로, 한글·공백·예약어는 DB별 따옴표', () => {
    expect(quoteIdent('user_id', 'mysql', 'auto')).toBe('user_id');
    expect(quoteIdent('이름', 'mysql', 'auto')).toBe('`이름`');
    expect(quoteIdent('order', 'postgresql', 'auto')).toBe('"order"');
    expect(quoteIdent('first name', 'sqlserver', 'auto')).toBe('[first name]');
    expect(quoteIdent('1st', 'oracle', 'auto')).toBe('"1st"');
    expect(quoteIdent('a`b', 'mysql', 'always')).toBe('`a``b`');
    expect(quoteIdent('a]b', 'sqlserver', 'always')).toBe('[a]]b]');
    expect(quoteIdent('a"b', 'sqlite', 'always')).toBe('"a""b"');
    expect(quoteTable('hr.직원', 'oracle', 'auto')).toBe('hr."직원"');
  });
});

describe('INSERT 만들기', () => {
  it('MySQL: 여러 행 VALUES, 작은따옴표 두 번, 빈 칸·NULL 글자는 NULL', () => {
    const { t, cols, settings } = prepare(SAMPLE);
    const r = buildSql(t, cols, settings, opts({ dialect: 'mysql' }));
    expect(r.sql).toBe(
      [
        'INSERT INTO members (id, name, phone, joined, point, memo) VALUES',
        "(1, '홍길동', '010-1234-5678', '2026-01-05 00:00:00', 1200, NULL),",
        "(2, 'O''Neil, Kim', '01098765432', '2026-03-17 14:30:00', 35.5, '여러 줄\n메모'),",
        "(3, '김철수', NULL, '2026-12-10 00:00:00', 0, NULL);",
        '',
      ].join('\n'),
    );
    expect(r).toMatchObject({ statements: 1, rows: 3, columns: 6 });
  });

  it('Oracle: INSERT ALL … SELECT 1 FROM DUAL, TIMESTAMP 리터럴 / 한 행씩', () => {
    const { t, cols, settings } = prepare(SAMPLE);
    const r = buildSql(t, cols, settings, opts({ dialect: 'oracle' }));
    expect(r.sql.split('\n').slice(0, 2)).toEqual([
      'INSERT ALL',
      "  INTO members (id, name, phone, joined, point, memo) VALUES (1, '홍길동', '010-1234-5678', TIMESTAMP '2026-01-05 00:00:00', 1200, NULL)",
    ]);
    expect(r.sql.trimEnd().endsWith('SELECT 1 FROM DUAL;')).toBe(true);
    const one = buildSql(t, cols, settings, opts({ dialect: 'oracle', batch: 1 }));
    expect(one.statements).toBe(3);
    expect(one.sql.split('\n')[0]).toBe(
      "INSERT INTO members (id, name, phone, joined, point, memo) VALUES (1, '홍길동', '010-1234-5678', TIMESTAMP '2026-01-05 00:00:00', 1200, NULL);",
    );
  });

  it('날짜만 있는 컬럼: MySQL·PG·SQLite는 YYYY-MM-DD, Oracle DATE, SQL Server yyyyMMdd', () => {
    const { t, cols, settings } = prepare('d\n2026-12-10\n');
    const sql = (dialect: SqlOptions['dialect']) => buildSql(t, cols, settings, opts({ dialect, columnList: false })).sql.trim();
    expect(sql('mysql')).toBe("INSERT INTO members VALUES ('2026-12-10');");
    expect(sql('oracle')).toBe("INSERT INTO members VALUES (DATE '2026-12-10');");
    expect(sql('sqlserver')).toBe("INSERT INTO members VALUES ('20261210');");
    const dt = prepare('d\n2026-12-10 오후 3:04:05\n');
    expect(buildSql(dt.t, dt.cols, dt.settings, opts({ dialect: 'sqlserver' })).sql).toContain("('2026-12-10T15:04:05')");
  });

  it('백슬래시: MySQL은 \\\\ (끌 수 있음), PostgreSQL은 그대로', () => {
    const { t, cols, settings } = prepare('path\nC:\\temp\\new\n');
    expect(buildSql(t, cols, settings, opts({ dialect: 'mysql' })).sql).toContain("('C:\\\\temp\\\\new')");
    expect(buildSql(t, cols, settings, opts({ dialect: 'mysql', backslash: false })).sql).toContain("('C:\\temp\\new')");
    expect(buildSql(t, cols, settings, opts({ dialect: 'postgresql' })).sql).toContain("('C:\\temp\\new')");
  });

  it("SQL Server: 한글이 든 문자열만 N'…', 한 문장 1,000행으로 줄임", () => {
    const rows = ['name', 'abc', '가나', ...Array.from({ length: 1498 }, (_, i) => `r${i}`)].join('\n');
    const { t, cols, settings } = prepare(rows);
    const r = buildSql(t, cols, settings, opts({ dialect: 'sqlserver', batch: 5000 }));
    expect(r).toMatchObject({ statements: 2, rows: 1500, batchClamped: 1000 });
    expect(r.sql).toContain("('abc'),\n(N'가나'),");
    expect(buildSql(t, cols, settings, opts({ dialect: 'sqlserver', nPrefix: false })).sql).toContain("('가나')");
  });

  it('옵션: 빈 칸을 빈 문자열로(숫자 컬럼은 NULL), 공백 지우기, NULL 글자 끄기, 컬럼 빼기·이름 바꾸기', () => {
    const { t, cols, settings } = prepare('a,b,c\n , 7 ,NULL\nx,,\\N\n');
    settings[0] = { name: 'col_a', choice: 'auto', include: true };
    const base = opts({ dialect: 'postgresql', emptyAs: 'empty', trim: true, nullTokens: false });
    // b는 공백이 있는 채로 추정해서 글 컬럼, 값은 지운 뒤 넣는다
    expect(buildSql(t, cols, settings, base).sql).toBe("INSERT INTO members (col_a, b, c) VALUES\n('', '7', 'NULL'),\n('x', '', '\\N');\n");
    // 공백을 지우면 b는 숫자 컬럼 (추정은 지운 값으로 다시)
    const trimmed = inferColumns(t.headers, t.rows, { emptyAs: 'empty', nullTokens: true, trim: true });
    expect(trimmed[1].detected).toBe('integer');
    settings[2] = { ...settings[2], include: false };
    expect(buildSql(t, trimmed, settings, { ...base, nullTokens: true }).sql).toBe("INSERT INTO members (col_a, b) VALUES\n('', 7),\n('x', NULL);\n");
  });

  it('타입을 직접 고르면: 숫자로 못 읽는 값은 문자열로 넣고 개수를 알려 준다', () => {
    const { t, cols, settings } = prepare('v\n10\nabc\n007\n');
    settings[0] = { ...settings[0], choice: 'number' };
    const r = buildSql(t, cols, settings, opts({}));
    expect(r.sql).toContain("(10),\n('abc'),\n('007')");
    expect(r.fallback).toEqual({ v: 2 });
  });

  it('트랜잭션·CREATE TABLE, 4바이트 글자 수', () => {
    const { t, cols, settings } = prepare(SAMPLE + '\n4,이모지😀,,2026-12-10 09:00:00.5,99999.25,x');
    const my = buildSql(t, cols, settings, opts({ dialect: 'mysql', transaction: true, createTable: true, batch: 2 }));
    expect(my.sql.startsWith(
      'CREATE TABLE members (\n  id INT,\n  name VARCHAR(11),\n  phone VARCHAR(13),\n  joined DATETIME(1),\n  point DECIMAL(7,2),\n  memo VARCHAR(7)\n);\n\nSTART TRANSACTION;\n\nINSERT INTO',
    )).toBe(true);
    expect(my.sql.trimEnd().endsWith(";\n\nCOMMIT;")).toBe(true);
    expect(my).toMatchObject({ statements: 2, supplementary: 1 });
    const ora = buildSql(t, cols, settings, opts({ dialect: 'oracle', transaction: true, createTable: true }));
    expect(ora.sql).toContain('  id NUMBER(1),\n  name VARCHAR2(11 CHAR),\n  phone VARCHAR2(13 CHAR),\n  joined TIMESTAMP(1),\n  point NUMBER(7,2),');
    expect(ora.sql).not.toContain('BEGIN');
    const ms = buildSql(t, cols, settings, opts({ dialect: 'sqlserver', createTable: true, transaction: true }));
    expect(ms.sql).toContain('  name NVARCHAR(11),');
    expect(ms.sql).toContain('  joined DATETIME2(1),');
    expect(ms.sql).toContain('BEGIN TRANSACTION;');
    expect(buildSql(t, cols, settings, opts({ dialect: 'postgresql', transaction: true })).sql.startsWith('BEGIN;')).toBe(true);
  });

  it('CREATE 타입 경계: 긴 글, 큰 정수, 날짜', () => {
    const col = (v: string) => inferColumns(['c'], [[v]], rules)[0];
    expect(sqlType(col('x'.repeat(1001)), 'text', 'mysql')).toBe('TEXT');
    expect(sqlType(col('가'.repeat(22000)), 'text', 'mysql')).toBe('MEDIUMTEXT'); // 66,000바이트
    expect(sqlType(col('가'.repeat(1400)), 'text', 'oracle')).toBe('CLOB'); // 4,200바이트
    expect(sqlType(col('가'.repeat(1333)), 'text', 'oracle')).toBe('VARCHAR2(1333 CHAR)');
    expect(sqlType(col('x'.repeat(4001)), 'text', 'sqlserver')).toBe('NVARCHAR(MAX)');
    expect(sqlType(col('😀😀'), 'text', 'sqlserver')).toBe('NVARCHAR(4)'); // n은 byte-pair(UTF-16 단위), 이모지는 2개씩
    expect(sqlType(col('3000000000'), 'integer', 'postgresql')).toBe('BIGINT');
    expect(sqlType(col('12345678901234567890'), 'integer', 'mysql')).toBe('DECIMAL(20,0)');
    expect(sqlType(col('2026-12-10'), 'date', 'sqlite')).toBe('TEXT');
    expect(sqlType(col('2026-12-10 10:00'), 'datetime', 'oracle')).toBe('DATE');
  });

  it('MySQL VARCHAR 합계 바이트 (utf8mb4 4바이트 기준)', () => {
    const { t, cols, settings } = prepare('a,b\n' + 'x'.repeat(10) + ',' + 'y'.repeat(20) + '\n');
    expect(buildSql(t, cols, settings, opts({ dialect: 'mysql' })).varcharBytes).toBe(120);
  });
});
