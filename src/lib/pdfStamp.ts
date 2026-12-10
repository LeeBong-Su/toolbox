// PDF 워터마크·페이지 번호 (pdf-lib)
// 쪽마다 /Rotate와 CropBox가 다를 수 있어서, 위치는 '화면에 보이는 방향' 좌표로 계산한 뒤 PDF 좌표로 바꾼다.
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { PDF_LOAD_FAST, PDF_SAVE_FAST } from './pdfFast';
import { pageLabel, pageNumberOf, type Position, type StampOptions } from './stampOptions';

export * from './stampOptions';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** /Rotate 값을 0·90·180·270으로 */
export const normRotation = (a: number) => ((((Math.round(a / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270;

/** 화면에 보이는 쪽의 가로·세로 (90°·270°면 뒤바뀜) */
export const viewSize = (box: Box, r: number) => (r % 180 === 90 ? { w: box.height, h: box.width } : { w: box.width, h: box.height });

/** 화면 좌표(보이는 쪽의 왼쪽 아래 원점) → PDF 좌표. 뷰어는 쪽을 /Rotate만큼 시계 방향으로 돌려서 보여 준다 */
export function viewToPdf(box: Box, r: number, vx: number, vy: number): { x: number; y: number } {
  switch (normRotation(r)) {
    case 90:
      return { x: box.x + box.width - vy, y: box.y + vx };
    case 180:
      return { x: box.x + box.width - vx, y: box.y + box.height - vy };
    case 270:
      return { x: box.x + vy, y: box.y + box.height - vx };
    default:
      return { x: box.x + vx, y: box.y + vy };
  }
}

/** pos에 w×h 사각형을 놓을 때 왼쪽 아래 꼭짓점 (화면 좌표) */
export function anchorFor(pos: Position, vw: number, vh: number, w: number, h: number, margin: number) {
  const col = pos[1];
  const row = pos[0];
  const vx = col === 'l' ? margin : col === 'r' ? vw - margin - w : (vw - w) / 2;
  const vy = row === 'b' ? margin : row === 't' ? vh - margin - h : (vh - h) / 2;
  return { vx, vy };
}

export interface Placement {
  x: number;
  y: number;
  /** pdf-lib rotate (도, 반시계) */
  rotate: number;
}

/** 중심 (cx, cy)에 angle만큼 돌린 w×h 사각형을 놓을 때의 시작점(돌리기 전 왼쪽 아래) */
function rotatedStart(cx: number, cy: number, w: number, h: number, angle: number) {
  const t = (angle * Math.PI) / 180;
  return { x: cx - ((w / 2) * Math.cos(t) - (h / 2) * Math.sin(t)), y: cy - ((w / 2) * Math.sin(t) + (h / 2) * Math.cos(t)) };
}

/** 화면 기준 pos·angle로 놓을 때의 PDF 좌표와 회전 */
export function place(box: Box, rotation: number, pos: Position, w: number, h: number, margin: number, angle = 0): Placement {
  const r = normRotation(rotation);
  const { w: vw, h: vh } = viewSize(box, r);
  const a = anchorFor(pos, vw, vh, w, h, margin);
  const s = angle ? rotatedStart(a.vx + w / 2, a.vy + h / 2, w, h, angle) : { x: a.vx, y: a.vy };
  const p = viewToPdf(box, r, s.x, s.y);
  return { ...p, rotate: r + angle };
}

/** 바둑판 배치: 쪽 전체를 덮도록 일정 간격으로 (기운 상태로도 빈틈이 없게 대각선 길이만큼 덮는다) */
export function tiles(box: Box, rotation: number, w: number, h: number, angle: number): Placement[] {
  const r = normRotation(rotation);
  const { w: vw, h: vh } = viewSize(box, r);
  const stepX = w + Math.max(60, w * 0.6);
  const stepY = h + Math.max(80, h * 4);
  const reach = Math.hypot(vw, vh);
  const out: Placement[] = [];
  for (let row = -Math.ceil(reach / stepY), i = 0; row * stepY <= reach; row++, i++) {
    const shift = (row & 1) * (stepX / 2); // 줄마다 반 칸씩 엇갈리게
    for (let col = -Math.ceil(reach / stepX); col * stepX <= reach; col++) {
      // 중심을 쪽 중심 기준 격자에 두고, angle만큼 돌린 좌표계에서 줄을 맞춘다
      const gx = col * stepX + shift;
      const gy = row * stepY;
      const t = (angle * Math.PI) / 180;
      const cx = vw / 2 + gx * Math.cos(t) - gy * Math.sin(t);
      const cy = vh / 2 + gx * Math.sin(t) + gy * Math.cos(t);
      if (cx < -w || cy < -w || cx > vw + w || cy > vh + w) continue;
      const s = rotatedStart(cx, cy, w, h, angle);
      out.push({ ...viewToPdf(box, r, s.x, s.y), rotate: r + angle });
    }
  }
  return out;
}

const hexColor = (hex: string) => {
  const h = hex.replace('#', '');
  return rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
};
const needsUnicodeFont = (s: string) => /[^\x20-\x7e]/.test(s);

export class StampError extends Error {}

async function loadDoc(bytes: Uint8Array) {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false, ...PDF_LOAD_FAST });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/encrypt/i.test(msg)) throw new StampError('암호가 걸린 PDF예요. 암호를 푼 뒤에 넣어 주세요');
    throw new StampError(`PDF를 읽지 못했어요 (${msg})`);
  }
}

interface Ctx {
  doc: PDFDocument;
  opt: StampOptions;
  fonts: Map<string, PDFFont>;
  image?: PDFImage;
}

async function fontFor(ctx: Ctx, text: string): Promise<PDFFont> {
  const key = needsUnicodeFont(text) ? 'kr' : 'latin';
  if (!ctx.fonts.has(key)) {
    if (key === 'kr') {
      ctx.doc.registerFontkit(fontkit);
      ctx.fonts.set(key, await ctx.doc.embedFont(await ctx.opt.loadFont(), { subset: true }));
    } else {
      ctx.fonts.set(key, await ctx.doc.embedFont(StandardFonts.HelveticaBold));
    }
  }
  return ctx.fonts.get(key)!;
}

async function stampPage(ctx: Ctx, page: PDFPage, index: number, count: number) {
  const box = page.getCropBox();
  const r = normRotation(page.getRotation().angle);
  const { opt } = ctx;
  const wm = opt.watermark;
  if (wm && (!opt.watermarkPages || opt.watermarkPages.includes(index))) {
    if (wm.kind === 'text' && wm.text.trim()) {
      const font = await fontFor(ctx, wm.text);
      const w = font.widthOfTextAtSize(wm.text, wm.size);
      const h = font.heightAtSize(wm.size, { descender: false });
      const spots = wm.pos === 'tile' ? tiles(box, r, w, h, wm.angle) : [place(box, r, wm.pos, w, h, 36, wm.angle)];
      for (const p of spots) page.drawText(wm.text, { x: p.x, y: p.y, size: wm.size, font, color: hexColor(wm.color), opacity: wm.opacity, rotate: degrees(p.rotate) });
    } else if (wm.kind === 'image') {
      ctx.image ??= wm.mime === 'png' ? await ctx.doc.embedPng(wm.bytes) : await ctx.doc.embedJpg(wm.bytes);
      const { w: vw } = viewSize(box, r);
      const w = vw * wm.widthRatio;
      const h = (w * ctx.image.height) / ctx.image.width;
      const spots = wm.pos === 'tile' ? tiles(box, r, w, h, wm.angle) : [place(box, r, wm.pos, w, h, 36, wm.angle)];
      for (const p of spots) page.drawImage(ctx.image, { x: p.x, y: p.y, width: w, height: h, opacity: wm.opacity, rotate: degrees(p.rotate) });
    }
  }
  const pn = opt.pageNumbers;
  if (pn) {
    const num = pageNumberOf(index, count, pn);
    if (num) {
      const label = pageLabel(pn.format, num.n, num.total);
      const font = await fontFor(ctx, label);
      const w = font.widthOfTextAtSize(label, pn.size);
      const h = font.heightAtSize(pn.size, { descender: false });
      const p = place(box, r, pn.pos, w, h, pn.margin);
      page.drawText(label, { x: p.x, y: p.y, size: pn.size, font, color: hexColor(pn.color), rotate: degrees(p.rotate) });
    }
  }
}

/** 모든 쪽에 워터마크·페이지 번호를 넣은 PDF */
export async function stampPdf(bytes: Uint8Array, opt: StampOptions): Promise<Uint8Array> {
  const doc = await loadDoc(bytes);
  const ctx: Ctx = { doc, opt, fonts: new Map() };
  const pages = doc.getPages();
  for (let i = 0; i < pages.length; i++) await stampPage(ctx, pages[i], i, pages.length);
  return doc.save(PDF_SAVE_FAST);
}

/** 미리보기용: index쪽 하나만 떼어서 같은 처리를 한 PDF (번호는 원래 문서 기준) */
export async function stampPreview(bytes: Uint8Array, index: number, opt: StampOptions): Promise<{ pdf: Uint8Array; count: number }> {
  const src = await loadDoc(bytes);
  const count = src.getPageCount();
  const doc = await PDFDocument.create();
  const [page] = await doc.copyPages(src, [Math.min(index, count - 1)]);
  doc.addPage(page);
  await stampPage({ doc, opt, fonts: new Map() }, page, index, count);
  return { pdf: await doc.save(PDF_SAVE_FAST), count };
}
