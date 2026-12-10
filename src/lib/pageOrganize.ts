// PDF 페이지 정리 화면의 쪽 목록 다루기 (순수 함수, DOM·pdf-lib 없음)
// 실제 PDF 저장은 src/lib/pdf.ts의 organizePdf가 한다.

export type Turn = 0 | 90 | 180 | 270;

export interface PageItem {
  /** 화면에서 쓰는 고유 키 */
  id: string;
  /** 몇 번째 파일의 쪽인지 (0부터) */
  src: number;
  /** 그 파일에서 몇 번째 쪽인지 (0부터) */
  index: number;
  /** 원본 대비 시계 방향으로 더 돌릴 각도 */
  rotate: Turn;
}

/** 아무 각도나 0·90·180·270 중 하나로 (음수·360 이상 포함) */
export function normTurn(deg: number): Turn {
  const q = ((Math.round(deg / 90) % 4) + 4) % 4;
  return (q * 90) as Turn;
}

/** 새로 넣은 파일의 쪽 목록 */
export function itemsForFile(src: number, pageCount: number, makeId: () => string = () => crypto.randomUUID()): PageItem[] {
  return Array.from({ length: pageCount }, (_, index) => ({ id: makeId(), src, index, rotate: 0 as Turn }));
}

/** ids에 든 쪽만 delta만큼 돌린다 (시계 방향 +) */
export function rotateItems(items: PageItem[], ids: ReadonlySet<string>, delta: number): PageItem[] {
  return items.map((it) => (ids.has(it.id) ? { ...it, rotate: normTurn(it.rotate + delta) } : it));
}

export function removeItems(items: PageItem[], ids: ReadonlySet<string>): PageItem[] {
  return items.filter((it) => !ids.has(it.id));
}

/**
 * from 자리의 쪽을 꺼내 to 자리로 옮긴다. to는 옮긴 뒤의 위치(0부터).
 * 범위를 벗어나면 그대로 돌려준다.
 */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length || to < 0 || to >= list.length) return list;
  const next = list.slice();
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

/**
 * 끌어다 놓기: from 자리의 쪽을 target 자리의 쪽 앞(after=false)이나 뒤(after=true)에 놓는다.
 * 화면에서는 '어느 쪽 위에 놓았는지'만 알기 때문에, 꺼낸 뒤의 위치로 바꿔서 moveItem을 부른다.
 */
export function dropItem<T>(list: T[], from: number, target: number, after: boolean): T[] {
  let to = target + (after ? 1 : 0);
  if (from < to) to -= 1; // 앞에서 꺼내면 뒤쪽 위치가 하나씩 당겨진다
  return moveItem(list, from, to);
}

export const reverseItems = (items: PageItem[]) => items.slice().reverse();

/** 지금 순서 기준 홀수 번째(1, 3, 5…) 또는 짝수 번째 쪽의 id */
export function idsByParity(items: PageItem[], parity: 'odd' | 'even'): Set<string> {
  return new Set(items.filter((_, i) => (i % 2 === 0) === (parity === 'odd')).map((it) => it.id));
}

/** a~b(지금 순서의 위치, 양끝 포함, 순서 무관) 사이 쪽의 id (Shift+클릭 범위 선택) */
export function idsBetween(items: PageItem[], a: number, b: number): string[] {
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  return items.slice(Math.max(0, lo), hi + 1).map((it) => it.id);
}

export interface OrganizeSummary {
  /** 남은 쪽 수 */
  pages: number;
  /** 원본 쪽 수 합계 */
  original: number;
  /** 지운 쪽 수 */
  removed: number;
  /** 돌린 쪽 수 */
  rotated: number;
  /** 원래 순서와 다른지 (파일 순서 → 쪽 순서) */
  reordered: boolean;
}

export function summarize(items: PageItem[], pageCounts: number[]): OrganizeSummary {
  const original = pageCounts.reduce((s, n) => s + n, 0);
  let reordered = false;
  for (let i = 1; i < items.length; i++) {
    const a = items[i - 1];
    const b = items[i];
    if (a.src > b.src || (a.src === b.src && a.index >= b.index)) reordered = true;
  }
  return {
    pages: items.length,
    original,
    removed: original - items.length,
    rotated: items.filter((it) => it.rotate !== 0).length,
    reordered,
  };
}
