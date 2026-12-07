import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createImagePdf } from '@/lib/pdf';
import { rgbaToRaw } from '@/lib/raster';
import { readTiff, tiffPageToRaw } from '@/lib/tiff';

const rgba = (pixels: number[][]) => new Uint8Array(pixels.flat());

describe('RGBA → 원시 래스터', () => {
  it('검정/흰색뿐이면 1비트로 묶는다 (1 = 흰색, 행은 바이트 경계)', () => {
    // 10×2: 첫 행은 흰-검 반복, 둘째 행은 전부 흰색
    const row1 = Array.from({ length: 10 }, (_, x) => (x % 2 === 0 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    const row2 = Array.from({ length: 10 }, () => [255, 255, 255, 255]);
    const r = rgbaToRaw(rgba([...row1, ...row2]), 10, 2);
    expect(r).toMatchObject({ colorSpace: 'DeviceGray', bitsPerComponent: 1 });
    expect(Array.from(r.data)).toEqual([0b10101010, 0b10000000, 0xff, 0b11000000]);
  });

  it('회색조면 8비트 회색, 색이 있으면 RGB', () => {
    expect(rgbaToRaw(rgba([[128, 128, 128, 255], [0, 0, 0, 255]]), 2, 1)).toMatchObject({ colorSpace: 'DeviceGray', bitsPerComponent: 8, data: new Uint8Array([128, 0]) });
    expect(rgbaToRaw(rgba([[255, 0, 0, 255]]), 1, 1)).toMatchObject({ colorSpace: 'DeviceRGB', data: new Uint8Array([255, 0, 0]) });
  });

  it('투명한 픽셀은 흰 배경에 합성한다', () => {
    expect(rgbaToRaw(rgba([[0, 0, 0, 0]]), 1, 1)).toMatchObject({ bitsPerComponent: 1, data: new Uint8Array([0x80]) });
  });
});

/** PDF를 pdf.js로 열어 쪽 크기와 이미지 픽셀을 꺼낸다 */
async function inspect(bytes: Uint8Array) {
  const doc = await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const ops = await page.getOperatorList();
    const imgIdx = ops.fnArray.indexOf(pdfjs.OPS.paintImageXObject);
    const name = ops.argsArray[imgIdx][0] as string;
    const img = await new Promise<{ width: number; height: number; data: Uint8ClampedArray; kind: number }>((res) => page.objs.get(name, res));
    pages.push({ w: Math.round(vp.width * 10) / 10, h: Math.round(vp.height * 10) / 10, img });
  }
  return pages;
}

describe('TIFF → PDF (원시 래스터 임베드)', () => {
  it('팩스 204×98dpi: 픽셀은 그대로, 쪽 크기로 비율을 맞춘다', async () => {
    const tiff = readTiff(new Uint8Array(readFileSync(new URL('./fixtures/fax-g4.tif', import.meta.url))));
    const pdf = await createImagePdf({ pageSize: 'image', marginPt: 0 });
    for (const p of tiff.pages) {
      const { raw, widthPt, heightPt } = tiffPageToRaw(tiff, p.index);
      expect(raw.bitsPerComponent).toBe(1);
      pdf.addRaw(raw, { widthPt, heightPt });
    }
    const bytes = await pdf.save();
    // 1728×1100 흑백 2쪽이 1비트 + Flate로 아주 작아진다
    expect(bytes.length).toBeLessThan(20_000);
    const pages = await inspect(bytes);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toMatchObject({ w: 609.9, h: 808.2 }); // 1728/204*72, 1100/98*72
    expect(pages[0].img).toMatchObject({ width: 1728, height: 1100 });
  });

  it('RGB LZW 3쪽: 색이 그대로 들어간다', async () => {
    const tiff = readTiff(new Uint8Array(readFileSync(new URL('./fixtures/multipage-lzw.tif', import.meta.url))));
    const pdf = await createImagePdf({ pageSize: 'image', marginPt: 0 });
    for (const p of tiff.pages) {
      const { raw, widthPt, heightPt } = tiffPageToRaw(tiff, p.index);
      pdf.addRaw(raw, { widthPt, heightPt });
    }
    const pages = await inspect(await pdf.save());
    expect(pages.map((p) => [p.w, p.h])).toEqual([[57.6, 38.4], [57.6, 38.4], [57.6, 38.4]]); // 120/150*72
    // pdf.js는 RGB 이미지를 RGB(kind 2) 또는 RGBA(kind 3)로 준다
    const at = (p: (typeof pages)[number], x: number, y: number) => {
      const ch = p.img.kind === 3 ? 4 : 3;
      const o = (y * p.img.width + x) * ch;
      return [p.img.data[o], p.img.data[o + 1], p.img.data[o + 2]];
    };
    expect(at(pages[0], 60, 40)).toEqual([220, 30, 30]);
    expect(at(pages[1], 60, 40)).toEqual([30, 160, 60]);
    expect(at(pages[2], 5, 5)).toEqual([255, 255, 255]);
  });

  it('A4에 맞추기: 가로로 긴 이미지는 A4 가로', async () => {
    const pdf = await createImagePdf({ pageSize: 'a4', marginPt: 0 });
    pdf.addRaw(rgbaToRaw(new Uint8Array(4 * 4 * 2).fill(255), 4, 2), { widthPt: 400, heightPt: 200 });
    const pages = await inspect(await pdf.save());
    expect(pages[0]).toMatchObject({ w: 841.9, h: 595.3 });
  });
});
