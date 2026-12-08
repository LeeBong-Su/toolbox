// 이미지 자르기 계산 (DOM 없음): 자르기 상자 드래그·비율 고정, 회전·뒤집기 변환 행렬
// 좌표는 모두 '회전·뒤집기를 적용한 이미지'의 원본 해상도 픽셀 기준

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** 정수 픽셀로 맞추고 이미지 안에 들어오게 */
export function normalizeRect(r: Rect, W: number, H: number, min = 1): Rect {
  const w = clamp(Math.round(r.w), min, W);
  const h = clamp(Math.round(r.h), min, H);
  return { x: clamp(Math.round(r.x), 0, W - w), y: clamp(Math.round(r.y), 0, H - h), w, h };
}

/** 이미지 안에서 비율 a(=w/h)를 지키는 가장 큰 가운데 상자. a가 없으면 전체 */
export function fitAspect(W: number, H: number, a?: number): Rect {
  if (!a) return { x: 0, y: 0, w: W, h: H };
  let w = W;
  let h = W / a;
  if (h > H) {
    h = H;
    w = H * a;
  }
  return normalizeRect({ x: (W - w) / 2, y: (H - h) / 2, w, h }, W, H);
}

/** 지금 상자를 비율 a로 바꾼다: 가운데를 유지하고 넓이는 비슷하게, 넘치면 줄인다 */
export function applyAspect(r: Rect, a: number | undefined, W: number, H: number): Rect {
  if (!a) return r;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  let w = Math.sqrt(r.w * r.h * a);
  let h = w / a;
  const s = Math.min(1, W / w, H / h);
  w *= s;
  h *= s;
  return normalizeRect({ x: cx - w / 2, y: cy - h / 2, w, h }, W, H);
}

/**
 * 손잡이를 (dx, dy)만큼 끌었을 때의 상자. start는 끌기 시작할 때의 상자.
 * 비율 a가 있으면 모서리는 맞은편 꼭짓점, 변은 맞은편 변의 가운데를 고정하고 비율을 지킨다.
 */
export function dragRect(start: Rect, handle: Handle, dx: number, dy: number, W: number, H: number, a?: number, min = 8): Rect {
  const { x, y, w, h } = start;
  const right = x + w;
  const bottom = y + h;
  if (handle === 'move') return normalizeRect({ x: x + dx, y: y + dy, w, h }, W, H);

  const hasE = handle.includes('e');
  const hasW = handle.includes('w');
  const hasN = handle.includes('n');
  const hasS = handle.includes('s');

  if (!a) {
    let l = x;
    let t = y;
    let r = right;
    let b = bottom;
    if (hasW) l = clamp(x + dx, 0, right - min);
    if (hasE) r = clamp(right + dx, x + min, W);
    if (hasN) t = clamp(y + dy, 0, bottom - min);
    if (hasS) b = clamp(bottom + dy, y + min, H);
    return normalizeRect({ x: l, y: t, w: r - l, h: b - t }, W, H);
  }

  const minW = Math.max(min, min * a);
  if (handle.length === 2) {
    // 모서리: 맞은편 꼭짓점 고정
    const ax = hasE ? x : right;
    const ay = hasS ? y : bottom;
    const wantW = Math.abs((hasE ? right + dx : x + dx) - ax);
    const wantH = Math.abs((hasS ? bottom + dy : y + dy) - ay);
    // 더 많이 끈 쪽을 따른다
    let nw = Math.max(wantW, wantH * a);
    const maxW = Math.min(hasE ? W - ax : ax, (hasS ? H - ay : ay) * a);
    nw = clamp(nw, Math.min(minW, maxW), maxW);
    const nh = nw / a;
    return normalizeRect({ x: hasE ? ax : ax - nw, y: hasS ? ay : ay - nh, w: nw, h: nh }, W, H);
  }
  if (hasE || hasW) {
    // 좌우 변: 맞은편 변 고정, 높이는 세로 가운데 기준
    const ax = hasE ? x : right;
    const cy = y + h / 2;
    let nw = hasE ? w + dx : w - dx;
    const maxW = Math.min(hasE ? W - ax : ax, 2 * Math.min(cy, H - cy) * a);
    nw = clamp(nw, Math.min(minW, maxW), maxW);
    const nh = nw / a;
    return normalizeRect({ x: hasE ? ax : ax - nw, y: cy - nh / 2, w: nw, h: nh }, W, H);
  }
  // 위아래 변
  const ay = hasS ? y : bottom;
  const cx = x + w / 2;
  let nh = hasS ? h + dy : h - dy;
  const maxH = Math.min(hasS ? H - ay : ay, (2 * Math.min(cx, W - cx)) / a);
  nh = clamp(nh, Math.min(minW / a, maxH), maxH);
  const nw = nh * a;
  return normalizeRect({ x: cx - nw / 2, y: hasS ? ay : ay - nh, w: nw, h: nh }, W, H);
}

