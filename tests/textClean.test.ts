// 텍스트 정리 (src/lib/textClean.ts)
import { describe, expect, it } from 'vitest';
import { cleanPresets, cleanText, unescapeSeparator } from '@/lib/textClean';

describe('줄바꿈 합치기', () => {
  it('빈 줄은 문단 구분, 목록 기호로 시작하는 줄은 새 줄', () => {
    const src = '첫째 줄 내용이\n이어집니다.\n\n둘째 문단은\n여기서 끝나요\n- 항목 하나\n- 항목 둘\n1. 번호 하나\n가. 가 항목\n① 원 숫자\n(1) 괄호 숫자';
    const r = cleanText(src, { joinLines: true });
    expect(r.text).toBe('첫째 줄 내용이 이어집니다.\n\n둘째 문단은 여기서 끝나요\n- 항목 하나\n- 항목 둘\n1. 번호 하나\n가. 가 항목\n① 원 숫자\n(1) 괄호 숫자');
    expect(r.stats.joined).toBe(2);
  });

  it('한글 사이는 붙이기: 한글끼리만 붙이고 영문·숫자 사이는 띄운다', () => {
    expect(cleanText('가나다\n라마 abc\ndef\n123', { joinLines: true, joinGlue: 'hangul' }).text).toBe('가나다라마 abc def 123');
    expect(cleanText('가나다\n라마', { joinLines: true }).text).toBe('가나다 라마');
  });

  it('영어 단어 중간의 하이픈 줄 나눔은 붙인다 (대문자로 시작하면 그대로)', () => {
    expect(cleanText('an exam-\nple of well-\nKnown', { joinLines: true }).text).toBe('an example of well- Known');
  });

  it('줄 끝·줄 앞 공백은 하나로 이어진다', () => {
    expect(cleanText('abc   \n   def', { joinLines: true }).text).toBe('abc def');
  });

  it('문장이 끝난 줄은 남기기 (닫는 따옴표·괄호 포함)', () => {
    const src = '첫 문단입니다.\n둘째 문단이\n이어져요?\n"인용문."\n셋째)\n넷째:\n다섯';
    expect(cleanText(src, { joinLines: true, keepSentenceEnd: true }).text).toBe('첫 문단입니다.\n둘째 문단이 이어져요?\n"인용문."\n셋째) 넷째:\n다섯');
    expect(cleanText(src, { joinLines: true }).text).toBe('첫 문단입니다. 둘째 문단이 이어져요? "인용문." 셋째) 넷째: 다섯');
  });
});

describe('공백·빈 줄', () => {
  it('특수 공백: NBSP·전각 공백 → 공백, 폭 없는 공백·BOM 지우기, ZWJ 이모지는 그대로', () => {
    expect(cleanText('\ufeffa\u00a0b\u3000c\u200bd\u2009e', { specialSpaces: true }).text).toBe('a b cd e');
    expect(cleanText('👨\u200d👩', { specialSpaces: true }).text).toBe('👨\u200d👩');
  });

  it('줄 앞뒤 공백·연속 공백, 탭은 줄 안에서는 그대로', () => {
    expect(cleanText('  a  b\tc  \n\t d', { trimLines: true, collapseSpaces: true }).text).toBe('a b\tc\nd');
    expect(cleanText('a    b', { collapseSpaces: true }).text).toBe('a b');
  });

  it('빈 줄: 하나로(앞뒤 빈 줄 없앰) / 모두 지우기, 공백만 있는 줄도 빈 줄', () => {
    const src = '\n\na\n\n \n\nb\n\n';
    expect(cleanText(src, { blank: 'collapse' }).text).toBe('a\n\nb');
    expect(cleanText(src, { blank: 'remove' }).text).toBe('a\nb');
    expect(cleanText(src).text).toBe(src);
  });

  it('Windows 줄바꿈(\\r\\n)과 옛 Mac(\\r)도 한 줄바꿈으로', () => {
    const r = cleanText('a\r\nb\rc');
    expect(r.text).toBe('a\nb\nc');
    expect(r.stats).toMatchObject({ linesIn: 3, linesOut: 3, charsIn: 5, charsOut: 5 });
  });
});

