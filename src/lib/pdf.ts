// PDF 편집 (pdf-lib). 브라우저에서 동적 import로 불러 쓴다.
import { zlibSync } from 'fflate';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRef, PDFString, concatTransformationMatrix, degrees, drawObject, popGraphicsState, pushGraphicsState, type PDFPage } from 'pdf-lib';
import { PDF_LOAD_FAST, PDF_SAVE_FAST } from './pdfFast';
import type { RawImage } from './raster';

export class PdfError extends Error {}

async function load(bytes: Uint8Array, label: string): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false, ...PDF_LOAD_FAST });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/encrypt/i.test(msg)) throw new PdfError(`${label}: 암호가 걸린 PDF라 열 수 없어요`);
    throw new PdfError(`${label}: PDF를 읽지 못했어요 (${msg})`);
  }
}

export async function getPageCount(bytes: Uint8Array, label = 'PDF'): Promise<number> {
  return (await load(bytes, label)).getPageCount();
}

// ── 쪽 복사 (copyPages) 뒷정리 ─────────────────────────────
// pdf-lib의 copyPages는 쪽에서 닿는 객체를 전부 따라가 복사한다. 그런데 주석의 /P(소속 쪽)와
// 링크의 목적지(/Dest, /A /D)는 다른 쪽 객체를 가리켜서, 그 쪽이 통째로(내용까지) 한 벌 더 복사된다.
// 그 쪽은 페이지 목록에는 없어 화면엔 안 보이지만 파일 안에 남는다. 1쪽만 뽑았는데 목차 링크가 가리키는
// 다른 쪽 내용이 같이 들어가는 식이다. 그래서 복사 전에 쪽을 가리키는 참조를 표식으로 바꿔 두고,
// 복사한 뒤에 같이 복사된 쪽이면 새 쪽으로 다시 잇고, 없는 쪽을 가리키는 링크는 뺀다.

const PAGE_MARK = 'toolbox-page:';
const prepared = new WeakSet<PDFDocument>();

/** 목적지 배열 [쪽, /XYZ …]의 첫 칸 */
function destArrayOf(holder: PDFDict, key: 'Dest' | 'D'): PDFArray | undefined {
  const v = holder.lookup(PDFName.of(key));
  return v instanceof PDFArray && v.size() > 0 ? v : undefined;
}

function linkDests(annot: PDFDict): PDFArray[] {
  const out: PDFArray[] = [];
  const d = destArrayOf(annot, 'Dest');
  if (d) out.push(d);
  const action = annot.lookup(PDFName.of('A'));
  if (action instanceof PDFDict) {
    const ad = destArrayOf(action, 'D');
    if (ad) out.push(ad);
  }
  return out;
}

/** 원본 문서에서 쪽을 가리키는 참조를 표식으로 바꾼다 (문서 하나에 한 번만) */
function prepareForCopy(src: PDFDocument) {
  if (prepared.has(src)) return;
  prepared.add(src);
  const pages = src.getPages();
  const indexOf = new Map(pages.map((p, i) => [p.ref, i]));
  for (const page of pages) {
    page.node.delete(PDFName.of('B')); // 아티클 스레드 구슬: 다른 쪽으로 이어진다
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let k = 0; k < annots.size(); k++) {
      const a = annots.lookup(k);
      if (!(a instanceof PDFDict)) continue;
      a.delete(PDFName.of('P')); // 선택 항목이라 지워도 된다 (PDF 1.7 표 164)
      for (const dest of linkDests(a)) {
        const first = dest.get(0);
        const i = first instanceof PDFRef ? indexOf.get(first) : undefined;
        if (i !== undefined) dest.set(0, PDFString.of(`${PAGE_MARK}${i}`));
      }
    }
  }
}

/** 복사한 쪽들의 링크 표식을 새 쪽으로 다시 잇고, 같이 복사되지 않은 쪽을 가리키는 링크는 뺀다 */
function relinkCopied(copied: PDFPage[], indices: number[]) {
  const target = new Map<number, PDFRef>();
  indices.forEach((i, k) => {
    if (!target.has(i)) target.set(i, copied[k].ref);
  });
  for (const page of copied) {
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let k = annots.size() - 1; k >= 0; k--) {
      const a = annots.lookup(k);
      if (!(a instanceof PDFDict)) continue;
      let dangling = false;
      for (const dest of linkDests(a)) {
        const first = dest.get(0);
        if (!(first instanceof PDFString) || !first.asString().startsWith(PAGE_MARK)) continue;
        const ref = target.get(Number(first.asString().slice(PAGE_MARK.length)));
        if (ref) dest.set(0, ref);
        else dangling = true;
      }
      if (dangling) annots.remove(k);
    }
  }
}

/** out 문서로 src의 쪽들을 복사한다 (다른 쪽이 딸려 오지 않게). 같은 쪽 번호가 두 번 있으면 복사본 두 개 */
async function copyPagesClean(out: PDFDocument, src: PDFDocument, indices: number[]): Promise<PDFPage[]> {
  prepareForCopy(src);
  const copied = await out.copyPages(src, indices);
  relinkCopied(copied, indices);
  return copied;
}

