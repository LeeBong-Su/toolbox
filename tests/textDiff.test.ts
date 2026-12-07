import { describe, expect, it } from 'vitest';
import { diffInline, diffLinesSideBySide, lineStats, splitLines } from '@/lib/textDiff';

describe('줄 단위 비교', () => {
  it('바뀐 줄은 짝지어 changed, 남는 건 추가/삭제', () => {
    const rows = diffLinesSideBySide('a\nb\nc\n', 'a\nB\nc\nd\n');
    expect(rows.map((r) => r.type)).toEqual(['same', 'changed', 'same', 'added']);
    expect(rows[1]).toEqual({ type: 'changed', left: { no: 2, text: 'b' }, right: { no: 2, text: 'B' } });
    expect(rows[3].right).toEqual({ no: 4, text: 'd' });
    expect(lineStats(rows)).toEqual({ added: 1, removed: 0, changed: 1, same: 2 });
  });
  it('삭제만 있는 경우 줄 번호', () => {
    const rows = diffLinesSideBySide('1\n2\n3', '1\n3');
    expect(rows.map((r) => [r.type, r.left?.no, r.right?.no])).toEqual([['same', 1, 1], ['removed', 2, undefined], ['same', 3, 2]]);
  });
  it('공백·대소문자 무시', () => {
    expect(diffLinesSideBySide('a  b\nX', 'a b\nx').every((r) => r.type !== 'same')).toBe(true);
    const rows = diffLinesSideBySide('a  b\nX', ' a b\nx', { ignoreWhitespace: true, ignoreCase: true });
    expect(rows.map((r) => r.type)).toEqual(['same', 'same']);
    expect(rows[0].right!.text).toBe(' a b'); // 같다고 봐도 오른쪽은 원문 그대로
  });
  it('CRLF와 끝 줄바꿈 차이는 무시', () => {
    expect(splitLines('a\r\nb\r\n')).toEqual(['a', 'b']);
    expect(diffLinesSideBySide('a\r\nb\r\n', 'a\nb').every((r) => r.type === 'same')).toBe(true);
  });
});

describe('단어·글자 비교', () => {
  it('단어 단위', () => {
    const p = diffInline('오늘 날씨 맑음', '오늘 날씨 흐림', 'word');
    expect(p.filter((x) => x.type !== 'same').map((x) => [x.type, x.value])).toEqual([['removed', '맑음'], ['added', '흐림']]);
  });
  it('글자 단위 + 대소문자 무시', () => {
    expect(diffInline('Hello', 'hello', 'char', { ignoreCase: true }).every((x) => x.type === 'same')).toBe(true);
    expect(diffInline('abc', 'abd', 'char').map((x) => x.type)).toEqual(['same', 'removed', 'added']);
  });
});
