// 워터마크·페이지 번호 옵션 (pdf-lib 없이 쓰는 가벼운 부분. 화면에서 바로 import해도 된다)

export type Position = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br';
export const POSITIONS: Position[] = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
export const POSITION_LABEL: Record<Position, string> = {
  tl: '왼쪽 위', tc: '위 가운데', tr: '오른쪽 위', ml: '왼쪽 가운데', mc: '가운데', mr: '오른쪽 가운데', bl: '왼쪽 아래', bc: '아래 가운데', br: '오른쪽 아래',
};

export interface TextMark {
  kind: 'text';
  text: string;
  size: number;
  color: string;
  opacity: number;
  angle: number;
  pos: Position | 'tile';
}
export interface ImageMark {
  kind: 'image';
  bytes: Uint8Array;
  mime: 'png' | 'jpg';
  /** 보이는 쪽 가로 대비 너비 (0~1) */
  widthRatio: number;
  opacity: number;
  angle: number;
  pos: Position | 'tile';
}
export interface PageNumberOptions {
  /** {n}: 쪽 번호, {total}: 마지막 번호 */
  format: string;
  pos: Position;
  size: number;
  color: string;
  margin: number;
  /** 번호를 매기는 첫 쪽의 번호 */
  start: number;
  /** 첫 쪽(표지)은 번호 없이 건너뛴다 */
  skipFirst: boolean;
}
export interface StampOptions {
  watermark?: TextMark | ImageMark;
  /** 워터마크를 넣을 쪽 (0부터). 없으면 전부 */
  watermarkPages?: number[];
  pageNumbers?: PageNumberOptions;
  /** 한글 등 비ASCII 글자가 있을 때만 불러오는 글꼴 */
  loadFont: () => Promise<Uint8Array>;
}

export const PAGE_NUMBER_FORMATS = ['{n}', '{n} / {total}', '- {n} -', '{n}쪽', 'Page {n} of {total}'];

export function pageLabel(format: string, n: number, total: number) {
  return format.replace(/\{n\}/g, String(n)).replace(/\{total\}/g, String(total));
}

/** i번째 쪽(0부터)의 번호. 번호를 안 매기는 쪽이면 null */
export function pageNumberOf(i: number, count: number, o: Pick<PageNumberOptions, 'start' | 'skipFirst'>): { n: number; total: number } | null {
  const first = o.skipFirst ? 1 : 0;
  if (i < first) return null;
  return { n: o.start + i - first, total: o.start + (count - first) - 1 };
}
