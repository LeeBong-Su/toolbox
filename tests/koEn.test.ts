import { describe, expect, it } from 'vitest';
import { convertKoEn, detectDirection, enToKo, koToEn } from '@/lib/koEn';

describe('영 → 한', () => {
  it.each([
    ['dkssudgktpdy', '안녕하세요'],
    ['rkskekfkakqktkdkwk', '가나다라마바사아자'],
    ['rhk', '과'],
    ['dhksfy', '완료'],
    ['dlfrdj', '읽어'],
    ['dlfrj', '일거'], // 겹받침 뒤쪽 자음만 다음 글자로
    ['qkfqwk', '밟자'],
    ['Rkcl', '까치'],
    ['dmlwk', '의자'],
    ['gksrmf', '한글'],
  ])('%s → %s', (en, ko) => expect(enToKo(en)).toBe(ko));

  it('모음만·자음만 친 경우는 낱자로', () => {
    expect(enToKo('hello')).toBe('ㅗ디ㅣㅐ');
    expect(enToKo('rt')).toBe('ㄱㅅ');
  });
  it('공백·숫자·기호는 그대로', () => {
    expect(enToKo('dkssud 123!')).toBe('안녕 123!');
  });
  it('Caps Lock 옵션: 대문자를 소문자로 보고 변환', () => {
    expect(enToKo('DKSSUDGKTPDY')).not.toBe('안녕하세요'); // T → ㅆ, P → ㅖ
    expect(enToKo('DKSSUDGKTPDY', { capsLock: true })).toBe('안녕하세요');
  });
});

describe('한 → 영', () => {
  it.each([
    ['안녕하세요', 'dkssudgktpdy'],
    ['ㅗ디ㅣㅐ', 'hello'],
    ['과', 'rhk'],
    ['읽어', 'dlfrdj'],
    ['ㄳ', 'rt'],
    ['깍두기', 'Rkrenrl'],
    ['떡볶이', 'EjrqhRdl'],
  ])('%s → %s', (ko, en) => expect(koToEn(ko)).toBe(en));

  it('왕복하면 원래대로', () => {
    for (const s of ['우리는 민족중흥의 역사적 사명을 띠고', '닭볶음탕 괜찮아']) expect(enToKo(koToEn(s))).toBe(s);
  });
});

describe('방향 자동 판별', () => {
  it('한글이 있으면 한→영', () => {
    expect(detectDirection('ㅗ디ㅣㅐ')).toBe('ko-en');
    expect(detectDirection('dkssud')).toBe('en-ko');
    expect(convertKoEn('ㅗ디ㅣㅐ ㅈㅐㄱㅣㅇ', 'auto')).toEqual({ text: 'hello world', dir: 'ko-en' });
    expect(convertKoEn('dkssud', 'auto')).toEqual({ text: '안녕', dir: 'en-ko' });
  });
});