/** 여러 PDF를 순서대로 합친다 */
export async function mergePdfs(inputs: { name: string; bytes: Uint8Array }[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const f of inputs) {
    const src = await load(f.bytes, f.name);
    const pages = await copyPagesClean(out, src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return out.save(PDF_SAVE_FAST);
}

/** 페이지 그룹마다 PDF 하나씩 만든다 (인덱스는 0부터) */
export async function splitPdf(bytes: Uint8Array, groups: number[][], label = 'PDF'): Promise<Uint8Array[]> {
  const src = await load(bytes, label);
  const results: Uint8Array[] = [];
  for (const g of groups) {
    const out = await PDFDocument.create();
    const pages = await copyPagesClean(out, src, g);
    pages.forEach((p) => out.addPage(p));
    results.push(await out.save(PDF_SAVE_FAST));
  }
  return results;
}

/** 정리 결과의 한 쪽: 몇 번째 파일(src)의 몇 번째 쪽(index, 0부터)을, 원본보다 몇 도 더 돌려서(시계 방향) */
export interface PagePick {
  src: number;
  index: number;
  rotate: number;
}

export interface OrganizeResult {
  bytes: Uint8Array;
  /**
   * in-place: 지운 쪽 없이 한 파일 안에서 돌리고 순서만 바꿨다 → 원본 문서를 고쳐서 책갈피·입력 양식·문서 정보가 남는다.
   * copy: 쪽을 지웠거나 여러 파일을 섞었다 → 남길 쪽만 새 문서로 옮겨 담는다 (지운 쪽 내용이 파일에 남지 않는다).
   */
  mode: 'in-place' | 'copy';
}

/** 페이지 트리에서 위(Pages)로부터 물려받을 수 있는 항목 (PDF 1.7 §7.7.3.4) */
const INHERITABLE = ['Resources', 'MediaBox', 'CropBox', 'Rotate'] as const;

const addTurn = (page: PDFPage, delta: number) => {
  const deg = (((page.getRotation().angle + delta) % 360) + 360) % 360;
  page.setRotation(degrees(Math.round(deg / 90) * 90 % 360));
};

/**
 * 쪽 회전·삭제·순서 바꾸기, 여러 PDF 쪽 섞기.
 *
 * pdf-lib는 참조가 끊긴 객체도 파일에 그대로 쓴다. 그래서 원본 문서에서 쪽을 지우면 지운 쪽의 내용이
 * 파일 안에 남는다. 쪽을 하나라도 지웠거나 여러 파일을 섞었으면 남길 쪽만 새 문서로 옮긴다(copyPages).
 * 지운 쪽 없이 돌리기·순서 바꾸기만 했으면 원본 문서의 페이지 트리만 다시 엮어서 나머지(책갈피 등)를 살린다.
 */
export async function organizePdf(sources: { name: string; bytes: Uint8Array }[], picks: PagePick[]): Promise<OrganizeResult> {
  if (picks.length === 0) throw new PdfError('남은 쪽이 없어요. 한 쪽 이상 남겨 주세요');
  const used = [...new Set(picks.map((p) => p.src))];
  const docs = new Map<number, PDFDocument>();
  for (const s of used) {
    if (!sources[s]) throw new PdfError(`${s + 1}번째 파일이 없어요`);
    docs.set(s, await load(sources[s].bytes, sources[s].name));
  }
  for (const p of picks) {
    const n = docs.get(p.src)!.getPageCount();
    if (!Number.isInteger(p.index) || p.index < 0 || p.index >= n) throw new PdfError(`${sources[p.src].name}: ${p.index + 1}쪽이 없어요 (전체 ${n}쪽)`);
  }

  // 한 파일의 모든 쪽을 한 번씩만 썼으면 원본을 고친다
  const only = used.length === 1 ? docs.get(used[0])! : null;
  if (only && picks.length === only.getPageCount() && new Set(picks.map((p) => p.index)).size === picks.length) {
    const pages = only.getPages();
    for (const page of pages) {
      // 쪽을 Pages 루트 바로 밑으로 옮기므로, 중간 Pages에서 물려받던 값을 쪽에 직접 적어 둔다
      for (const key of INHERITABLE) {
        const name = PDFName.of(key);
        if (!page.node.has(name)) {
          const v = page.node.getInheritableAttribute(name);
          if (v) page.node.set(name, v);
        }
      }
    }
    const rootRef = only.catalog.get(PDFName.of('Pages'));
    if (!(rootRef instanceof PDFRef)) throw new PdfError(`${sources[used[0]].name}: 페이지 목록을 읽지 못했어요`);
    const root = only.catalog.Pages();
    root.set(PDFName.of('Kids'), only.context.obj(picks.map((p) => pages[p.index].ref)));
    root.set(PDFName.of('Count'), PDFNumber.of(picks.length));
    for (const p of picks) {
      pages[p.index].node.set(PDFName.of('Parent'), rootRef);
      if (p.rotate % 360 !== 0) addTurn(pages[p.index], p.rotate);
    }
    return { bytes: await only.save(PDF_SAVE_FAST), mode: 'in-place' };
  }

  const out = await PDFDocument.create();
  // 파일마다 한 번에 복사해야 글꼴 같은 공용 리소스가 한 벌만 들어간다
  const copied = new Map<string, PDFPage[]>();
  for (const s of used) {
    const indices = picks.filter((p) => p.src === s).map((p) => p.index);
    const pages = await copyPagesClean(out, docs.get(s)!, indices);
    indices.forEach((i, k) => {
      const key = `${s}:${i}`;
      copied.set(key, [...(copied.get(key) ?? []), pages[k]]);
    });
  }
  for (const p of picks) {
    const page = copied.get(`${p.src}:${p.index}`)!.shift()!;
    if (p.rotate % 360 !== 0) addTurn(page, p.rotate);
    out.addPage(page);
  }
  return { bytes: await out.save(PDF_SAVE_FAST), mode: 'copy' };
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
    save: () => doc.save(PDF_SAVE_FAST),
  };
}

/** 이미지(JPG/PNG)들을 한 장씩 PDF 페이지로 */
export async function imagesToPdf(images: ImageForPdf[], opt: ImagePdfOptions): Promise<Uint8Array> {
  const pdf = await createImagePdf(opt);
  for (const img of images) await pdf.add(img);
  return pdf.save();
}
