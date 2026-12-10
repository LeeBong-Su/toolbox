// 진법 변환 (src/lib/radix.ts)
import { describe, expect, it } from 'vitest';
import { groupDigits, mysqlFit, parseNumber, pgFit, setBits, sqlConversions, toBase, widthInfo, type Parsed } from '@/lib/radix';

const ok = (s: string, b: number | 'auto' = 'auto') => {
  const p = parseNumber(s, b);
  if ('error' in p) throw new Error(p.error);
  return p;
};

describe('읽기', () => {
  it('자동: 접두사·SQL 리터럴·a~f·10진', () => {
    expect(ok('0xFF')).toMatchObject({ value: 255n, base: 16, detected: 'prefix-0x' });
    expect(ok('0b1010_1010')).toMatchObject({ value: 170n, base: 2, detected: 'prefix-0b' });
    expect(ok('0O755')).toMatchObject({ value: 493n, base: 8 });
    expect(ok("X'0FFF'")).toMatchObject({ value: 4095n, detected: 'sql-x' });
    expect(ok("b'101'")).toMatchObject({ value: 5n, detected: 'sql-b' });
    expect(ok('DEADBEEF')).toMatchObject({ value: 0xdeadbeefn, detected: 'hex-letters' });
    expect(ok('1,234,567')).toMatchObject({ value: 1234567n, base: 10 });
    expect(ok("1'000 000")).toMatchObject({ value: 1000000n });
    expect(ok('-0x8000').value).toBe(-32768n);
    expect(ok(' + 42 ').value).toBe(42n);
  });
  it('0으로 시작하는 10진수 표시, 숫자만 남기기', () => {
    expect(ok('0755')).toMatchObject({ value: 755n, leadingZero: true, digits: '755' });
    expect(ok('0').leadingZero).toBe(false);
    expect(ok('0x00ff').digits).toBe('ff');
  });
  it('직접 고른 진법: 그 진법 접두사만 뗀다', () => {
    expect(ok('0b12', 16).value).toBe(0x0b12n);
    expect(ok('0x1f', 16).value).toBe(31n);
    expect(ok('zz', 36).value).toBe(1295n);
    expect(ok('abc', 13).value).toBe(10n * 169n + 11n * 13n + 12n);
    expect(parseNumber('0x1f', 10)).toMatchObject({ error: expect.stringContaining("'x'") });
    expect(parseNumber('19', 8)).toMatchObject({ error: expect.stringContaining("'9'는 8진수") });
    expect(parseNumber('xyz', 'auto')).toMatchObject({ error: expect.stringContaining('직접 고르세요') });
    expect(parseNumber('', 'auto')).toHaveProperty('error');
    expect(parseNumber('-', 'auto')).toHaveProperty('error');
  });
  it('큰 수도 정확히', () => {
    const big = '1' + '0'.repeat(100);
    expect(ok(big).value).toBe(10n ** 100n);
    expect(toBase(ok('0x' + 'f'.repeat(64)).value, 10)).toBe((2n ** 256n - 1n).toString());
  });
});

describe('쓰기·묶기', () => {
  it('toBase·groupDigits', () => {
    expect(toBase(255n, 16, true)).toBe('FF');
    expect(toBase(-255n, 2)).toBe('-11111111');
    expect(toBase(1295n, 36)).toBe('zz');
    expect(groupDigits('11111111', 4, ' ')).toBe('1111 1111');
    expect(groupDigits('1234567', 3, ',')).toBe('1,234,567');
    expect(groupDigits('-101', 4, ' ')).toBe('-101');
    expect(groupDigits('abcdef', 4, '_')).toBe('ab_cdef');
  });
});

