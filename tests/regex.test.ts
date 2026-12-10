// 정규식 테스터 (src/lib/regex.ts)
import { describe, expect, it } from 'vitest';
import { REGEX_EXAMPLES, explainError, groupNamesOf, normFlags, parseLiteral, runRegex, segments, tokenize, toSqlRegex, type RunResult } from '@/lib/regex';

const run = (p: string, f: string, t: string, r: string | null = null) => runRegex(p, f, t, r) as RunResult;

describe('리터럴·플래그', () => {
  it("'/abc/gi'를 나누고, 플래그는 아는 것만 순서대로", () => {
    expect(parseLiteral('/a\\/b/gi')).toEqual({ pattern: 'a\\/b', flags: 'gi' });
    expect(parseLiteral('abc')).toBeNull();
    expect(parseLiteral('//')).toBeNull();
    expect(normFlags('yigxg')).toBe('giy');
  });
});

describe('매치', () => {
  it('g면 전부, 없으면 첫 매치만 (자바스크립트와 같게)', () => {
    expect(run('\\d+', 'g', 'a1 b22 c333').matches.map((m) => m.text)).toEqual(['1', '22', '333']);
    expect(run('\\d+', '', 'a1 b22').matches.map((m) => m.text)).toEqual(['1']);
    expect(run('\\d+', '', 'a1 b22').total).toBe(1);
  });

  it('줄·칸 위치, 그룹 값과 위치, 안 걸린 그룹', () => {
    const r = run('(\\w)(\\d)?', 'g', 'ab\nc3');
    expect(r.matches.map((m) => [m.text, m.line, m.col])).toEqual([['a', 1, 1], ['b', 1, 2], ['c3', 2, 1]]);
    expect(r.matches[2].groups).toEqual(['c', '3']);
    expect(r.matches[2].spans).toEqual([[3, 4], [4, 5]]);
    expect(r.matches[0].groups).toEqual(['a', undefined]);
    expect(r.groupCount).toBe(2);
  });

  it('빈 매치에서 멈추지 않는다 (u면 이모지를 한 글자로)', () => {
    expect(run('x*', 'g', 'ab').total).toBe(3);
    expect(run('', 'gu', '😀a').matches.map((m) => m.index)).toEqual([0, 2, 3]);
  });

  it('개수 제한: 자세히는 keep개, 세기는 countLimit에서 멈춤', () => {
    const r = runRegex('a', 'g', 'a'.repeat(50), null, 10, 30) as RunResult;
    expect([r.matches.length, r.total, r.capped]).toEqual([10, 30, true]);
  });

  it('치환: $1·$<name>·$&, g가 없으면 첫 번째만', () => {
    expect(run('(?<y>\\d{4})-(\\d{2})', 'g', '2026-12 2027-01', '$2/$<y>').replaced).toBe('12/2026 01/2027');
    expect(run('o', '', 'foo', '[$&]').replaced).toBe('f[o]o');
    expect(run('o', 'g', 'foo', null).replaced).toBeNull();
  });

  it('잘못된 패턴은 오류 메시지 (V8 메시지는 한국어 설명을 붙인다)', () => {
    expect(runRegex('(a', 'g', 'a')).toEqual({ error: '여는 괄호 ( 가 닫히지 않았어요 (Unterminated group)' });
    expect(explainError("Invalid regular expression: /a)/dg: Unmatched ')'")).toBe("닫는 괄호 ) 의 짝이 없어요 (Unmatched ')')");
    expect(explainError('Invalid regular expression: /*/: Nothing to repeat')).toBe('*, +, ?, {n} 앞에 반복할 대상이 없어요 (Nothing to repeat)');
    expect(explainError('something else')).toBe('something else');
    expect(runRegex('a', 'gq', 'a')).not.toHaveProperty('error'); // 모르는 플래그는 뺀다
  });

  it('하이라이트 조각', () => {
    const r = run('b+', 'g', 'abbcb');
    expect(segments('abbcb', r.matches)).toEqual([{ text: 'a' }, { text: 'bb', match: 0 }, { text: 'c' }, { text: 'b', match: 1 }]);
  });

  it('그룹 이름 번호', () => {
    expect(groupNamesOf('(a)(?<x>b)(?:c)(?<이름>d)', '')).toEqual({ 2: 'x', 3: '이름' });
  });
});

