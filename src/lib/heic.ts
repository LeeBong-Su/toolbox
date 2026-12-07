// HEIC 변환 (워커에 맡긴다). 브라우저에서만 쓴다.
import type { HeicJob, HeicReply } from '@/workers/heic.worker';

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, (r: HeicReply) => void>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../workers/heic.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<HeicReply>) => {
      pending.get(e.data.id)?.(e.data);
      pending.delete(e.data.id);
    };
  }
  return worker;
}

export type HeicResult = Extract<HeicReply, { ok: true }>;

export function convertHeic(file: Blob, opt: Omit<HeicJob, 'id' | 'file'>): Promise<HeicResult> {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, (r) => (r.ok ? resolve(r) : reject(new Error(friendlyError(r.error)))));
    getWorker().postMessage({ id, file, ...opt } satisfies HeicJob);
  });
}

function friendlyError(msg: string): string {
  if (/not.*heic|unsupported|no.*ftyp|invalid input/i.test(msg)) return 'HEIC로 읽을 수 없는 파일이에요';
  return `변환하지 못했어요 (${msg})`;
}

/** 다 쓰고 나면 워커를 내린다 (libheif가 메모리를 꽤 쓴다) */
export function disposeHeicWorker() {
  worker?.terminate();
  worker = null;
  pending.clear();
}