describe('중복·정렬·대소문자', () => {
  it('중복 줄: 처음 것만 남기고, 빈 줄은 건드리지 않는다. 앞뒤 공백은 무시하고 비교', () => {
    const r = cleanText('a\nb\n\n a\nA\n\nb', { dedupe: true });
    expect(r.text).toBe('a\nb\n\nA\n');
    expect(r.stats.duplicates).toBe(2);
    expect(cleanText('a\nA\nb', { dedupe: true, dedupeIgnoreCase: true }).text).toBe('a\nb');
  });

  it('정렬: 기호 → 숫자(크기순) → 한글 → 영문(대소문자 섞어서), 빈 줄은 맨 뒤', () => {
    const src = ['항목10', '항목2', 'b', 'A', '가', '', 'apple', 'Banana', '10', '9', '#y'].join('\n');
    expect(cleanText(src, { sort: 'asc' }).text.split('\n')).toEqual(['#y', '9', '10', '가', '항목2', '항목10', 'A', 'apple', 'b', 'Banana', '']);
    expect(cleanText(src, { sort: 'desc' }).text.split('\n')).toEqual(['Banana', 'b', 'apple', 'A', '항목10', '항목2', '가', '10', '9', '#y', '']);
    expect(cleanText('1\n\n2\n3', { sort: 'reverse' }).text).toBe('3\n2\n\n1');
  });

  it('대문자·소문자', () => {
    expect(cleanText('Abc 가', { caseMode: 'upper' }).text).toBe('ABC 가');
    expect(cleanText('Abc 가', { caseMode: 'lower' }).text).toBe('abc 가');
  });
});

describe('찾아 바꾸기', () => {
  it('글자 그대로: $& 같은 글자도 그대로 넣고, 정규식 특수 문자도 그대로 찾는다', () => {
    const r = cleanText('a.b a.b axb', { find: 'a.b', replace: '$&!' });
    expect(r.text).toBe('$&! $&! axb');
    expect(r.stats.replaced).toBe(2);
    expect(cleanText('Cat cat', { find: 'CAT', replace: 'dog', ignoreCase: true }).text).toBe('dog dog');
  });

  it('정규식: $1 참조, 줄마다 ^, 전후방 탐색', () => {
    expect(cleanText('2026-12-10', { find: '(\\d+)-(\\d+)-(\\d+)', replace: '$1년 $2월 $3일', regex: true }).text).toBe('2026년 12월 10일');
    const r = cleanText('a\nb', { find: '^', replace: '> ', regex: true });
    expect(r.text).toBe('> a\n> b');
    expect(r.stats.replaced).toBe(2);
    expect(cleanText('price100 cost200', { find: '(?<=price)\\d+', replace: 'N', regex: true }).text).toBe('priceN cost200');
  });

  it('잘못된 정규식은 오류를 알리고 바꾸기만 건너뛴다', () => {
    const r = cleanText(' a ', { find: '(', regex: true, trimLines: true });
    expect(r.error).toMatch(/^정규식이 올바르지 않아요/);
    expect(r.text).toBe('a');
  });
});

describe('줄 꾸미기·한 줄로 잇기', () => {
  it('SQL IN 목록: 따옴표로 감싸고 안의 작은따옴표는 두 번, 중복·빈 줄 빼고 쉼표로', () => {
    const r = cleanText("abc\nO'Neil\n\n abc \n", cleanPresets.sqlIn);
    expect(r.text).toBe("'abc', 'O''Neil'");
  });

  it('빈 줄에는 붙이지 않는다, 구분자의 \\t·\\n', () => {
    expect(cleanText('a\n\nb', { prefix: '<', suffix: '>' }).text).toBe('<a>\n\n<b>');
    expect(cleanText('a\nb', { joinAll: true, separator: '\\t' }).text).toBe('a\tb');
    expect(unescapeSeparator('\\n|\\\\')).toBe('\n|\\');
  });
});

describe('미리 정한 조합', () => {
  it('PDF에서 복사한 글', () => {
    const src = '\u00a0이 문서는 PDF에서  복사한\n글입니다. 줄이 중간에\n끊겨 있어요.\n\n\n\n두 번째 문단\n입니다.\n';
    const r = cleanText(src, cleanPresets.pdf);
    expect(r.text).toBe('이 문서는 PDF에서 복사한 글입니다. 줄이 중간에 끊겨 있어요.\n\n두 번째 문단 입니다.');
    expect(r.stats).toMatchObject({ linesIn: 9, linesOut: 3, joined: 3 });
  });

  it('목록 정리', () => {
    expect(cleanText(' 홍길동\n\n김철수 \n홍길동\n이영희', cleanPresets.list).text).toBe('김철수\n이영희\n홍길동');
  });

  it('아무것도 켜지 않으면 줄바꿈 통일 말고는 그대로', () => {
    const src = '  a  \n\n\tb ';
    expect(cleanText(src).text).toBe(src);
    expect(cleanText('').stats).toMatchObject({ linesIn: 0, linesOut: 0, charsIn: 0 });
  });
});
