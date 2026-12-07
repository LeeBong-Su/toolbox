// PDF 편집 (pdf-lib). 브라우저에서 동적 import로 불러 쓴다.
import { PDFDocument } from 'pdf-lib';

export class PdfError extends Error {}

async function load(bytes: Uint8Array, label: string): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/encrypt/i.test(msg)) throw new PdfError(`${label}: 암호가 걸린 PDF라 열 수 없어요`);
    throw new PdfError(`${label}: PDF를 읽지 못했어요 (${msg})`);
  }
}

export async function getPageCount(bytes: Uint8Array, label = 'PDF'): Promise<number> {
  return (await load(bytes, label)).getPageCount();
}

/** 여러 PDF를 순서대로 합친다 */
export async function mergePdfs(inputs: { name: string; bytes: Uint8Array }[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const f of inputs) {
    const src = await load(f.bytes, f.name);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return out.save();
}

/** 페이지 그룹마다 PDF 하나씩 만든다 (인덱스는 0부터) */
export async function splitPdf(bytes: Uint8Array, groups: number[][], label = 'PDF'): Promise<Uint8Array[]> {
  const src = await load(bytes, label);
  const results: Uint8Array[] = [];
  for (const g of groups) {
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, g);
    pages.forEach((p) => out.addPage(p));
    results.push(await out.save());
  }
  return results;
}

export type PageSizeMode = 'image' | 'a4';

export interface ImageForPdf {
  bytes: Uint8Array;
  kind: 'jpg' | 'png';
}

/** A4 (pt) */
const A4: [number, number] = [595.28, 841.89];
/** 이미지 픽셀을 96dpi로 보고 pt로 바꾼다 (1px = 0.75pt) */
const PX_TO_PT = 0.75;

/** 이미지(JPG/PNG)들을 한 장씩 PDF 페이지로 */
export async function imagesToPdf(images: ImageForPdf[], opt: { pageSize: PageSizeMode; marginPt: number }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const m = opt.marginPt;
  for (const img of images) {
    const emb = img.kind === 'jpg' ? await doc.embedJpg(img.bytes) : await doc.embedPng(img.bytes);
    const w = emb.width * PX_TO_PT;
    const h = emb.height * PX_TO_PT;
    if (opt.pageSize === 'image') {
      const page = doc.addPage([w + m * 2, h + m * 2]);
      page.drawImage(emb, { x: m, y: m, width: w, height: h });
    } else {
      // 가로로 긴 이미지는 A4 가로로
      const [pw, ph] = w > h ? [A4[1], A4[0]] : A4;
      const scale = Math.min((pw - m * 2) / w, (ph - m * 2) / h);
      const dw = w * scale;
      const dh = h * scale;
      const page = doc.addPage([pw, ph]);
      page.drawImage(emb, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
    }
  }
  return doc.save();
}