describe('비트 폭·DB 정수형', () => {
  it('2의 보수', () => {
    expect(widthInfo(-1n, 8)).toMatchObject({ pattern: 255n, fitsSigned: true, fitsUnsigned: false, asSigned: -1n, asUnsigned: 255n });
    expect(widthInfo(0xffffffffn, 32)).toMatchObject({ fitsSigned: false, fitsUnsigned: true, asSigned: -1n });
    expect(widthInfo(128n, 8)).toMatchObject({ fitsSigned: false, fitsUnsigned: true, asSigned: -128n });
    expect(widthInfo(-129n, 8).pattern).toBeNull();
    expect(widthInfo(1n << 64n, 64).pattern).toBeNull();
  });
  it('MySQL 정수형 표 (integer-types)와 PG', () => {
    expect(mysqlFit(127n)).toEqual({ signed: 'TINYINT', unsigned: 'TINYINT UNSIGNED' });
    expect(mysqlFit(255n)).toEqual({ signed: 'SMALLINT', unsigned: 'TINYINT UNSIGNED' });
    expect(mysqlFit(-8388608n)).toEqual({ signed: 'MEDIUMINT', unsigned: null });
    expect(mysqlFit(16777215n)).toEqual({ signed: 'INT', unsigned: 'MEDIUMINT UNSIGNED' });
    expect(mysqlFit(4294967295n)).toEqual({ signed: 'BIGINT', unsigned: 'INT UNSIGNED' });
    expect(mysqlFit(2n ** 64n - 1n)).toEqual({ signed: null, unsigned: 'BIGINT UNSIGNED' });
    expect(mysqlFit(2n ** 64n)).toEqual({ signed: null, unsigned: null });
    expect([pgFit(32767n), pgFit(32768n), pgFit(-2147483648n), pgFit(2147483648n), pgFit(2n ** 63n)]).toEqual(['smallint', 'integer', 'integer', 'bigint', 'numeric']);
  });
  it('켜진 비트', () => {
    expect(setBits(0b1010_0001n)).toEqual([0, 5, 7]);
    expect(setBits(0n)).toEqual([]);
    expect(setBits(-1n)).toBeNull();
  });
});

/**
 * 아래 SQL과 결과는 MariaDB 11.4.13, PostgreSQL 17.12, Oracle 23 Free 컨테이너에서 그대로 실행해 확인한 값이다
 * (값 26개에서 나온 178줄 전체 불일치 0, 그중 일부): [입력, 진법, DB, SQL, 결과]
 */
