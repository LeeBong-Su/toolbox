import { describe, expect, it } from 'vitest';
import { IDENTITY, applyAspect, applyOp, applyPoint, dragRect, exportMatrix, fitAspect, transformRect, type Handle, type Rect, type View } from '@/lib/crop';

const W = 4000;
const H = 3000;
const inside = (r: Rect) => r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H && r.w >= 1 && r.h >= 1;

describe('자르기 상자', () => {
  it('fitAspect: 가장 큰 가운데 상자', () => {
    expect(fitAspect(W, H)).toEqual({ x: 0, y: 0, w: 4000, h: 3000 });
    expect(fitAspect(W, H, 1)).toEqual({ x: 500, y: 0, w: 3000, h: 3000 });
    expect(fitAspect(W, H, 16 / 9)).toEqual({ x: 0, y: 375, w: 4000, h: 2250 });
  });
  it('자유: 변·모서리를 끌면 그쪽만 움직이고 이미지 밖으로 안 나간다', () => {
    const s = { x: 1000, y: 1000, w: 1000, h: 1000 };
    expect(dragRect(s, 'e', 300, 999, W, H)).toEqual({ x: 1000, y: 1000, w: 1300, h: 1000 });
    expect(dragRect(s, 'nw', -5000, -5000, W, H)).toEqual({ x: 0, y: 0, w: 2000, h: 2000 });
    expect(dragRect(s, 'w', 5000, 0, W, H).w).toBe(8); // 최소 크기
    expect(dragRect(s, 'move', 9999, -9999, W, H)).toEqual({ x: 3000, y: 0, w: 1000, h: 1000 });
  });
  it('비율 고정: 어느 손잡이를 어떻게 끌어도 비율·경계 유지 (무작위 2,000번)', () => {
    const handles: Handle[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw', 'move'];
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (const a of [1, 4 / 3, 9 / 16, 35 / 45]) {
      let r = fitAspect(W, H, a);
      for (let i = 0; i < 500; i++) {
        r = dragRect(r, handles[Math.floor(rnd() * handles.length)], (rnd() - 0.5) * 3000, (rnd() - 0.5) * 3000, W, H, a);
        expect(inside(r)).toBe(true);
        expect(Math.abs(r.w / r.h - a)).toBeLessThan(2 / Math.min(r.w, r.h) + 0.01);
      }
    }
  });
  it('비율 모서리: 맞은편 꼭짓점이 고정된다', () => {
    const s = fitAspect(W, H, 1); // 500,0 3000×3000
    const r = dragRect(s, 'sw', 1000, -1000, W, H, 1); // 왼쪽 아래를 안쪽으로
    expect([r.x + r.w, r.y]).toEqual([3500, 0]);
    expect(r.w).toBe(r.h);
  });
  it('applyAspect: 가운데 유지, 넘치면 줄임', () => {
    const r = applyAspect({ x: 0, y: 0, w: 4000, h: 3000 }, 1, W, H);
    expect(r).toEqual({ x: 500, y: 0, w: 3000, h: 3000 });
  });
});

describe('회전·뒤집기', () => {
  const v0: View = { m: IDENTITY, W, H };
  it('시계 방향 90도: 크기가 바뀌고 왼쪽 위 점이 오른쪽 위로', () => {
    const v = applyOp(v0, 'cw');
    expect([v.W, v.H]).toEqual([3000, 4000]);
    expect(applyPoint(v.m, 0, 0)).toEqual([3000, 0]);
    expect(applyPoint(v.m, 4000, 0)).toEqual([3000, 4000]);
  });
  it('네 번 돌리기·두 번 뒤집기·cw 후 ccw는 제자리', () => {
    let v = v0;
    for (let i = 0; i < 4; i++) v = applyOp(v, 'cw');
    expect(v).toEqual(v0);
    expect(applyOp(applyOp(v0, 'flipH'), 'flipH')).toEqual(v0);
    expect(applyOp(applyOp(v0, 'cw'), 'ccw')).toEqual(v0);
    // 좌우 뒤집고 시계 90도 = 시계 90도 하고 상하 뒤집기
    expect(applyOp(applyOp(v0, 'flipH'), 'cw')).toEqual(applyOp(applyOp(v0, 'cw'), 'flipV'));
  });
  it('상자도 같이 돈다', () => {
    const r = { x: 100, y: 200, w: 300, h: 400 };
    expect(transformRect(r, v0, 'cw')).toEqual({ x: 3000 - 600, y: 100, w: 400, h: 300 });
    expect(transformRect(r, v0, 'flipH')).toEqual({ x: 4000 - 400, y: 200, w: 300, h: 400 });
  });
  it('내보내기 행렬: 상자의 왼쪽 위가 출력 (0,0), 오른쪽 아래가 (ow, oh)', () => {
    const v = applyOp(v0, 'cw');
    const r = { x: 100, y: 200, w: 300, h: 400 };
    const m = exportMatrix(v, r, 150, 200);
    // 보이는 이미지의 (100,200)은 원본의 어디인가: cw의 역 (x', y') = (TH − y, x) → 원본 (y', TH − x') = (200, 2900)
    expect(applyPoint(m, 200, 2900)).toEqual([0, 0]);
    expect(applyPoint(m, 600, 2600)).toEqual([150, 200]);
  });
});
