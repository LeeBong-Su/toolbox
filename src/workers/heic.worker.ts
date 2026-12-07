// HEIC 변환 워커: 디코딩·크기 조절·인코딩을 메인 스레드 밖에서 한다 (큰 사진에서 화면이 멈추지 않게)
/// <reference lib="webworker" />
import { heicTo } from 'heic-to/next';

export interface HeicJob {
  id: number;
  file: Blob;
  type: 'image/jpeg' | 'image/png' | 'image/webp';
  quality: number;
  /** 긴 변 최대 픽셀 (0이면 원본) */
  maxSide: number;
}

export type HeicReply =
  | { id: number; ok: true; blob: Blob; width: number; height: number; srcWidth: number; srcHeight: number; decoder: 'browser' | 'libheif' }
  | { id: number; ok: false; error: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

async function decode(file: Blob): Promise<{ bmp: ImageBitmap; decoder: 'browser' | 'libheif' }> {
  // 사파리 등 HEIC를 직접 여는 브라우저는 그쪽이 빠르다
  try {
    return { bmp: await createImageBitmap(file), decoder: 'browser' };
  } catch {
    return { bmp: await heicTo({ blob: file, type: 'bitmap' }), decoder: 'libheif' };
  }
}

ctx.onmessage = async (e: MessageEvent<HeicJob>) => {
  const job = e.data;
  try {
    const { bmp, decoder } = await decode(job.file);
    const k = job.maxSide ? Math.min(1, job.maxSide / Math.max(bmp.width, bmp.height)) : 1;
    const width = Math.max(1, Math.round(bmp.width * k));
    const height = Math.max(1, Math.round(bmp.height * k));
    const canvas = new OffscreenCanvas(width, height);
    const g = canvas.getContext('2d')!;
    if (job.type === 'image/jpeg') {
      g.fillStyle = '#ffffff'; // JPG는 투명도가 없어 흰 바탕
      g.fillRect(0, 0, width, height);
    }
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, width, height);
    const reply: HeicReply = {
      id: job.id,
      ok: true,
      blob: await canvas.convertToBlob({ type: job.type, quality: job.type === 'image/png' ? undefined : job.quality }),
      width,
      height,
      srcWidth: bmp.width,
      srcHeight: bmp.height,
      decoder,
    };
    bmp.close();
    ctx.postMessage(reply);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    ctx.postMessage({ id: job.id, ok: false, error: msg } satisfies HeicReply);
  }
};