describe('패턴 토큰', () => {
  it('이스케이프·그룹·문자 클래스', () => {
    const kinds = (p: string, f = '') =>
      tokenize(p, f)
        .filter((t) => t.type !== 'char')
        .map((t) => (t.type === 'escape' ? `${t.kind}:${t.raw}` : t.type === 'open' ? `open:${t.kind}` : t.type));
    expect(kinds('\\d\\b[\\b\\]]\\12\\k<n>')).toEqual(['class:\\d', 'boundary:\\b', 'classOpen', 'control:\\b', 'identity:\\]', 'classClose', 'backref:\\12', 'namedBackref:\\k<n>']);
    expect(kinds('\\p{L}\\u{1F600}\\uAC00\\x41\\t\\cA', 'u')).toEqual(['property:\\p{L}', 'unicodeBrace:\\u{1F600}', 'unicode4:\\uAC00', 'hex:\\x41', 'control:\\t', 'ctrlX:\\cA']);
    expect(kinds('\\p{L}')).toEqual(['identity:\\p']); // u 없으면 그냥 p
    expect(kinds('(a)(?:b)(?=c)(?!d)(?<=e)(?<!f)(?<g>h)(?i:j)')).toEqual(
      ['open:capture', 'close', 'open:noncapture', 'close', 'open:lookahead', 'close', 'open:lookahead', 'close', 'open:lookbehind', 'close', 'open:lookbehind', 'close', 'open:named', 'close', 'open:modifier', 'close'],
    );
    expect(kinds('[(]')).toEqual(['classOpen', 'classClose']);
  });
});

describe('SQL로 옮기기', () => {
  it('MySQL: match_type c/i·m·n, 문자열 안 백슬래시 두 번, 작은따옴표 두 번', () => {
    expect(toSqlRegex("^\\d+'s$", 'gm', 'mysql', 'name').sql).toBe("WHERE REGEXP_LIKE(name, '^\\\\d+''s$', 'cm')");
    expect(toSqlRegex('a.b', 'is', 'mysql', 'c').sql).toBe("WHERE REGEXP_LIKE(c, 'a.b', 'in')");
    expect(toSqlRegex('\\u{1F600}', 'u', 'mysql', 'c').pattern).toBe('\\x{1F600}');
    expect(toSqlRegex('(?<=a+)b', '', 'mysql', 'c').notes[0].level).toBe('error');
    expect(toSqlRegex('(?<=ab)c', '', 'mysql', 'c').notes).toEqual([]);
    expect(toSqlRegex('\\d', '', 'mysql', 'c').notes[0].text).toContain('유니코드 숫자');
  });

  it('MariaDB: REGEXP + 패턴 앞 옵션, \\uXXXX → \\x{XXXX}, 고정 길이 뒤 탐색', () => {
    expect(toSqlRegex('ab', '', 'mariadb', 'c').sql).toBe("WHERE c REGEXP '(?-i)ab'");
    expect(toSqlRegex('ab', 'ims', 'mariadb', 'c').sql).toBe("WHERE c REGEXP '(?ims)ab'");
    expect(toSqlRegex('\\uAC00', 'm', 'mariadb', 'c').sql).toBe("WHERE c REGEXP '(?m-i)\\\\x{AC00}'");
    expect(toSqlRegex('(?<=ab|c)d', '', 'mariadb', 'c').notes.some((n) => n.level === 'error')).toBe(true);
    expect(toSqlRegex('(?<=a{2})d', '', 'mariadb', 'c').notes.some((n) => n.level === 'error')).toBe(false);
  });

  it('PostgreSQL: ~ / ~*, 줄 옵션 (?p)(?n)(?w), \\b → \\y, 이름 그룹 → 번호 그룹, \\xHH → \\u00HH', () => {
    expect(toSqlRegex('\\bcat\\b', '', 'postgresql', 'c').sql).toBe("WHERE c ~ '(?p)\\ycat\\y'");
    expect(toSqlRegex('a', 'i', 'postgresql', 'c').sql).toBe("WHERE c ~* '(?p)a'");
    expect(toSqlRegex('^a$', 'm', 'postgresql', 'c').pattern).toBe('(?n)^a$');
    expect(toSqlRegex('a.b', 's', 'postgresql', 'c').pattern).toBe('a.b');
    expect(toSqlRegex('^a.b', 'ms', 'postgresql', 'c').pattern).toBe('(?w)^a.b');
    expect(toSqlRegex('(?<y>\\d{4})', '', 'postgresql', 'c').pattern).toBe('(?p)(\\d{4})');
    expect(toSqlRegex('\\x41B', '', 'postgresql', 'c').pattern).toBe('(?p)\\u0041B');
    expect(toSqlRegex('\\u{1F600}', 'u', 'postgresql', 'c').pattern).toBe('(?p)\\U0001F600');
    expect(toSqlRegex('C:\\\\', '', 'postgresql', 'c').sql).toBe("WHERE c ~ '(?p)C:\\\\'"); // 표준 문자열: 백슬래시 그대로
    expect(toSqlRegex('(?<y>a)\\k<y>', '', 'postgresql', 'c').notes.some((n) => n.level === 'error')).toBe(true);
    expect(toSqlRegex('\\p{L}', 'u', 'postgresql', 'c').notes[0].level).toBe('error');
    expect(toSqlRegex('[^a]', '', 'postgresql', 'c').notes.some((n) => n.level === 'warn')).toBe(true);
    expect(toSqlRegex('(?=(a)\\1)', '', 'postgresql', 'c').notes.some((n) => n.text.includes('역참조'))).toBe(true);
  });

  it('Oracle: REGEXP_LIKE match_param, (?:)·이름 그룹은 역참조가 없을 때만 번호 그룹으로, 탐색·\\b는 오류', () => {
    expect(toSqlRegex('(?:ab)+', 'i', 'oracle', 'c').sql).toBe("WHERE REGEXP_LIKE(c, '(ab)+', 'i')");
    expect(toSqlRegex("it's", 'ms', 'oracle', 'c').sql).toBe("WHERE REGEXP_LIKE(c, 'it''s', 'cmn')");
    expect(toSqlRegex('(?:a)(b)\\1', '', 'oracle', 'c').notes[0].level).toBe('error');
    for (const p of ['(?=a)', '(?<!a)b', '\\bword', '(?i:a)']) expect(toSqlRegex(p, '', 'oracle', 'c').notes.some((n) => n.level === 'error'), p).toBe(true);
    expect(toSqlRegex('\\t', '', 'oracle', 'c').notes[0].level).toBe('warn');
    expect(toSqlRegex('(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)\\10', '', 'oracle', 'c').notes.some((n) => n.text.includes('\\1~\\9'))).toBe(true);
    expect(toSqlRegex('\\d+\\s*\\w+?', '', 'oracle', 'c').notes).toEqual([]);
  });

  it('y 플래그는 빼고 알려 준다, 컬럼 이름이 비면 col', () => {
    const r = toSqlRegex('a', 'y', 'mysql', ' ');
    expect(r.sql).toBe("WHERE REGEXP_LIKE(col, 'a', 'c')");
    expect(r.notes[0].text).toContain('y(고정 위치)');
  });
});

