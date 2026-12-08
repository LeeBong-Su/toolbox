// 이미지 변환 (canvas). 브라우저가 디코딩할 수 있는 형식만 입력으로 받을 수 있다.
import { inspectMeta } from './imageMeta';

export type OutFormat = 'image/jpeg' | 'image/png' | 'image/webp';

/** JPG의 EXIF 방향값 (1~8, 정보가 없거나 못 읽으면 1) */
export function jpegOrientation(bytes: Uint8Array): number {
  try {
    return inspectMeta(bytes).orientation;
  } catch {
    return 1;
  }
}
export const EXT: Record<OutFormat, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** 비율을 유지하며 최대 크기 안에 맞춘다 (확대는 하지 않음) */
export function fitSize(w: number, h: number, maxW?: number, maxH?: number): { width: number; height: number } {
  let scale = 1;
  if (maxW && w > maxW) scale = Math.min(scale, maxW / w);
  if (maxH && h > maxH) scale = Math.min(scale, maxH / h);
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

export interface ConvertOptions {
  format: OutFormat;
  /** 0~1, JPG·WebP에만 적용 */
  quality: number;
  maxWidth?: number;
  maxHeight?: number;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지 인코딩 실패'))), type, quality),
  );
}

export async function convertImage(file: Blob, opt: ConvertOptions): Promise<{ blob: Blob; width: number; height: number; srcWidth: number; srcHeight: number }> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file); // EXIF 회전 정보는 브라우저가 반영
  } catch {
    throw new Error('이 브라우저가 읽을 수 없는 이미지예요 (HEIC는 HEIC → JPG 도구를 써 주세요)');
  }
  const { width, height } = fitSize(bmp.width, bmp.height, opt.maxWidth, opt.maxHeight);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  if (opt.format === 'image/jpeg') {
    // JPG는 투명도가 없어서 흰 배경을 깐다 (안 그러면 검게 나옴)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, width, height);
  const srcWidth = bmp.width;
  const srcHeight = bmp.height;
  bmp.close();
  const blob = await canvasToBlob(canvas, opt.format, opt.format === 'image/png' ? undefined : opt.quality);
  return { blob, width, height, srcWidth, srcHeight };
}

/**
 * pdf-lib는 JPG/PNG만 넣을 수 있어서 그 외 형식은 PNG로 바꿔서 넘긴다.
 * JPG는 다시 압축하지 않고 그대로 넣는다. EXIF 방향값이 회전(3·6·8)이면 PDF에서 돌려 그리고(pdf.ts),
 * 뒤집기가 섞인 값(2·4·5·7)이면 브라우저가 세운 픽셀로 다시 인코딩한다 (휴대폰 사진이 옆으로 눕지 않게).
 */
export async function toPdfEmbeddable(file: File): Promise<{ bytes: Uint8Array; kind: 'jpg' | 'png'; orientation?: 1 | 3 | 6 | 8 }> {
  if (file.type === 'image/jpeg') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const orientation = jpegOrientation(bytes);
    if (orientation === 1 || orientation === 3 || orientation === 6 || orientation === 8) return { bytes, kind: 'jpg', orientation };
    // createImageBitmap이 EXIF 방향을 반영해 세운 픽셀을 준다
    const { blob } = await convertImage(file, { format: 'image/jpeg', quality: 0.92 });
    return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: 'jpg', orientation: 1 };
  }
  if (file.type === 'image/png') return { bytes: new Uint8Array(await file.arrayBuffer()), kind: 'png' };
  const { blob } = await convertImage(file, { format: 'image/png', quality: 1 });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: 'png' };
}