const DB_CHECKED: [string, number | 'auto', string, string, string][] = [
  ["255", "auto", 'mysql', "SELECT CONV('255', 10, 16);", "FF"],
  ["255", "auto", 'mysql', "SELECT CONV('255', 10, 2);", "11111111"],
  ["255", "auto", 'mysql', "SELECT 0xFF + 0;", "255"],
  ["255", "auto", 'postgresql', "SELECT 0xff;", "255"],
  ["255", "auto", 'postgresql', "SELECT to_hex(255);", "ff"],
  ["255", "auto", 'postgresql', "SELECT to_bin(255);", "11111111"],
  ["255", "auto", 'postgresql', "SELECT ('x' || lpad('ff', 16, '0'))::bit(64)::bigint;", "255"],
  ["255", "auto", 'oracle', "SELECT TO_CHAR(255, 'FMXX') FROM dual;", "FF"],
  ["255", "auto", 'oracle', "SELECT TO_NUMBER('FF', 'XX') FROM dual;", "255"],
  ["-255", "auto", 'mysql', "SELECT CONV('-255', 10, -16);", "-FF"],
  ["-255", "auto", 'mysql', "SELECT CONV('-255', 10, -2);", "-11111111"],
  ["-255", "auto", 'mysql', "SELECT HEX(-255);", "FFFFFFFFFFFFFF01"],
  ["-255", "auto", 'postgresql', "SELECT -0xff;", "-255"],
  ["-255", "auto", 'postgresql', "SELECT to_hex(-255);", "ffffff01"],
  ["-255", "auto", 'postgresql', "SELECT to_bin(-255);", "11111111111111111111111100000001"],
  ["-1", "auto", 'mysql', "SELECT CONV('-1', 10, -16);", "-1"],
  ["-1", "auto", 'mysql', "SELECT CONV('-1', 10, -2);", "-1"],
  ["-1", "auto", 'mysql', "SELECT HEX(-1);", "FFFFFFFFFFFFFFFF"],
  ["-1", "auto", 'postgresql', "SELECT -0x1;", "-1"],
  ["-1", "auto", 'postgresql', "SELECT to_hex(-1);", "ffffffff"],
  ["-1", "auto", 'postgresql', "SELECT to_bin(-1);", "11111111111111111111111111111111"],
  ["zz", 36, 'mysql', "SELECT CONV('zz', 36, 10);", "1295"],
  ["zz", 36, 'mysql', "SELECT CONV('zz', 36, 16);", "50F"],
  ["zz", 36, 'mysql', "SELECT CONV('zz', 36, 2);", "10100001111"],
  ["zz", 36, 'mysql', "SELECT 0x50F + 0;", "1295"],
  ["zz", 36, 'postgresql', "SELECT 0x50f;", "1295"],
  ["zz", 36, 'postgresql', "SELECT to_hex(1295);", "50f"],
  ["zz", 36, 'postgresql', "SELECT to_bin(1295);", "10100001111"],
  ["zz", 36, 'postgresql', "SELECT ('x' || lpad('50f', 16, '0'))::bit(64)::bigint;", "1295"],
  ["zz", 36, 'oracle', "SELECT TO_CHAR(1295, 'FMXXX') FROM dual;", "50F"],
  ["zz", 36, 'oracle', "SELECT TO_NUMBER('50F', 'XXX') FROM dual;", "1295"],
  ["-2147483648", "auto", 'mysql', "SELECT CONV('-2147483648', 10, -16);", "-80000000"],
  ["-2147483648", "auto", 'mysql', "SELECT CONV('-2147483648', 10, -2);", "-10000000000000000000000000000000"],
  ["-2147483648", "auto", 'mysql', "SELECT HEX(-2147483648);", "FFFFFFFF80000000"],
  ["-2147483648", "auto", 'postgresql', "SELECT -0x80000000;", "-2147483648"],
  ["-2147483648", "auto", 'postgresql', "SELECT to_hex(-2147483648);", "80000000"],
  ["-2147483648", "auto", 'postgresql', "SELECT to_bin(-2147483648);", "10000000000000000000000000000000"],
  ["-9223372036854775808", "auto", 'mysql', "SELECT CONV('-9223372036854775808', 10, -16);", "-8000000000000000"],
  ["-9223372036854775808", "auto", 'mysql', "SELECT CONV('-9223372036854775808', 10, -2);", "-1000000000000000000000000000000000000000000000000000000000000000"],
  ["-9223372036854775808", "auto", 'mysql', "SELECT HEX(-9223372036854775808);", "8000000000000000"],
  ["-9223372036854775808", "auto", 'postgresql', "SELECT -0x8000000000000000;", "-9223372036854775808"],
  ["-9223372036854775808", "auto", 'postgresql', "SELECT to_hex(-9223372036854775808);", "8000000000000000"],
  ["-9223372036854775808", "auto", 'postgresql', "SELECT to_bin(-9223372036854775808);", "1000000000000000000000000000000000000000000000000000000000000000"],
  ["18446744073709551615", "auto", 'mysql', "SELECT CONV('18446744073709551615', 10, 16);", "FFFFFFFFFFFFFFFF"],
  ["18446744073709551615", "auto", 'mysql', "SELECT CONV('18446744073709551615', 10, 2);", "1111111111111111111111111111111111111111111111111111111111111111"],
  ["18446744073709551615", "auto", 'mysql', "SELECT 0xFFFFFFFFFFFFFFFF + 0;", "18446744073709551615"],
  ["18446744073709551615", "auto", 'postgresql', "SELECT 0xffffffffffffffff;", "18446744073709551615"],
  ["18446744073709551615", "auto", 'oracle', "SELECT TO_CHAR(18446744073709551615, 'FMXXXXXXXXXXXXXXXX') FROM dual;", "FFFFFFFFFFFFFFFF"],
  ["18446744073709551615", "auto", 'oracle', "SELECT TO_NUMBER('FFFFFFFFFFFFFFFF', 'XXXXXXXXXXXXXXXX') FROM dual;", "18446744073709551615"],
  ["0xFFFF_FFFF_FFFF_FFFF_FF", "auto", 'postgresql', "SELECT 0xffffffffffffffffff;", "4722366482869645213695"],
  ["0xFFFF_FFFF_FFFF_FFFF_FF", "auto", 'oracle', "SELECT TO_CHAR(4722366482869645213695, 'FMXXXXXXXXXXXXXXXXXX') FROM dual;", "FFFFFFFFFFFFFFFFFF"],
  ["0xFFFF_FFFF_FFFF_FFFF_FF", "auto", 'oracle', "SELECT TO_NUMBER('FFFFFFFFFFFFFFFFFF', 'XXXXXXXXXXXXXXXXXX') FROM dual;", "4722366482869645213695"],
  ["DEADBEEF", "auto", 'mysql', "SELECT CONV('deadbeef', 16, 10);", "3735928559"],
  ["DEADBEEF", "auto", 'mysql', "SELECT CONV('deadbeef', 16, 2);", "11011110101011011011111011101111"],
  ["DEADBEEF", "auto", 'mysql', "SELECT 0xDEADBEEF + 0;", "3735928559"],
  ["DEADBEEF", "auto", 'postgresql', "SELECT 0xdeadbeef;", "3735928559"],
  ["DEADBEEF", "auto", 'postgresql', "SELECT to_hex(3735928559);", "deadbeef"],
  ["DEADBEEF", "auto", 'postgresql', "SELECT to_bin(3735928559);", "11011110101011011011111011101111"],
  ["DEADBEEF", "auto", 'postgresql', "SELECT ('x' || lpad('deadbeef', 16, '0'))::bit(64)::bigint;", "3735928559"],
  ["DEADBEEF", "auto", 'oracle', "SELECT TO_CHAR(3735928559, 'FMXXXXXXXX') FROM dual;", "DEADBEEF"],
  ["DEADBEEF", "auto", 'oracle', "SELECT TO_NUMBER('DEADBEEF', 'XXXXXXXX') FROM dual;", "3735928559"],
];

