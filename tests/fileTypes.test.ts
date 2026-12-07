import { describe, expect, it } from 'vitest';
import { isHeicFile, sniffImage } from '@/lib/fileTypes';

/** ftyp 박스: [크기][ftyp][주 브랜드][버전][호환 브랜드…] */
const ftyp = (major: string, ...compat: string[]) => {
  const brands = [major, '\0\0\0\0', ...compat].join('');
  const size = 8 + brands.length;
  const out = new Uint8Array(size + 8);
  new DataView(out.buffer).setUint32(0, size);
  out.set(new TextEncoder().encode('ftyp' + brands), 4);
  return out;
};

describe('실제 형식 판별', () => {
  it('HEIC: 아이폰(heic+mif1), mif1만 있는 HEIF, HEVC 시퀀스', () => {
    expect(sniffImage(ftyp('heic', 'mif1', 'heic', 'miaf'))).toBe('heif');
    expect(sniffImage(ftyp('mif1', 'heic'))).toBe('heif');
    expect(sniffImage(ftyp('hevc', 'msf1'))).toBe('heif');
  });
  it('AVIF는 호환 브랜드에 mif1이 있어도 avif', () => {
    expect(sniffImage(ftyp('avif', 'mif1', 'miaf', 'MA1B'))).toBe('avif');
  });
  it('MP4(isom)는 이미지가 아님', () => {
    expect(sniffImage(ftyp('isom', 'iso2', 'mp41'))).toBe('unknown');
  });
  it('확장자만 heic인 JPEG·PNG', () => {
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]))).toBe('jpeg');
    expect(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe('png');
  });
  it('파일 이름·MIME으로 HEIC 여부', () => {
    expect(isHeicFile({ name: 'IMG_0001.HEIC', type: '' })).toBe(true);
    expect(isHeicFile({ name: 'a.bin', type: 'image/heif' })).toBe(true);
    expect(isHeicFile({ name: 'a.jpg', type: 'image/jpeg' })).toBe(false);
  });
});
