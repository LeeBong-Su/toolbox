// PDF 페이지 → 이미지 렌더링 (pdf.js). 브라우저 전용이라 컴포넌트에서 동적 import로만 쓴다.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { withBase } from '@/lib/base';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfDoc = Awaited<ReturnType<typeof openPdf>>;

/** 미리보기처럼 여러 번 열 때 쓰는 공용 워커 (문서마다 워커를 새로 띄우면 1초 가까이 걸린다) */
export const createPdfWorker = () => new pdfjs.PDFWorker();

export async function openPdf(bytes: Uint8Array, opt: { worker?: InstanceType<typeof pdfjs.PDFWorker> } = {}) {
  // cMap 등은 scripts/copy-pdfjs-assets.mjs가 public/pdfjs/로 복사해 둔다
  const base = withBase('/pdfjs/');
  return pdfjs.getDocument({
    data: bytes,
    worker: opt.worker,
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
  }).promise;
}

/** 문서와 worker 쪽 리소스 해제 (v6부터 doc.destroy()가 없어 loadingTask로 정리) */
export async function closePdf(doc: PdfDoc) {
  await doc.loadingTask.destroy();
}

export async function renderPage(
  doc: PdfDoc,
  pageNumber: number,
  opt: { scale: number; format: 'image/png' | 'image/jpeg'; quality?: number },
): Promise<{ blob: Blob; width: number; height: number }> {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: opt.scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  // intent 'print': 화면 표시용(display)은 requestAnimationFrame으로 나눠 그리는데,
  // 사용자가 다른 탭으로 가면 rAF가 멈춰 변환이 멈춘다. 파일 저장용이라 print로 그린다.
  await page.render({ canvas, viewport, intent: 'print' }).promise;
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지 변환 실패'))), opt.format, opt.quality),
  );
  const { width, height } = canvas;
  // 큰 canvas는 메모리를 많이 먹어서 바로 비운다 (페이지가 많은 PDF 대비)
  canvas.width = 0;
  canvas.height = 0;
  page.cleanup();
  return { blob, width, height };
}
