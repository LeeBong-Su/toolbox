import { describe, expect, it } from 'vitest';
import { textStats } from '@/lib/text';
import { decodeBase64, encodeBase64 } from '@/lib/base64';
import { locateJsonError, parseJson, stringifyJson } from '@/lib/json';
import { parsePageRanges } from '@/lib/pageRange';
import { m2ToPyeong, pyeongToM2 } from '@/lib/area';
import { fitSize } from '@/lib/image';

describe('글자 수', () => {
  it('공백 포함/제외, 바이트', () => {
    const s = textStats('안녕 hello\r\n세상');
    expect(s.chars).toBe(11); // \r\n → \n 한 글자
    expect(s.charsNoSpace).toBe(9);
    expect(s.words).toBe(3);
    expect(s.lines).toBe(2);
    expect(s.utf8Bytes).toBe(3 * 4 + 5 + 1 + 1); // 한글 4자 + hello + 공백 + 줄바꿈
    expect(s.eucKrBytes).toBe(2 * 4 + 5 + 1 + 1);
  });
  it('이모지·결합 문자는 한 글자', () => {
    expect(textStats('👍🏽').chars).toBe(1);
  });
});

describe('Base64', () => {
  it('한글 왕복', () => {
    expect(encodeBase64('안녕하세요')).toBe('7JWI64WV7ZWY7IS47JqU');
    expect(decodeBase64('7JWI64WV7ZWY7IS47JqU')).toBe('안녕하세요');
  });
  it('URL-safe와 패딩 생략도 디코딩', () => {
    const u = encodeBase64('??>>', true);
    expect(u).not.toMatch(/[+/=]/);
    expect(decodeBase64(u)).toBe('??>>');
  });
  it('잘못된 입력은 에러', () => {
    expect(() => decodeBase64('###')).toThrow();
  });
});

describe('JSON', () => {
  it('정리·압축·키 정렬', () => {
    const r = parseJson('{"b":1,"a":[1,2]}');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(stringifyJson(r.value, 'minify', true)).toBe('{"a":[1,2],"b":1}');
      expect(stringifyJson(r.value, 2)).toBe('{\n  "b": 1,\n  "a": [\n    1,\n    2\n  ]\n}');
    }
  });
  it('오류 위치', () => {
    const r = parseJson('{\n  "a": 1,\n}');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.line).toBe(3);
  });
  it('직접 오류 위치 찾기 (메시지에 위치가 없는 브라우저 대비)', () => {
    expect(locateJsonError('{"a": [1, 2]}')).toBeNull();
    expect(locateJsonError('[1, 2,]')).toBe(6);
    expect(locateJsonError('{"a": 01}')).toBe(7);
    expect(locateJsonError('{"a": "x\ny"}')).toBe(8);
    expect(locateJsonError("{'a': 1}")).toBe(1);
    expect(locateJsonError('{"a": 1} x')).toBe(9);
    expect(locateJsonError('{"a": tru}')).toBe(6);
    expect(locateJsonError('"\\u12G4"')).toBe(1);
  });
});

describe('페이지 범위', () => {
  it('단일·범위·열린 범위·역순', () => {
    expect(parsePageRanges('1-3, 5, 8-', 9)).toEqual([[0, 1, 2], [4], [7, 8]]);
    expect(parsePageRanges('-2', 9)).toEqual([[0, 1]]);
    expect(parsePageRanges('3-1', 9)).toEqual([[2, 1, 0]]);
  });
  it('범위 밖이면 에러', () => {
    expect(() => parsePageRanges('10', 9)).toThrow(/1~9/);
    expect(() => parsePageRanges('a-b', 9)).toThrow();
  });
});

describe('면적·이미지 크기', () => {
  it('평 ↔ ㎡', () => {
    expect(pyeongToM2(1)).toBeCloseTo(3.305785, 5);
    expect(m2ToPyeong(84)).toBeCloseTo(25.41, 2);
  });
  it('비율 유지 축소, 확대는 안 함', () => {
    expect(fitSize(4000, 3000, 1920)).toEqual({ width: 1920, height: 1440 });
    expect(fitSize(800, 600, 1920)).toEqual({ width: 800, height: 600 });
    expect(fitSize(4000, 3000, 1920, 1000)).toEqual({ width: 1333, height: 1000 });
  });
});
