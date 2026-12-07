import { describe, expect, it } from 'vitest';
import { decodeUrl, encodeUrl, parseUrlParts } from '@/lib/url';

describe('URL 인코딩', () => {
  const s = '안녕 a&b=c/d?';
  it('값(component)은 구분 문자까지 인코딩', () => {
    expect(encodeUrl(s, 'component')).toBe('%EC%95%88%EB%85%95%20a%26b%3Dc%2Fd%3F');
  });
  it('전체 URL(uri)은 구분 문자를 남긴다', () => {
    expect(encodeUrl('https://ex.com/검색?q=한글&x=1', 'uri')).toBe('https://ex.com/%EA%B2%80%EC%83%89?q=%ED%95%9C%EA%B8%80&x=1');
  });
  it('폼은 공백을 +로', () => {
    expect(encodeUrl('a b', 'form')).toBe('a+b');
  });
  it('짝 없는 서로게이트는 에러', () => {
    expect(() => encodeUrl('\uD800', 'component')).toThrow(/서로게이트/);
  });
});

describe('URL 디코딩', () => {
  it('UTF-8', () => {
    expect(decodeUrl('%EC%95%88%EB%85%95%20a')).toEqual({ text: '안녕 a', charset: 'utf-8' });
  });
  it('+를 공백으로 (옵션)', () => {
    expect(decodeUrl('a+b').text).toBe('a+b');
    expect(decodeUrl('a+b', { plusAsSpace: true }).text).toBe('a b');
  });
  it('자동: UTF-8이 아니면 EUC-KR로', () => {
    expect(decodeUrl('%BE%C8%B3%E7')).toEqual({ text: '안녕', charset: 'euc-kr' });
    expect(() => decodeUrl('%BE%C8%B3%E7', { charset: 'utf-8' })).toThrow(/EUC-KR/);
  });
  it('인코딩 안 된 글자가 섞여도 된다', () => {
    expect(decodeUrl('검색=%ED%95%9C%EA%B8%80').text).toBe('검색=한글');
  });
  it('잘못된 % 표기는 위치를 알려 준다', () => {
    expect(() => decodeUrl('abc%E')).toThrow(/4번째/);
    expect(() => decodeUrl('%zz')).toThrow(/1번째/);
  });
});

describe('URL 분석', () => {
  it('구성 요소와 쿼리 파라미터', () => {
    const p = parseUrlParts('https://ex.com:8443/%EA%B2%80%EC%83%89?q=%ED%95%9C%EA%B8%80&page=2&q=b#top');
    expect(p).toEqual({ protocol: 'https', host: 'ex.com', port: '8443', path: '/검색', params: [['q', '한글'], ['page', '2'], ['q', 'b']], hash: 'top' });
  });
  it('EUC-KR 쿼리 값도 풀고, +는 공백으로', () => {
    expect(parseUrlParts('http://old.co.kr/search.asp?kw=%BE%C8%B3%E7&q=a+b')!.params).toEqual([['kw', '안녕'], ['q', 'a b']]);
  });
  it('URL이 아니면 null', () => {
    expect(parseUrlParts('%EC%95%88')).toBeNull();
    expect(parseUrlParts('ex.com/a')).toBeNull();
  });
});
