// 브라우저에서 qpdf 워커를 부르는 runner (src/lib/pdfCrypt.ts의 QpdfRunner)
import { withBase } from '@/lib/base';
import type { QpdfResult, QpdfRunner } from '@/lib/pdfCrypt';

type Pending = { resolve: (r: QpdfResult) => void; reject: (e: Error) => void };
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (worker) return worker;
  // type을 주지 않으면 classic 워커 (importScripts 사용)
  worker = new Worker(new URL('../workers/qpdf.worker.ts', import.meta.url));
  worker.onmessage = (e: MessageEvent<QpdfResult & { id: number; error?: string }>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.error) p.reject(new Error(e.data.error));
    else p.resolve(e.data);
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message || 'qpdf 워커 오류'));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

export const qpdfRun: QpdfRunner = (args, files, outputs) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, base: new URL(withBase('/qpdf/'), location.href).href, args, files, outputs });
  });

export function disposeQpdf() {
  worker?.terminate();
  worker = null;
  pending.clear();
}
