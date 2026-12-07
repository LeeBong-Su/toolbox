import { describe, expect, it } from 'vitest';
import { formatSql } from '@/lib/sqlFormat';

const base = { dialect: 'mysql' as const, keywordCase: 'upper' as const, indent: 2 as const };

describe('SQL 포매터', () => {
  it('MySQL: 키워드 대문자, 절마다 줄바꿈', () => {
    expect(formatSql('select a, b from t join u on t.id=u.id where x = 1 and y in (1,2) order by a', base)).toBe(
      'SELECT\n  a,\n  b\nFROM\n  t\n  JOIN u ON t.id = u.id\nWHERE\n  x = 1\n  AND y IN (1, 2)\nORDER BY\n  a',
    );
  });
  it('백틱·주석·문자열은 그대로 둔다', () => {
    const out = formatSql("select `order`, 'a  b' -- 주석\nfrom `t`", base);
    expect(out).toContain('`order`');
    expect(out).toContain("'a  b'");
    expect(out).toContain('-- 주석');
  });
  it('Oracle 방언 (CONNECT BY, dual)', () => {
    expect(formatSql('select level from dual connect by level <= 3', { ...base, dialect: 'plsql' })).toBe('SELECT\n  LEVEL\nFROM\n  dual\nCONNECT BY LEVEL <= 3');
  });
  it('소문자 키워드·탭 들여쓰기·여러 문장', () => {
    const out = formatSql('SELECT 1; SELECT 2', { ...base, keywordCase: 'lower', indent: 'tab' });
    expect(out).toBe('select\n\t1;\n\nselect\n\t2');
  });
  it('해석 오류는 줄·칸을 알려 준다', () => {
    expect(() => formatSql('select from where (', base)).toThrow(/1번째 줄 \d+번째 칸/);
  });
});
