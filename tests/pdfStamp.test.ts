import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { pageLabel, pageNumberOf, place, stampPdf, stampPreview, viewToPdf } from '@/lib/pdfStamp';
import { woffToSfnt } from '@/lib/woff';

// 화면과 같은 경로: WOFF를 받아 TTF로 풀어서 넘긴다
const font = woffToSfnt(new Uint8Array(readFileSync('public/fonts/ToolboxKR-SemiBold.woff')));
const loadFont = async () => font;

describe('화면 좌표 → PDF 좌표', () => {
  const box = { x: 0, y: 0, width: 600, height: 800 };
  it('회전별로 화면 왼쪽 아래가 PDF의 어느 모서리인지', () => {
    expect(viewToPdf(box, 0, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(viewToPdf(box, 90, 0, 0)).toEqual({ x: 600, y: 0 });
    expect(viewToPdf(box, 180, 0, 0)).toEqual({ x: 600, y: 800 });
    expect(viewToPdf(box, 270, 0, 0)).toEqual({ x: 0, y: 800 });
  });
  it('CropBox 시작점이 0이 아니어도 반영', () => {
    expect(viewToPdf({ x: 50, y: 100, width: 500, height: 600 }, 0, 10, 20)).toEqual({ x: 60, y: 120 });
  });
  it('아래 가운데 + 90° 쪽이면 글자도 90° 돌려서', () => {
    // 90° 쪽: 화면 가로 = 800. 너비 40짜리 글자를 아래 가운데(여백 20)에
    expect(place(box, 90, 'bc', 40, 10, 20)).toEqual({ x: 580, y: 380, rotate: 90 });
  });
});

describe('쪽 번호 규칙', () => {
  it('표지 건너뛰기 + 시작 번호', () => {
    expect(pageNumberOf(0, 5, { start: 1, skipFirst: true })).toBeNull();
    expect(pageNumberOf(1, 5, { start: 1, skipFirst: true })).toEqual({ n: 1, total: 4 });
    expect(pageNumberOf(4, 5, { start: 3, skipFirst: false })).toEqual({ n: 7, total: 7 });
    expect(pageLabel('- {n} -', 3, 9)).toBe('- 3 -');
    expect(pageLabel('{n} / {total}', 3, 9)).toBe('3 / 9');
  });
});

/** 세 쪽: 보통 A4, /Rotate 90, CropBox가 안쪽으로 잘린 쪽 */
async function samplePdf() {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  doc.addPage([595, 842]).setRotation(degrees(90));
  doc.addPage([595, 842]).setCropBox(100, 200, 395, 442);
  return doc.save();
}

/** pdf.js로 열어서 쪽마다 글자와 '화면에 보이는' 위치(왼쪽 위 원점)를 뽑는다 */
async function textOnScreen(bytes: Uint8Array) {
  const doc = await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = (tc.items as { str: string; transform: number[] }[]).filter((it) => it.str.trim()).map((it) => {
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      return { str: it.str, x: Math.round(x), y: Math.round(y) };
    });
    pages.push({ w: Math.round(vp.width), h: Math.round(vp.height), items });
  }
  await doc.loadingTask.destroy();
  return pages;
}

describe('실제 PDF에 넣고 pdf.js로 다시 읽기', () => {
  it('쪽 번호는 회전·잘린 쪽에서도 화면 기준 아래 가운데에', async () => {
    const out = await stampPdf(await samplePdf(), {
      pageNumbers: { format: '{n} / {total}', pos: 'bc', size: 10, color: '#000000', margin: 20, start: 1, skipFirst: false },
      loadFont,
    });
    const pages = await textOnScreen(out);
    expect(pages.map((p) => [p.w, p.h])).toEqual([[595, 842], [842, 595], [395, 442]]);
    pages.forEach((p, i) => {
      const item = p.items.find((it) => it.str === `${i + 1} / 3`)!;
      expect(item, `${i + 1}쪽 번호`).toBeTruthy();
      expect(Math.abs(item.x + 10 - p.w / 2), `${i + 1}쪽 가로 가운데`).toBeLessThan(15); // 글자 시작점 + 글자 폭 절반 ≈ 가운데
      expect(p.h - item.y, `${i + 1}쪽 아래 여백`).toBe(20); // 기준선이 아래에서 20pt
    });
  });

  it('한글 워터마크·한글 쪽 번호는 글꼴을 넣어서 텍스트로 추출된다', async () => {
    const out = await stampPdf(await samplePdf(), {
      watermark: { kind: 'text', text: '대외비 CONFIDENTIAL', size: 48, color: '#ff0000', opacity: 0.2, angle: 45, pos: 'mc' },
      pageNumbers: { format: '{n}쪽', pos: 'br', size: 10, color: '#333333', margin: 24, start: 1, skipFirst: true },
      loadFont,
    });
    const pages = await textOnScreen(out);
    for (const p of pages) expect(p.items.map((it) => it.str).join('')).toContain('대외비 CONFIDENTIAL');
    expect(pages[0].items.some((it) => it.str.endsWith('쪽'))).toBe(false); // 표지
    expect(pages[1].items.some((it) => it.str === '1쪽')).toBe(true);
    expect(pages[2].items.some((it) => it.str === '2쪽')).toBe(true);
    // 글꼴은 쓴 글자만 들어간다 (전체 글꼴은 약 1MB)
    expect(out.length).toBeLessThan(60_000);
  });

  it('지정한 쪽에만 워터마크, 미리보기는 원래 쪽 번호로', async () => {
    const bytes = await samplePdf();
    const opt = {
      watermark: { kind: 'text' as const, text: 'DRAFT', size: 40, color: '#0000ff', opacity: 0.3, angle: 0, pos: 'mc' as const },
      watermarkPages: [1],
      pageNumbers: { format: '{n}', pos: 'bc' as const, size: 10, color: '#000000', margin: 20, start: 1, skipFirst: false },
      loadFont,
    };
    const pages = await textOnScreen(await stampPdf(bytes, opt));
    expect(pages.map((p) => p.items.some((it) => it.str === 'DRAFT'))).toEqual([false, true, false]);
    const prev = await stampPreview(bytes, 2, opt);
    expect(prev.count).toBe(3);
    const [only] = await textOnScreen(prev.pdf);
    expect(only.items.map((it) => it.str)).toEqual(['3']);
    expect([only.w, only.h]).toEqual([395, 442]);
  });

  it('암호 걸린 PDF는 안내', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.context.trailerInfo.Encrypt = doc.context.obj({ Filter: PDFName.of('Standard') });
    await expect(stampPdf(await doc.save(), { loadFont })).rejects.toThrow(/암호/);
  });
});