// ── 회전·뒤집기: 2×3 아핀 행렬 [a, b, c, d, e, f] (canvas setTransform 순서) ──
// x' = a·x + c·y + e,  y' = b·x + d·y + f
export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
export type Op = 'cw' | 'ccw' | 'flipH' | 'flipV';

/** m2 ∘ m1 (m1 먼저) */
export function compose(m2: Matrix, m1: Matrix): Matrix {
  const [a2, b2, c2, d2, e2, f2] = m2;
  const [a1, b1, c1, d1, e1, f1] = m1;
  return [a2 * a1 + c2 * b1, b2 * a1 + d2 * b1, a2 * c1 + c2 * d1, b2 * c1 + d2 * d1, a2 * e1 + c2 * f1 + e2, b2 * e1 + d2 * f1 + f2];
}

export const applyPoint = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** 지금 보이는 이미지(크기 TW×TH)에 op를 적용하는 행렬과 새 크기 */
export function opMatrix(op: Op, TW: number, TH: number): { m: Matrix; W: number; H: number } {
  if (op === 'cw') return { m: [0, 1, -1, 0, TH, 0], W: TH, H: TW }; // (x, y) → (TH − y, x)
  if (op === 'ccw') return { m: [0, -1, 1, 0, 0, TW], W: TH, H: TW }; // (x, y) → (y, TW − x)
  if (op === 'flipH') return { m: [-1, 0, 0, 1, TW, 0], W: TW, H: TH };
  return { m: [1, 0, 0, -1, 0, TH], W: TW, H: TH };
}

export interface View {
  /** 원본 → 보이는 이미지 */
  m: Matrix;
  W: number;
  H: number;
}

export function applyOp(v: View, op: Op): View {
  const o = opMatrix(op, v.W, v.H);
  // 행렬 값의 -0을 0으로 (비교·직렬화가 깔끔하게)
  return { m: compose(o.m, v.m).map((n) => n + 0) as Matrix, W: o.W, H: o.H };
}

/** 상자도 같이 돌린다 (두 꼭짓점을 옮겨 다시 정렬) */
export function transformRect(r: Rect, v: View, op: Op): Rect {
  const o = opMatrix(op, v.W, v.H);
  const [x1, y1] = applyPoint(o.m, r.x, r.y);
  const [x2, y2] = applyPoint(o.m, r.x + r.w, r.y + r.h);
  return normalizeRect({ x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }, o.W, o.H);
}

/** 내보낼 때: 출력 픽셀 → 원본 이미지로 그리는 canvas 변환 (출력 크기 ow×oh로 상자 r을 늘리거나 줄임) */
export function exportMatrix(v: View, r: Rect, ow: number, oh: number): Matrix {
  const sx = ow / r.w;
  const sy = oh / r.h;
  return compose([sx, 0, 0, sy, -r.x * sx, -r.y * sy], v.m);
}

/** 비율 프리셋 */
export interface AspectPreset {
  id: string;
  label: string;
  /** w/h. 0 = 원본 비율, undefined = 자유 */
  ratio?: number;
  /** 추천 출력 크기 (px, 300dpi 기준) */
  out?: { w: number; h: number };
}

export const ASPECTS: AspectPreset[] = [
  { id: 'free', label: '자유' },
  { id: 'orig', label: '원본 비율', ratio: 0 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: 'id', label: '여권·증명 3.5×4.5cm', ratio: 35 / 45, out: { w: 413, h: 531 } },
  { id: 'half', label: '반명함 3×4cm', ratio: 3 / 4, out: { w: 354, h: 472 } },
];
