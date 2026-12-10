// 유니코드 이스케이프 변환 (src/lib/unicodeEscape.ts)
import { describe, expect, it } from 'vitest';
import { ESCAPE_FORMATS, escapeText, unescapeText, type EscapeFormat } from '@/lib/unicodeEscape';

const base = { all: false, lowercase: false };
const esc = (s: string, f: EscapeFormat, o = {}) => escapeText(s, f, { ...base, ...o }).text;
const un = (s: string, o = {}) => unescapeText(s, { controls: true, css: false, ...o });

describe('이스케이프', () => {
  const s = "가😀a'\\";
  it('형식별 결과', () => {
    expect(esc(s, 'js')).toBe("\\uAC00\\uD83D\\uDE00a'\\\\");
    expect(esc(s, 'es6')).toBe("\\u{AC00}\\u{1F600}a'\\\\");
    expect(esc(s, 'python')).toBe("\\uAC00\\U0001F600a'\\\\");
    expect(esc(s, 'html-hex')).toBe("&#xAC00;&#x1F600;a'\\");
    expect(esc(s, 'html-dec')).toBe("&#44032;&#128512;a'\\");
    expect(esc(s, 'css')).toBe("\\AC00\\1F600 a'\\\\"); // a도 16진수 숫자라 공백으로 끝을 표시
    expect(esc(s, 'utf8')).toBe("\\xEA\\xB0\\x80\\xF0\\x9F\\x98\\x80a'\\\\");
    expect(esc(s, 'pg')).toBe("U&'\\AC00\\+01F600a''\\\\'");
    expect(esc(s, 'oracle')).toBe("UNISTR('\\AC00\\D83D\\DE00a''\\\\')");
    expect(esc(s, 'mssql')).toBe("NCHAR(44032) + NCHAR(128512) + N'a''\\'");
    expect(esc(s, 'mysql')).toBe("_utf8mb4 X'EAB080F09F988061275C'");
    expect(ESCAPE_FORMATS.map((f) => f.id).sort()).toEqual(['css', 'es6', 'html-dec', 'html-hex', 'js', 'mssql', 'mysql', 'oracle', 'pg', 'python', 'utf8']);
  });

  it('소문자, 모든 글자, 줄바꿈·탭은 ASCII 밖만 바꿀 때 그대로', () => {
    expect(esc('가', 'js', { lowercase: true })).toBe('\\uac00');
    expect(esc('Ab', 'js', { all: true })).toBe('\\u0041\\u0062');
    expect(esc('a\n가\tb', 'js')).toBe('a\n\\uAC00\tb');
    expect(esc('a\nb', 'js', { all: true })).toBe('\\u0061\\u000A\\u0062');
    expect(esc('\u0001', 'js')).toBe('\\u0001');
  });

  it('CSS: 다음 글자가 16진수 숫자·공백이면 공백으로 끝을 표시', () => {
    expect(esc('가1', 'css')).toBe('\\AC00 1');
    expect(esc('가x', 'css')).toBe('\\AC00x');
    expect(esc('가 나', 'css')).toBe('\\AC00  \\B098');
  });

  it('SQL Server: ASCII 묶음은 N\'…\', 보조 평면 글자 수', () => {
    const r = escapeText("it's 한글😀!", 'mssql', base);
    expect(r.text).toBe("N'it''s ' + NCHAR(54620) + NCHAR(44544) + NCHAR(128512) + N'!'");
    expect([r.escaped, r.supplementary]).toEqual([3, 1]);
    expect(esc('', 'mssql')).toBe("N''");
  });

  it('JavaScript 엔진으로 다시 읽으면 같은 글 (js·es6), 백슬래시 포함', () => {
    const t = '한글 é ☕ 😀 𝄞 abc C:\\new';
    expect(JSON.parse(`"${esc(t, 'js')}"`)).toBe(t);
    expect(new Function(`return "${esc(t, 'es6')}"`)()).toBe(t);
  });
});

describe('풀기', () => {
  it('섞인 이스케이프를 한 번에', () => {
    const r = un('A\\uD55C\\uAE00 &#x1F600; &#44032; &amp;&lt; \\u{1F44D} \\U0001F600 \\xEA\\xB0\\x80 x\\ty');
    expect(r.text).toBe('A한글 😀 가 &< 👍 😀 가 x\ty');
    expect(r.counts).toEqual({ u4: 2, 'html-hex': 1, 'html-dec': 1, 'html-named': 2, 'u-brace': 1, U8: 1, 'x-bytes': 3, control: 1 });
    expect(r.lone).toBe(0);
  });

  it('짝 없는 서로게이트·범위 밖은 �', () => {
    expect(un('\\uD83D!')).toMatchObject({ text: '\ufffd!', lone: 1 });
    expect(un('&#x110000;').text).toBe('\ufffd');
  });

  it('\\xHH: UTF-8로 안 풀리면 바이트 값 그대로 (Latin-1)', () => {
    expect(un('\\xE9t\\xE9').text).toBe('été');
    expect(un('\\x41\\x42').text).toBe('AB');
  });

  it('윈도 경로: 제어 이스케이프를 끄면 그대로, CSS는 켤 때만', () => {
    expect(un('C:\\dev\\Abc\\new', { controls: false }).text).toBe('C:\\dev\\Abc\\new');
    expect(un('C:\\dev\\Abc', { controls: true }).text).toBe('C:\\dev\\Abc');
    expect(un('\\AC00 1\\1F600', { css: true, controls: false })).toMatchObject({ text: '가1😀', counts: { css: 2 } });
  });

  it('SQL 식 하나면 그 형식으로 푼다', () => {
    expect(un("U&'d\\0061t\\+000061'")).toMatchObject({ text: 'data', counts: { pg: 1 } }); // PostgreSQL 문서 예
    expect(un("U&'\\0441\\043B\\043E\\043D'").text).toBe('слон');
    expect(un("UNISTR('abc\\00e5\\00f1\\00f6')")).toMatchObject({ text: 'abcåñö', counts: { oracle: 1 } }); // Oracle 문서 예
    expect(un("_utf8mb4 X'4D7953514C'")).toMatchObject({ text: 'MySQL', counts: { mysql: 1 } });
    expect(un("N'it''s ' + NCHAR(54620) + NCHAR(0xAE00)")).toMatchObject({ text: "it's 한글", counts: { mssql: 1 } });
    expect(un("N'abc' + x").counts.mssql).toBeUndefined();
  });

  it('모든 형식이 되돌아온다 (CSS는 CSS 풀기를 켜고)', () => {
    const texts = ['한글 abc', "it's \\ 😀 é\n둘째 줄", '𝄞♪ 가나다', 'C:\\new\\dev 경로'];
    for (const f of ESCAPE_FORMATS.map((x) => x.id)) {
      for (const t of texts) {
        for (const all of [false, true]) {
          if (f === 'css' && t.includes('\n') && all) continue;
          const e = escapeText(t, f, { all, lowercase: all });
          // 백슬래시가 이스케이프 문자인 형식만 \\·\n 풀기를 켠다 (HTML 안의 C:\new는 글자 그대로라서)
          const back = unescapeText(e.text, { controls: ['js', 'es6', 'python', 'css', 'utf8'].includes(f), css: f === 'css' });
          expect(back.text, `${f} all=${all} ${JSON.stringify(t)}`).toBe(t);
        }
      }
    }
  });
});