describe('SQL 변환식 (실제 DB에서 확인한 결과)', () => {
  it(`고정 사례 ${DB_CHECKED.length}줄`, () => {
    for (const [input, base, db, sql, result] of DB_CHECKED) {
      const lines = sqlConversions(ok(input, base)).find((g) => g.db === db)!.lines;
      expect(lines.find((l) => l.sql === sql)?.result, `${input} ${sql}`).toBe(result);
    }
  });
  it('못 만드는 경우', () => {
    const g = (s: string) => Object.fromEntries(sqlConversions(ok(s)).map((x) => [x.db, x]));
    expect(g('-1').oracle.unavailable).toContain('음수');
    expect(g('18446744073709551616').mysql.unavailable).toContain('64비트');
    expect(g('100000000000000000000000000000000000000').oracle.unavailable).toContain('38자리');
    expect(g('-9223372036854775809').postgresql.lines.map((l) => l.sql)).toEqual(['SELECT -0x8000000000000001;']);
  });
  it('CONV에 넣는 숫자에는 접두사·묶음 문자가 없다 (CONV(\'0x1f\',16,10) → 0, CONV(\'1_000\',10,16) → 1)', () => {
    for (const s of ['0x1F', '0b1_0000', '1,000', "X'0FFF'"]) {
      for (const l of sqlConversions(ok(s)).find((x) => x.db === 'mysql')!.lines.filter((l) => l.sql.includes('CONV'))) expect(l.sql).toMatch(/CONV\('-?[0-9a-z]+', \d+, -?\d+\)/);
    }
  });
});
