// 파일 형식 판별 (가벼운 함수만. 무거운 디코더를 불러오지 않고 쓸 수 있게 따로 둔다)

/** TIFF 파일인지 (MIME 형식이 비어 있는 경우가 있어서 확장자도 본다) */
export const isTiffFile = (f: { name: string; type: string }) => /^image\/tiff?$/i.test(f.type) || /\.tiff?$/i.test(f.name);

/** Dropzone accept용 TIFF 형식 목록 */
export const TIFF_ACCEPT = 'image/tiff,.tif,.tiff';

/** HEIC·HEIF 파일인지 (윈도에선 MIME 형식이 비어 있을 때가 많아 확장자도 본다) */
export const isHeicFile = (f: { name: string; type: string }) => /^image\/hei[cf](-sequence)?$/i.test(f.type) || /\.hei[cf]$/i.test(f.name);

/** Dropzone accept용 HEIC 형식 목록 */
export const HEIC_ACCEPT = 'image/heic,image/heif,.heic,.heif';

export type SniffedImage = 'heif' | 'avif' | 'jpeg' | 'png' | 'webp' | 'gif' | 'bmp' | 'unknown';

// ISO BMFF(ftyp) 브랜드: HEVC 계열은 libheif로, AVIF는 브라우저가 직접 연다
const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1']);
const AVIF_BRANDS = new Set(['avif', 'avis']);

/** 앞부분 바이트로 실제 형식 판별 (확장자가 .heic여도 속은 JPEG인 경우가 있다) */
export function sniffImage(b: Uint8Array): SniffedImage {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (ascii(0, 2) === 'BM') return 'bmp';
  if (b.length >= 16 && ascii(4, 8) === 'ftyp') {
    const size = Math.min(((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0, b.length);
    const brands = [ascii(8, 12)];
    for (let i = 16; i + 4 <= size; i += 4) brands.push(ascii(i, i + 4));
    // 주 브랜드를 먼저 본다 (avif 파일도 호환 브랜드에 mif1을 넣는다)
    if (AVIF_BRANDS.has(brands[0])) return 'avif';
    if (HEIF_BRANDS.has(brands[0])) return 'heif';
    if (brands.some((x) => AVIF_BRANDS.has(x))) return 'avif';
    if (brands.some((x) => HEIF_BRANDS.has(x))) return 'heif';
  }
  return 'unknown';
}
