import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { crc32, inspectMeta, stripMeta } from '@/lib/imageMeta';

// 픽스처: Pillow로 만든 64×48 사진. EXIF(제조사·기종·촬영 시각·일련번호·작성자·GPS 서울), 방향,
// jpg는 progressive + ICC + XMP + 주석 + 사진 뒤 데이터 100바이트, png는 tEXt·iTXt(XMP), webp는 XMP·ICC
const load = (f: string) => new Uint8Array(readFileSync(`tests/fixtures/${f}`));
const SECRETS = ['iPhone', 'Hong Gildong', 'SN-7781234', 'Seoul', 'secret comment', 'TRAILER', '2026:12:01'];
const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1');

/** 이미지 데이터만 모으기 (메타데이터 제외) → 지운 뒤에도 바이트가 같아야 무손실 */
function imageData(b: Uint8Array, f: string): string {
  const s = latin1(b);
  if (f.endsWith('.png')) return [...s.matchAll(/IDAT/g)].map((m) => s.slice(m.index! + 4, m.index! + 4 + 64)).join('|') + s.length;
  if (f.endsWith('.webp')) return s.slice(s.indexOf('VP8 '), s.indexOf('VP8 ') + 200);
  return s.slice(s.indexOf('\xff\xdb')); // DQT부터 끝(EOI 앞)까지는 아래에서 비교
}

describe('메타데이터 찾기', () => {
  it('jpg: EXIF·GPS·XMP·주석·사진 뒤 데이터, 방향 6', () => {
    const r = inspectMeta(load('meta.jpg'));
    expect([r.format, r.orientation, r.hasGps, r.trailing]).toEqual(['jpeg', 6, true, 100]);
    expect(r.found).toEqual(expect.arrayContaining(['EXIF (촬영 정보·위치·썸네일)', 'XMP', '주석(COM)', '사진 뒤에 붙은 데이터']));
  });
  it('png·webp', () => {
    const p = inspectMeta(load('meta.png'));
    expect([p.orientation, p.hasGps]).toEqual([1, true]);
    expect(p.found).toEqual(expect.arrayContaining(['EXIF (촬영 정보·위치)', '텍스트 정보', '텍스트 정보·XMP']));
    const w = inspectMeta(load('meta.webp'));
    expect([w.orientation, w.hasGps]).toEqual([3, true]);
    expect(w.found).toEqual(['EXIF (촬영 정보·위치)', 'XMP']);
  });
  it('exifr이 우리가 꺼낸 TIFF 본문에서 GPS를 읽는다 (webp는 exifr이 직접 못 읽음)', async () => {
    const exifr = (await import('exifr')).default;
    for (const f of ['meta.jpg', 'meta.png', 'meta.webp']) {
      const t = await exifr.parse(inspectMeta(load(f)).exif!, { gps: true, exif: true, tiff: true });
      expect(t.latitude).toBeCloseTo(37 + 33 / 60 + 59.4 / 3600, 5);
      expect(t.longitude).toBeCloseTo(126 + 58 / 60 + 40.2 / 3600, 5);
      expect(t.Model).toBe('iPhone 15 Pro');
    }
  });
});

describe('지우기 (무손실)', () => {
  for (const f of ['meta.jpg', 'meta.png', 'meta.webp']) {
    it(`${f}: 개인 정보는 사라지고 방향은 남는다`, () => {
      const src = load(f);
      const before = inspectMeta(src);
      const out = stripMeta(src);
      const text = latin1(out.bytes);
      for (const s of SECRETS) expect(text).not.toContain(s);
      const after = inspectMeta(out.bytes);
      expect(after.hasGps).toBe(false);
      expect(after.orientation).toBe(before.orientation);
      expect(after.exif?.length ?? 0).toBe(before.orientation === 1 ? 0 : 26);
      expect(after.trailing).toBe(0);
      expect(out.bytes.length).toBeLessThan(src.length);
      // 두 번 지워도 같다
      expect(stripMeta(out.bytes).bytes).toEqual(out.bytes);
    });
    it(`${f}: 방향까지 지우면 EXIF가 하나도 없다`, () => {
      const out = stripMeta(load(f), { keepOrientation: false });
      const after = inspectMeta(out.bytes);
      expect([after.exif, after.found]).toEqual([null, []]);
    });
  }
  it('jpg 압축 데이터·양자화표·ICC는 바이트 그대로', () => {
    const src = load('meta.jpg');
    const out = stripMeta(src).bytes;
    const a = imageData(src, 'meta.jpg');
    const b = imageData(out, 'meta.jpg');
    expect(b).toBe(a.slice(0, a.length - 100)); // 사진 뒤 100바이트만 빠짐
    expect(latin1(out)).toContain('ICC_PROFILE');
  });
  it('png IDAT·webp VP8 데이터 그대로', () => {
    for (const f of ['meta.png', 'meta.webp']) {
      const src = load(f);
      expect(imageData(stripMeta(src, { keepOrientation: false }).bytes, f).replace(/\d+$/, '')).toBe(imageData(src, f).replace(/\d+$/, ''));
    }
  });
  it('PNG CRC32 (IEND = AE426082)', () => {
    expect(crc32(new TextEncoder().encode('IEND')).toString(16)).toBe('ae426082');
  });
  it('지원하지 않는 형식', () => {
    expect(() => stripMeta(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toThrow('JPG·PNG·WebP');
  });
});
