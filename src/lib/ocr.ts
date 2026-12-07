// OCR 공통 (DOM 없음): 언어, 줄 정리, 렌더 배율, tesseract.js 워커 만들기

export type OcrLang = 'kor+eng' | 'kor' | 'eng';
export const OCR_LANG_LABEL: Record<OcrLang, string> = { 'kor+eng': '한국어+영어', kor: '한국어', eng: '영어' };

/**
 * 줄바꿈 정리: 빈 줄로 나뉜 문단은 두고, 문단 안의 줄바꿈은 공백으로 합친다.
 * 영어에서 줄 끝 하이픈으로 끊긴 단어(infor-\nmation)는 붙인다.
 */
export function joinLines(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .reduce((acc, line) => (!acc ? line : /[A-Za-z]-$/.test(acc) ? acc.slice(0, -1) + line : `${acc} ${line}`), ''),
    )
    .filter(Boolean)
    .join('\n\n');
}

/** tesseract 결과의 끝 공백·연속 빈 줄 정리 */
export const tidyText = (text: string) => text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/**
 * PDF 쪽을 OCR용으로 그릴 배율. 300dpi를 목표로 하되 긴 변이 maxPx를 넘지 않게
 * (pt 단위: 1pt = 1/72인치)
 */
export function renderScale(widthPt: number, heightPt: number, dpi = 300, maxPx = 4000): number {
  const want = dpi / 72;
  return Math.min(want, maxPx / Math.max(widthPt, heightPt));
}

export interface OcrPaths {
  workerPath: string;
  corePath: string;
  langPath: string;
}

export interface OcrProgress {
  status: string;
  progress: number;
}

/** tesseract.js 워커 (브라우저·node 공용). paths가 없으면 tesseract.js 기본값(CDN) */
export async function createOcrWorker(lang: OcrLang, opt: { paths?: Partial<OcrPaths>; onProgress?: (p: OcrProgress) => void; cacheMethod?: 'write' | 'none' } = {}) {
  const { createWorker } = await import('tesseract.js');
  return createWorker(lang, 1 /* LSTM */, {
    ...opt.paths,
    cacheMethod: opt.cacheMethod ?? 'write',
    logger: (m: { status: string; progress: number }) => opt.onProgress?.({ status: m.status, progress: m.progress }),
  });
}

// ── 한국어 보정 패스 ──
// kor+eng로 읽으면 한글 단어가 영어 모델에 밀려 'AZZ'(신뢰도 0)처럼 나올 때가 있다.
// 신뢰도가 낮은 단어만 그 자리를 kor 단독(한 줄 모드)으로 다시 읽어서 한글이 더 확실하면 바꾼다.
export const RECHECK_BELOW = 40;

export interface OcrWord {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  /** 이 단어가 속한 줄 전체 (본문에서 위치를 찾을 때 씀) */
  lineText: string;
  /** 보정 전 글자 (보정된 단어만) */
  original?: string;
}

interface BlockLike {
  paragraphs: { lines: { text: string; words: { text: string; confidence: number; bbox: OcrWord['bbox'] }[] }[] }[];
}

export const flattenWords = (blocks: BlockLike[] | null | undefined): OcrWord[] =>
  (blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words.map((w) => ({ text: w.text, confidence: w.confidence, bbox: w.bbox, lineText: l.text.trim() })))));

/** 한 줄 모드 kor 워커가 다시 읽은 결과를 받아들일지 */
export function acceptRecheck(before: { text: string; confidence: number }, after: { text: string; confidence: number }): boolean {
  const t = after.text.trim();
  return !!t && !/\s{2,}|\n/.test(t) && /[가-힣]/.test(t) && t !== before.text && after.confidence >= before.confidence + 20 && after.confidence >= 60;
}

/** 보정 결과를 본문에 반영: 그 단어가 있는 줄을 찾아 그 줄 안에서만 바꾼다 */
export function applyFixes(text: string, words: OcrWord[]): string {
  let out = text;
  let from = 0;
  for (const w of words) {
    if (w.original === undefined) continue;
    const lineAt = out.indexOf(w.lineText, from);
    if (lineAt < 0) continue;
    const fixedLine = w.lineText.replace(w.original, w.text);
    out = out.slice(0, lineAt) + fixedLine + out.slice(lineAt + w.lineText.length);
    from = lineAt;
    // 같은 줄에 보정할 단어가 또 있을 수 있어서 lineText도 갱신
    for (const o of words) if (o !== w && o.lineText === w.lineText) o.lineText = fixedLine;
    w.lineText = fixedLine;
  }
  return out;
}

interface RectWorker {
  recognize(image: never, opt: { rectangle: { left: number; top: number; width: number; height: number } }): Promise<{ data: { text: string; confidence: number } }>;
}

/** 신뢰도 낮은 단어를 kor 단독으로 다시 읽는다. 바뀐 단어 수를 돌려준다 (words를 직접 고침) */
export async function recheckKorean(image: unknown, words: OcrWord[], getKor: () => Promise<RectWorker>, size?: { width: number; height: number }): Promise<number> {
  const targets = words.filter((w) => w.confidence < RECHECK_BELOW && w.text.trim());
  if (!targets.length) return 0;
  const kor = await getKor();
  let fixed = 0;
  for (const w of targets) {
    const pad = Math.round((w.bbox.y1 - w.bbox.y0) * 0.25);
    const left = Math.max(0, w.bbox.x0 - pad);
    const top = Math.max(0, w.bbox.y0 - pad);
    let width = w.bbox.x1 - w.bbox.x0 + 2 * pad;
    let height = w.bbox.y1 - w.bbox.y0 + 2 * pad;
    if (size) {
      width = Math.min(width, size.width - left);
      height = Math.min(height, size.height - top);
    }
    if (width < 4 || height < 4) continue;
    const { data } = await kor.recognize(image as never, { rectangle: { left, top, width, height } });
    if (acceptRecheck(w, data)) {
      w.original = w.text;
      w.text = data.text.trim();
      w.confidence = data.confidence;
      fixed++;
    }
  }
  return fixed;
}

/** tesseract 진행 상태 → 한국어 */
export function statusLabel(s: string): string {
  if (/loading tesseract core|initializing tesseract/.test(s)) return 'OCR 엔진 준비 중';
  if (/loading language|initializing api|loaded language/.test(s)) return '언어 데이터 불러오는 중';
  if (/recognizing/.test(s)) return '글자 인식 중';
  return s;
}
