import { describe, expect, it } from 'vitest';
import { contrastRatio, makeQr, mailPayload, parseQrText, qrToRgba, qrToSvg, readQr, vcardPayload, wifiPayload } from '@/lib/qr';

const style = { scale: 4, margin: 4, dark: '#000000', light: '#ffffff' };
/** 만들고 → 픽셀로 그리고 → 다시 읽기 */
const roundtrip = (text: string, ec: 'L' | 'M' | 'Q' | 'H' = 'M', s = style) => {
  const img = qrToRgba(makeQr(text, ec), s);
  return readQr(img.data, img.width, img.height);
};

describe('만들고 다시 읽기', () => {
  it.each([
    'https://leebong-su.github.io/toolbox/',
    '안녕하세요 QR 테스트',
    'WIFI:T:WPA;S:my\\;wifi;P:p@ss\\:w0rd;;',
  ])('%s', (text) => {
    expect(roundtrip(text)).toEqual({ text, charset: 'utf-8' });
  });
  it('오류 복원 H, 반전 색(어두운 바탕)도 읽힌다', () => {
    expect(roundtrip('hello', 'H')?.text).toBe('hello');
    expect(roundtrip('inverted', 'M', { ...style, dark: '#ffffff', light: '#000000' })?.text).toBe('inverted');
  });
  it('QR이 없으면 null', () => {
    const blank = new Uint8ClampedArray(100 * 100 * 4).fill(255);
    expect(readQr(blank, 100, 100)).toBeNull();
  });
});

describe('생성', () => {
  it('버전은 내용 길이와 오류 복원 수준에 따라 커진다', () => {
    expect(makeQr('hi', 'L').version).toBe(1);
    expect(makeQr('x'.repeat(100), 'H').version).toBeGreaterThan(makeQr('x'.repeat(100), 'L').version);
    expect(makeQr('hi', 'L').size).toBe(21);
  });
  it('너무 길면 바이트 수와 함께 안내', () => {
    expect(() => makeQr('가'.repeat(1500), 'H')).toThrow(/4500바이트/);
    expect(() => makeQr('', 'M')).toThrow();
  });
  it('SVG는 viewBox에 여백 포함, 가로로 이어진 칸은 path 하나로', () => {
    const svg = qrToSvg(makeQr('hi', 'L'), { ...style, scale: 10 });
    expect(svg).toContain('viewBox="0 0 29 29"');
    expect(svg).toContain('width="290"');
    expect(svg).toMatch(/M4 4h7v1h-7z/); // 왼쪽 위 파인더 패턴 첫 줄 7칸
  });
});

describe('내용 형식', () => {
  it('Wi-Fi: 특수문자 이스케이프, 숨김, 비밀번호 없음', () => {
    expect(wifiPayload({ ssid: 'my;wifi', password: 'a:b"c', auth: 'WPA' })).toBe('WIFI:T:WPA;S:my\\;wifi;P:a\\:b\\"c;;');
    expect(wifiPayload({ ssid: 'guest', password: 'x', auth: 'nopass', hidden: true })).toBe('WIFI:T:nopass;S:guest;H:true;;');
    expect(() => wifiPayload({ ssid: '', password: '', auth: 'WPA' })).toThrow();
  });
  it('vCard', () => {
    const v = vcardPayload({ name: '홍길동', org: '회사, 팀', tel: '010-1234-5678', email: 'a@b.c' });
    expect(v.split('\r\n')).toEqual(['BEGIN:VCARD', 'VERSION:3.0', 'FN:홍길동', 'N:홍길동;;;;', 'ORG:회사\\, 팀', 'TEL;TYPE=CELL:01012345678', 'EMAIL:a@b.c', 'END:VCARD']);
  });
  it('mailto', () => {
    expect(mailPayload('a@b.c', '제목', '')).toBe('mailto:a@b.c?subject=%EC%A0%9C%EB%AA%A9');
  });
});

describe('읽은 내용 해석', () => {
  it('URL·Wi-Fi(이스케이프)·vCard·전화', () => {
    expect(parseQrText('https://ex.com/a?b=1')).toEqual({ kind: 'url', url: 'https://ex.com/a?b=1', host: 'ex.com' });
    expect(parseQrText('WIFI:T:WPA;S:my\\;wifi;P:p@ss\\:w0rd;H:true;;')).toEqual({ kind: 'wifi', ssid: 'my;wifi', password: 'p@ss:w0rd', auth: 'WPA', hidden: true });
    expect(parseQrText(vcardPayload({ name: '홍길동', tel: '010-1234-5678' }))).toMatchObject({ kind: 'vcard', name: '홍길동', tel: '01012345678' });
    expect(parseQrText('tel:01012345678')).toEqual({ kind: 'tel', value: '01012345678' });
    expect(parseQrText('그냥 글')).toEqual({ kind: 'text' });
  });
});

describe('대비', () => {
  it('검정/흰색 21, 같은 색 1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
  });
});
