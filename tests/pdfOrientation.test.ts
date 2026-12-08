// 이미지 → PDF: 휴대폰 사진(EXIF 방향값)이 옆으로 눕지 않는지
// 픽스처: 40×30 JPG(왼쪽 10px 파란 띠), EXIF 방향값 1·3·6·8 (Pillow로 생성)
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFArray, PDFDocument, decodePDFRawStream, type PDFRawStream } from 'pdf-lib';
import { imagesToPdf } from '@/lib/pdf';
import { jpegOrientation } from '@/lib/image';

const fixture = (o: number) => new Uint8Array(readFileSync(`tests/fixtures/orient-${o}.jpg`));

/** 첫 쪽 내용 스트림에서 cm 행렬들을 읽어, 이미지 공간의 점(u, v)이 페이지 어디로 가는지 계산 */
async function mapper(pdf: Uint8Array) {
  const doc = await PDFDocument.load(pdf);
  const page = doc.getPage(0);
  const c = page.node.Contents()!;
  const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
  const ops = streams.map((s) => new TextDecoder().decode(decodePDFRawStream(s as PDFRawStream).decode())).join('\n');
  const ms = [...ops.matchAll(/((?:-?[\d.]+\s+){6})cm/g)].map((m) => m[1].trim().split(/\s+/).map(Number));
  const map = (u: number, v: number) => {
    let [x, y] = [u, v];
    // 나중에 붙인 cm부터 적용 (CTM = Mn × … × M1, 행벡터 기준)
    for (const [a, b, cc, d, e, f] of [...ms].reverse()) [x, y] = [a * x + cc * y + e, b * x + d * y + f];
    return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
  };
  return { width: page.getWidth(), height: page.getHeight(), map };
}

describe('이미지 → PDF EXIF 방향', () => {
  it('JPG 방향값을 읽는다', () => {
    for (const o of [1, 3, 6, 8]) expect(jpegOrientation(fixture(o))).toBe(o);
    expect(jpegOrientation(new Uint8Array([1, 2, 3]))).toBe(1);
  });

  // 저장된 그림의 왼쪽 위(u=0, v=1)가 세운 뒤 어디에 와야 하는지 (EXIF 정의)
  const cases = [
    { o: 1, w: 30, h: 22.5, topLeftGoesTo: 'tl' },
    { o: 3, w: 30, h: 22.5, topLeftGoesTo: 'br' }, // 180°
    { o: 6, w: 22.5, h: 30, topLeftGoesTo: 'tr' }, // 0번째 줄이 오른쪽 → 시계 90°
    { o: 8, w: 22.5, h: 30, topLeftGoesTo: 'bl' }, // 0번째 줄이 왼쪽 → 반시계 90°
  ] as const;

  for (const c of cases) {
    it(`방향값 ${c.o}: 세운 모양 크기로 쪽을 만들고 돌려 그린다 (JPG는 그대로)`, async () => {
      const bytes = fixture(c.o);
      const pdf = await imagesToPdf([{ bytes, kind: 'jpg', orientation: c.o }], { pageSize: 'image', marginPt: 0 });
      const { width, height, map } = await mapper(pdf);
      // 40×30px, 96dpi → 30×22.5pt
      expect([width, height]).toEqual([c.w, c.h]);
      const corner = { tl: [0, height], tr: [width, height], bl: [0, 0], br: [width, 0] }[c.topLeftGoesTo];
      expect(map(0, 1)).toEqual(corner);
      // 이미지가 쪽을 정확히 덮는다 (네 모서리가 쪽 모서리로)
      const xs = [map(0, 0), map(1, 0), map(0, 1), map(1, 1)].map((p) => p[0]).sort((a, b) => a - b);
      expect([xs[0], xs[3]]).toEqual([0, width]);
      // 원본 JPG 바이트가 그대로 들어 있다 (다시 압축하지 않음)
      expect(Buffer.from(pdf).includes(Buffer.from(bytes.subarray(-200)))).toBe(true);
    });
  }

  it('A4 맞추기: 세로로 세운 사진은 A4 세로 쪽에 들어간다', async () => {
    const pdf = await imagesToPdf([{ bytes: fixture(6), kind: 'jpg', orientation: 6 }], { pageSize: 'a4', marginPt: 18 });
    const { width, height } = await mapper(pdf);
    expect(width).toBeLessThan(height);
  });
});
