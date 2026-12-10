// 정규식 실행 워커: 백트래킹이 폭발하는 패턴(예: (a+)+$)이 화면을 멈추지 않게 따로 돌리고, 오래 걸리면 화면 쪽에서 워커를 끝낸다
import { runRegex, type RunResult } from '@/lib/regex';

export interface RegexJob {
  id: number;
  pattern: string;
  flags: string;
  text: string;
  replacement: string | null;
}

export type RegexReply =
  | { id: number; result: RunResult | { error: string }; ms: number }
  /** 워커가 뜬 직후 한 번: 화면은 이걸 받은 뒤부터 시간 제한을 잰다 (워커 파일 내려받는 시간은 빼려고) */
  | { ready: true };

self.onmessage = (e: MessageEvent<RegexJob>) => {
  const { id, pattern, flags, text, replacement } = e.data;
  const t0 = performance.now();
  const result = runRegex(pattern, flags, text, replacement);
  (self as unknown as Worker).postMessage({ id, result, ms: performance.now() - t0 } satisfies RegexReply);
};

(self as unknown as Worker).postMessage({ ready: true } satisfies RegexReply);
