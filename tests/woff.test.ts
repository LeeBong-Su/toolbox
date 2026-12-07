import { readFileSync } from 'node:fs';
import fontkit from '@pdf-lib/fontkit';
import { describe, expect, it } from 'vitest';
import { woffToSfnt } from '@/lib/woff';

describe('WOFF → TTF', () => {
  const woff = new Uint8Array(readFileSync('public/fonts/ToolboxKR-SemiBold.woff'));
  it('풀어도 같은 글꼴 (글리프 수·한글 글리프·이름)', () => {
    const ttf = woffToSfnt(woff);
    expect(Array.from(ttf.subarray(0, 4))).toEqual([0, 1, 0, 0]); // TrueType
    const a = fontkit.create(woff as unknown as Buffer);
    const b = fontkit.create(ttf as unknown as Buffer);
    expect(b.numGlyphs).toBe(a.numGlyphs);
    expect(b.postscriptName).toBe('ToolboxKR-SemiBold');
    expect(b.glyphsForString('대외비').map((g) => g.id)).toEqual(a.glyphsForString('대외비').map((g) => g.id));
    expect(b.glyphsForString('뷁').every((g) => g.id !== 0)).toBe(true); // 드문 한글도 있음
  });
  it('WOFF가 아니면 에러', () => {
    expect(() => woffToSfnt(new Uint8Array(64))).toThrow(/WOFF/);
  });
});
