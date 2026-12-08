// PDF 편집 (pdf-lib). 브라우저에서 동적 import로 불러 쓴다.
import { zlibSync } from 'fflate';
import { PDFDocument, concatTransformationMatrix, degrees, drawObject, popGraphicsState, pushGraphicsState, type PDFPage } from 'pdf-lib';
import type { RawImage } from './raster';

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
  /** 이미지 해상도. 'image' 크기 모드에서 실제 크기를 정한다 (없으면 96dpi) */
  dpi?: number;
  /**
   * JPG의 EXIF 방향값 중 회전만 있는 것(3: 180°, 6: 시계 90°, 8: 반시계 90°).
   * 휴대폰 사진은 픽셀을 눕혀 저장하고 이 값으로 세워 보이게 하는데, PDF 뷰어는 EXIF를 읽지 않아서
   * 그대로 넣으면 옆으로 눕는다. JPG를 다시 압축하지 않고 PDF 안에서 돌려 그린다.
   * (뒤집기가 섞인 2·4·5·7은 부르는 쪽에서 픽셀을 바로잡아 1로 넘긴다)
   */
  orientation?: 1 | 3 | 6 | 8;
}

export interface ImagePdfOptions {
  pageSize: PageSizeMode;
  marginPt: number;
}

/** A4 (pt) */
const A4: [number, number] = [595.28, 841.89];
/** 해상도 정보가 없는 이미지는 96dpi로 본다 (1px = 0.75pt) */
const DEFAULT_IMAGE_DPI = 96;

/**
 * 이미지를 한 장씩 받아 PDF를 만드는 빌더.
 * 여러 쪽 TIFF처럼 페이지가 많을 때 전부 메모리에 모았다가 넣지 않고 바로바로 넣으려고 쓴다.
 */
export async function createImagePdf(opt: ImagePdfOptions) {
  const doc = await PDFDocument.create();
  const m = opt.marginPt;

  /** 실제 크기(w×h pt)의 이미지를 놓을 페이지를 만들고 그릴 위치를 돌려준다 */
  const placePage = (w: number, h: number): { page: PDFPage; x: number; y: number; dw: number; dh: number } => {
    if (opt.pageSize === 'image') return { page: doc.addPage([w + m * 2, h + m * 2]), x: m, y: m, dw: w, dh: h };
    // 가로로 긴 이미지는 A4 가로로
    const [pw, ph] = w > h ? [A4[1], A4[0]] : A4;
    const scale = Math.min((pw - m * 2) / w, (ph - m * 2) / h);
    const dw = w * scale;
    const dh = h * scale;
    return { page: doc.addPage([pw, ph]), x: (pw - dw) / 2, y: (ph - dh) / 2, dw, dh };
  };

  return {
    /** JPG/PNG 파일 바이트로 한 쪽 추가 */
    async add(img: ImageForPdf) {
      const emb = img.kind === 'jpg' ? await doc.embedJpg(img.bytes) : await doc.embedPng(img.bytes);
      const ptPerPx = 72 / (img.dpi && img.dpi > 0 ? img.dpi : DEFAULT_IMAGE_DPI);
      const sw = emb.width * ptPerPx;
      const sh = emb.height * ptPerPx;
      // 보이는 모양(세운 뒤)의 크기로 페이지를 잡는다
      const quarter = img.orientation === 6 || img.orientation === 8;
      const { page, x, y, dw, dh } = placePage(quarter ? sh : sw, quarter ? sw : sh);
      // drawImage의 rotate는 (x, y)를 축으로 반시계 방향. 저장된 그림(가로 dh × 세로 dw)을 돌려 칸에 맞춘다
      if (img.orientation === 6) page.drawImage(emb, { x, y: y + dh, width: dh, height: dw, rotate: degrees(-90) });
      else if (img.orientation === 8) page.drawImage(emb, { x: x + dw, y, width: dh, height: dw, rotate: degrees(90) });
      else if (img.orientation === 3) page.drawImage(emb, { x: x + dw, y: y + dh, width: dw, height: dh, rotate: degrees(180) });
      else page.drawImage(emb, { x, y, width: dw, height: dh });
    },
    /**
     * 원시 픽셀로 한 쪽 추가 (무손실). PNG로 인코딩했다가 다시 푸는 과정을 건너뛰어서 빠르다.
     * widthPt·heightPt로 실제 크기를 주면 가로·세로 해상도가 다른 이미지(팩스)도 픽셀을 늘리지 않고 비율이 맞는다.
     */
    addRaw(raw: RawImage, size: { widthPt: number; heightPt: number }) {
      const stream = doc.context.stream(zlibSync(raw.data, { level: 6 }), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: raw.width,
        Height: raw.height,
        ColorSpace: raw.colorSpace,
        BitsPerComponent: raw.bitsPerComponent,
        Filter: 'FlateDecode',
      });
      const ref = doc.context.register(stream);
      const { page, x, y, dw, dh } = placePage(size.widthPt, size.heightPt);
      const name = page.node.newXObject('Im', ref);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(dw, 0, 0, dh, x, y), drawObject(name), popGraphicsState());
    },
    get pageCount() {
      return doc.getPageCount();
    },
    save: () => doc.save(),
  };
}

/** 이미지(JPG/PNG)들을 한 장씩 PDF 페이지로 */
export async function imagesToPdf(images: ImageForPdf[], opt: ImagePdfOptions): Promise<Uint8Array> {
  const pdf = await createImagePdf(opt);
  for (const img of images) await pdf.add(img);
  return pdf.save();
}
