// 이미지 변환 (canvas). 브라우저가 디코딩할 수 있는 형식만 입력으로 받을 수 있다.

export type OutFormat = 'image/jpeg' | 'image/png' | 'image/webp';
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

/** pdf-lib는 JPG/PNG만 넣을 수 있어서 그 외 형식은 PNG로 바꿔서 넘긴다 */
export async function toPdfEmbeddable(file: File): Promise<{ bytes: Uint8Array; kind: 'jpg' | 'png' }> {
  if (file.type === 'image/jpeg') return { bytes: new Uint8Array(await file.arrayBuffer()), kind: 'jpg' };
  if (file.type === 'image/png') return { bytes: new Uint8Array(await file.arrayBuffer()), kind: 'png' };
  const { blob } = await convertImage(file, { format: 'image/png', quality: 1 });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: 'png' };
}
