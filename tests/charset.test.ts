// 문자 인코딩 검사·깨진 한글 복구 (src/lib/cp949.ts, src/lib/charset.ts)
import { describe, expect, it } from 'vitest';
import { cp949DecodeTable, decodeCp949, encodeCp949, koreanCharsetOf } from '@/lib/cp949';
import { breakCp949AsLatin1, breakUtf8AsCp949, breakUtf8AsLatin1, cleanInvisible, cp1252Char, inspectText, parseByteNotation, readability, recoverText, toLatin1Bytes } from '@/lib/charset';

const hex = (b: Uint8Array | number[] | null) => (b ? Array.from(b, (x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ') : null);

describe('CP949 표', () => {
  it('한글 음절 11,172자 전부 표현되고, 그중 KS X 1001(EUC-KR) 완성형은 2,350자', () => {
    let euckr = 0;
    let cp949 = 0;
    for (let cp = 0xac00; cp <= 0xd7a3; cp++) {
      const k = koreanCharsetOf(cp);
      if (k === 'euc-kr') euckr++;
      else if (k === 'cp949') cp949++;
    }
    expect([euckr, cp949]).toEqual([2350, 8822]);
  });

  it('알려진 바이트: 안녕 BEC8 B3E7, 확장 한글 갂 8141, 확장 한글 자리는 0x8141~0xC652', () => {
    expect(hex(encodeCp949('안녕'))).toBe('BE C8 B3 E7');
    expect(hex(encodeCp949('갂'))).toBe('81 41');
    expect(koreanCharsetOf('똠'.codePointAt(0)!)).toBe('cp949');
    expect(koreanCharsetOf('가'.codePointAt(0)!)).toBe('euc-kr');
    // 확장 자리는 0x8141 ~ 0xC652에서 끝난다
    const codes = [...cp949DecodeTable().entries()].filter(([, cp]) => cp >= 0xac00 && cp <= 0xd7a3).map(([c]) => c);
    const ext = codes.filter((c) => (c >> 8) < 0xa1 || (c & 0xff) < 0xa1);
    expect(Math.min(...ext).toString(16)).toBe('8141');
    expect(Math.max(...ext).toString(16)).toBe('c652');
  });

  it('표 크기 17,048자리: 브라우저 TextDecoder(euc-kr, WHATWG)와 0x8141~0xFEFE 모든 조합이 같음을 확인한 크기', () => {
    expect(cp949DecodeTable().size).toBe(17_048);
    expect([cp949DecodeTable().get(0xa2e6), cp949DecodeTable().get(0xa2e7)]).toEqual([0x20ac, 0xae]);
  });

  it('왕복: 인코딩한 바이트를 다시 풀면 같은 글자', () => {
    const s = 'Hello 안녕하세요 똠방각하 ①★ 漢字 ㄱㅏ';
    expect(decodeCp949(encodeCp949(s)!)).toBe(s);
    expect(encodeCp949('😀')).toBeNull();
    expect(decodeCp949(new Uint8Array([0xbe]))).toBeNull(); // 짝 없는 첫 바이트
    expect(decodeCp949(new Uint8Array([0x80, 0x41]))).toBeNull();
  });
});

describe('cp1252 (MySQL latin1)', () => {
  it('256바이트 전부 TextDecoder(windows-1252)와 같다', () => {
    const all = new Uint8Array(256).map((_, i) => i);
    expect(Array.from(all, cp1252Char).join('')).toBe(new TextDecoder('windows-1252').decode(all));
  });
  it('되돌리기: cp1252 글자와 C1 제어문자(ISO 8859-1로 읽힌 경우) 둘 다', () => {
    expect(hex(toLatin1Bytes('€\u0081é'))).toBe('80 81 E9');
    expect(hex(toLatin1Bytes('\u0080'))).toBe('80');
    expect(toLatin1Bytes('한')).toBeNull();
  });
});

describe('검사', () => {
  it('글자 수·바이트 수 (MySQL CHAR_LENGTH·LENGTH 기준)', () => {
    const r = inspectText('가a😀');
    expect(r).toMatchObject({ graphemes: 3, codePoints: 3, utf8Bytes: 3 + 1 + 4, utf16Units: 4, cp949Bytes: null });
    expect(r.counts.supplementary).toBe(1);
    expect(r.counts['not-euckr']).toBe(1);
    expect(inspectText('안녕a').cp949Bytes).toBe(5);
    // 이모지 결합: 화면 1글자, 코드 포인트 3개
    expect(inspectText('👨\u200d👩')).toMatchObject({ graphemes: 1, codePoints: 3 });
  });

  it('보이지 않는 문자·제어 문자·C1·대체 문자·CP949 확장', () => {
    const r = inspectText('a\u200bb\u00a0c\u3164\ufeff\u0001\u0085\ufffd똠');
    expect(r.counts).toMatchObject({ invisible: 4, control: 1, c1: 1, replacement: 1, 'cp949-only': 1 });
    expect(r.positions.invisible).toEqual([1, 3, 5, 6]);
    expect(r.chars[1].name).toBe('폭 없는 공백(ZWSP)');
    expect(r.chars[5].name).toBe('한글 채움 문자');
  });

  it('보이지 않는 문자 정리: 공백처럼 보이는 건 공백으로, 폭 없는 건 지우기, ZWJ 이모지·줄바꿈·탭은 그대로', () => {
    expect(cleanInvisible('a\u00a0b\u3000c\u200bd\ufeffe\u2060f')).toBe('a b cdef');
    expect(cleanInvisible('👨\u200d👩\t\n')).toBe('👨\u200d👩\t\n');
    expect(cleanInvisible('\u3164닉네임')).toBe('닉네임');
  });

  it('조합형 자모(NFD)', () => {
    const nfd = '한글'.normalize('NFD');
    const r = inspectText(nfd);
    expect(r.notNfc).toBe(true);
    expect(r.counts['nfd-jamo']).toBe(6);
    expect(r.codePoints).toBe(6);
    expect(r.graphemes).toBe(2);
    expect(inspectText('한글').notNfc).toBe(false);
  });

  it('표에는 최대 개수까지만, 요약은 전체', () => {
    const r = inspectText('가'.repeat(600), 500);
    expect(r.chars.length).toBe(500);
    expect(r.codePoints).toBe(600);
  });
});

describe('바이트 표기', () => {
  it('MySQL 오류 메시지 안의 \\x', () => {
    const n = parseByteNotation("Incorrect string value: '\\xF0\\x9F\\x98\\x80' for column 'name' at row 1")!;
    expect(n).toMatchObject({ kind: '\\x', source: '\\xF0\\x9F\\x98\\x80', truncated: false });
    expect(hex(n.bytes)).toBe('F0 9F 98 80');
    expect(parseByteNotation("'\\xED\\x95\\x9C\\xEA...'")!.truncated).toBe(true);
  });
  it('% · 0x · 띄어 쓴 16진수, 숫자만 있는 글은 아님', () => {
    expect(hex(parseByteNotation('%EC%95%88')!.bytes)).toBe('EC 95 88');
    expect(hex(parseByteNotation('0xEC9588')!.bytes)).toBe('EC 95 88');
    expect(hex(parseByteNotation('ec 95 88')!.bytes)).toBe('EC 95 88');
    expect(parseByteNotation('01012345678')).toBeNull();
    expect(parseByteNotation('안녕')).toBeNull();
    expect(parseByteNotation('\\x41')).toBeNull(); // 1바이트는 글자일 수 있다
  });
});

describe('깨진 글자 복구', () => {
  const best = (s: string) => recoverText(s).candidates[0];

  it('UTF-8을 latin1(cp1252)로 읽음: ì•ˆë…•í•˜ì„¸ìš” → 안녕하세요', () => {
    const broken = breakUtf8AsLatin1('안녕하세요');
    expect(broken).toBe('ì•ˆë…•í•˜ì„¸ìš”');
    expect(best(broken)).toMatchObject({ kind: 'utf8-as-latin1', text: '안녕하세요' });
  });

  it('EUC-KR을 latin1로 읽음: ¾È³çÇÏ¼¼¿ä → 안녕하세요', () => {
    const broken = breakCp949AsLatin1('안녕하세요')!;
    expect(broken).toBe('¾È³çÇÏ¼¼¿ä');
    expect(best(broken)).toMatchObject({ kind: 'cp949-as-latin1', text: '안녕하세요' });
  });

  it('UTF-8을 EUC-KR(CP949)로 읽음: 誘몃━蹂닿린 → 미리보기', () => {
    const broken = breakUtf8AsCp949('미리보기')!;
    expect(broken).toBe('誘몃━蹂닿린');
    expect(best(broken)).toMatchObject({ kind: 'utf8-as-cp949', text: '미리보기' });
  });

  it('두 번 깨짐', () => {
    const twice = breakUtf8AsLatin1(breakUtf8AsLatin1('한글'));
    expect(best(twice)).toMatchObject({ kind: 'utf8-as-latin1-twice', text: '한글' });
  });

  it('ASCII가 섞여 있어도, ISO 8859-1(C1 제어문자)로 읽힌 경우도', () => {
    expect(best('Name: ' + breakUtf8AsLatin1('홍길동'))!.text).toBe('Name: 홍길동');
    const iso = Array.from(new TextEncoder().encode('값'), (b) => String.fromCharCode(b)).join('');
    expect(best(iso)!.text).toBe('값');
  });

  it('바이트 표기: MySQL 오류의 😀, 잘린 바이트는 partial', () => {
    expect(best("Incorrect string value: '\\xF0\\x9F\\x98\\x80' for column")).toMatchObject({ kind: 'bytes-utf8', text: '😀' });
    expect(best('\\xEC\\x95\\x88\\xEB\\x85')).toMatchObject({ kind: 'bytes-utf8', text: '안\ufffd', partial: true });
    const cands = recoverText('%BE%C8%B3%E7').candidates;
    expect(cands.find((c) => c.kind === 'bytes-cp949')?.text).toBe('안녕');
  });

  it('정상 글은 후보가 없고, 대체 문자가 있으면 lossy', () => {
    expect(recoverText('안녕하세요. Hello!').candidates).toEqual([]);
    expect(recoverText('café 1€').candidates).toEqual([]);
    expect(recoverText('�ȳ�').lossy).toBe(true);
  });

  it('readability: 정상 한글은 1, 깨진 글은 0 아래', () => {
    expect(readability('안녕하세요')).toBe(1);
    expect(readability('ì•ˆë…•')).toBeLessThan(0);
    expect(readability('¾È³ç')).toBeLessThan(0);
  });
});