describe('예시 패턴', () => {
  const expected: Record<string, string[]> = {
    이메일: ['help@example.com', 'kim.dba+alert@db-team.co.kr'],
    '휴대폰 번호': ['010-1234-5678', '01098765432'],
    '날짜 (이름 붙은 그룹)': ['2026-12-10', '2027-01-05'],
    'IPv4 주소': ['10.0.12.34', '192.168.0.100'],
    한글만: ['업그레이드', '체크리스트'],
    '줄 끝 공백': ['   ', '\t'],
    '슬로 쿼리 로그 시간': [
      '# Query_time: 3.204511  Lock_time: 0.000120 Rows_sent: 1  Rows_examined: 1048576',
      '# Query_time: 0.812300  Lock_time: 0.000098 Rows_sent: 20  Rows_examined: 52000',
    ],
    '겹친 단어': ['is is', 'The the'],
    'HTML 태그 지우기': ['<p>', '<b>', '</b>', '</p>'],
  };
  it('예시마다 예시 글에서 기대한 것만 찾는다', () => {
    expect(REGEX_EXAMPLES.map((e) => e.label)).toEqual(Object.keys(expected));
    for (const e of REGEX_EXAMPLES) expect(run(e.pattern, e.flags, e.text).matches.map((m) => m.text), e.label).toEqual(expected[e.label]);
  });
  it('치환 예시 결과', () => {
    const by = (l: string) => REGEX_EXAMPLES.find((e) => e.label === l)!;
    const rep = (l: string) => run(by(l).pattern, by(l).flags, by(l).text, by(l).replace!).replaced;
    expect(rep('날짜 (이름 붙은 그룹)')).toBe('배포일 2026년 12월 10일, 점검일 2027년 01월 05일');
    expect(rep('겹친 단어')).toBe('This is a test. The index was rebuilt.');
    expect(rep('HTML 태그 지우기')).toBe('안녕하세요 Toolbox입니다.');
    expect(rep('줄 끝 공백')).toBe('SELECT *\nFROM orders\nWHERE id = 1');
    expect(run(by('슬로 쿼리 로그 시간').pattern, 'gm', by('슬로 쿼리 로그 시간').text).matches[0].groups).toEqual(['3.204511', '0.000120', '1', '1048576']);
  });
});
