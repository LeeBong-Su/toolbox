import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeTiffPage, readTiff, sniffTiff, squarePixelSize, type TiffFile } from '@/lib/tiff';

const load = (name: string) => readTiff(new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))));

/** RGBA에서 (x, y) 픽셀의 RGB */
function px(tiff: TiffFile, page: number, x: number, y: number): [number, number, number] {
  const rgba = decodeTiffPage(tiff, page);
  const i = (y * tiff.pages[page].width + x) * 4;
  return [rgba[i], rgba[i + 1], rgba[i + 2]];
}

describe('TIFF 구조 읽기', () => {
  it('여러 쪽 LZW: 쪽 수·크기·해상도', () => {
    const t = load('multipage-lzw.tif');
    expect(t.pages).toHaveLength(3);
    expect(t.pages[0]).toMatchObject({ width: 120, height: 80, xDpi: 150, yDpi: 150, dpiAssumed: false, compression: 'LZW' });
  });

  it('팩스 G4: 가로·세로 해상도가 다르다', () => {
    const t = load('fax-g4.tif');
    expect(t.pages).toHaveLength(2);
    expect(t.pages[0]).toMatchObject({ width: 1728, height: 1100, xDpi: 204, yDpi: 98, compression: 'CCITT G4' });
  });

  it('해상도 단위가 cm면 dpi로 바꾼다 (40px/cm = 101.6dpi)', () => {
    expect(load('palette-packbits-cm.tif').pages[0]).toMatchObject({ xDpi: 101.6, compression: 'PackBits' });
  });

  it('해상도가 1dpi처럼 비정상이면 기본값(96)으로 보고 표시해 둔다', () => {
    expect(load('rgb-jpeg.tif').pages[0]).toMatchObject({ xDpi: 96, yDpi: 96, dpiAssumed: true, compression: 'JPEG' });
  });

  it('TIFF가 아니거나 BigTIFF면 알려 준다', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const big = new Uint8Array([0x49, 0x49, 43, 0, 8, 0, 0, 0, 0, 0]);
    expect(sniffTiff(big)).toBe('bigtiff');
    expect(() => readTiff(png)).toThrow('TIFF 파일이 아니에요');
    expect(() => readTiff(big)).toThrow(/BigTIFF/);
  });
});

describe('TIFF 픽셀 디코딩', () => {
  it('LZW RGB: 쪽마다 색이 다르고 왼쪽 위는 흰색', () => {
    const t = load('multipage-lzw.tif');
    expect(px(t, 0, 60, 40)).toEqual([220, 30, 30]);
    expect(px(t, 1, 60, 40)).toEqual([30, 160, 60]);
    expect(px(t, 2, 60, 40)).toEqual([40, 70, 200]);
    expect(px(t, 2, 5, 5)).toEqual([255, 255, 255]);
  });

  it('CCITT G4 흑백: 검은 사각형과 줄무늬', () => {
    const t = load('fax-g4.tif');
    expect(px(t, 0, 150, 150)).toEqual([0, 0, 0]);
    expect(px(t, 0, 10, 10)).toEqual([255, 255, 255]);
    expect(px(t, 1, 500, 5)).toEqual([0, 0, 0]);
    expect(px(t, 1, 500, 50)).toEqual([255, 255, 255]);
  });

  it('Deflate 회색조: 위는 어둡고 아래는 밝다', () => {
    const t = load('gray-deflate.tif');
    const top = px(t, 0, 32, 0);
    const bottom = px(t, 0, 32, 63);
    expect(top[0]).toBeLessThan(20);
    expect(bottom[0]).toBeGreaterThan(235);
    expect(top[0]).toBe(top[1]);
  });

  it('JPEG 압축 RGB (손실 압축이라 오차 허용)', () => {
    const [r, g, b] = px(load('rgb-jpeg.tif'), 0, 48, 32);
    expect(Math.abs(r - 250)).toBeLessThan(8);
    expect(Math.abs(g - 160)).toBeLessThan(8);
    expect(Math.abs(b - 30)).toBeLessThan(8);
  });

  it('팔레트 PackBits: 왼쪽 노랑, 오른쪽 파랑', () => {
    const t = load('palette-packbits-cm.tif');
    expect(px(t, 0, 10, 25)).toEqual([255, 255, 0]);
    expect(px(t, 0, 40, 25)).toEqual([0, 0, 255]);
  });

  it('너무 큰 쪽은 디코딩 전에 막는다', () => {
    const t = load('rgb-jpeg.tif');
    t.pages[0] = { ...t.pages[0], width: 20_000, height: 20_000 };
    expect(() => decodeTiffPage(t, 0)).toThrow(/너무 커요/);
  });
});

describe('정사각 픽셀 보정', () => {
  it('팩스 204×98dpi는 세로를 늘린다', () => {
    expect(squarePixelSize({ width: 1728, height: 1100, xDpi: 204, yDpi: 98 })).toEqual({ width: 1728, height: 2290, dpi: 204 });
  });
  it('해상도가 같으면 그대로', () => {
    expect(squarePixelSize({ width: 100, height: 50, xDpi: 300, yDpi: 300 })).toEqual({ width: 100, height: 50, dpi: 300 });
  });
  it('세로 해상도가 더 높으면 가로를 늘린다', () => {
    expect(squarePixelSize({ width: 100, height: 100, xDpi: 100, yDpi: 200 })).toEqual({ width: 200, height: 100, dpi: 200 });
  });
});
