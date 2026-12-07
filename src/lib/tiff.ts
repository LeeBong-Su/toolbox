// TIFF 디코딩 (UTIF.js). Chrome·Edge·Firefox는 TIFF를 직접 못 그려서 픽셀을 풀어 RGBA로 만든다.
// 지원 압축: 무압축, CCITT G3/G4(팩스), LZW, PackBits, Deflate, JPEG(구형·신형)
// 읽기(readTiff)와 픽셀 디코딩(decodeTiffPage)은 브라우저 없이도 돌아서 tests/tiff.test.ts로 검증한다.
import UTIF from 'utif2';
import { rgbaToRaw, type RawImage } from './raster';

type IFD = UTIF.IFD;

export interface TiffPage {
  /** 0부터 시작하는 쪽 번호 */
  index: number;
  width: number;
  height: number;
  /** 가로·세로 해상도. 팩스는 204×98처럼 다를 수 있다 */
  xDpi: number;
  yDpi: number;
  /** 파일에 해상도 정보가 없거나 비정상이라 기본값을 쓴 경우 */
  dpiAssumed: boolean;
  compression: string;
}

export interface TiffFile {
  pages: TiffPage[];
  /** decodeTiffPage에 넘길 원본 IFD (pages와 같은 순서) */
  ifds: IFD[];
  buffer: ArrayBuffer;
}

/** 해상도 정보가 없을 때 쓰는 값 (다른 이미지 → PDF 변환과 같은 96dpi) */
export const DEFAULT_DPI = 96;
/** 브라우저 canvas 한계를 넘지 않도록 막는 픽셀 수 상한 (약 1억 화소) */
export const MAX_PIXELS = 100_000_000;

const COMPRESSION: Record<number, string> = {
  1: '무압축',
  2: 'CCITT RLE',
  3: 'CCITT G3',
  4: 'CCITT G4',
  5: 'LZW',
  6: 'JPEG(구형)',
  7: 'JPEG',
  8: 'Deflate',
  32773: 'PackBits',
  32946: 'Deflate',
};

export { isTiffFile } from './fileTypes';

/** 파일 앞 4바이트로 TIFF 여부 확인. BigTIFF는 따로 알려 준다 */
export function sniffTiff(bytes: Uint8Array): 'tiff' | 'bigtiff' | null {
  if (bytes.length < 8) return null;
  const le = bytes[0] === 0x49 && bytes[1] === 0x49; // II
  const be = bytes[0] === 0x4d && bytes[1] === 0x4d; // MM
  if (!le && !be) return null;
  const magic = le ? bytes[2] | (bytes[3] << 8) : (bytes[2] << 8) | bytes[3];
  if (magic === 42) return 'tiff';
  if (magic === 43) return 'bigtiff';
  return null;
}

const tagNum = (ifd: IFD, tag: number): number | undefined => {
  const v = ifd[`t${tag}`] as unknown;
  return Array.isArray(v) && typeof v[0] === 'number' ? v[0] : undefined;
};

/** RATIONAL 태그([분자, 분모]) → 숫자 */
const tagRational = (ifd: IFD, tag: number): number | undefined => {
  const v = ifd[`t${tag}`] as unknown;
  if (!Array.isArray(v) || !Array.isArray(v[0])) return undefined;
  const [n, d] = v[0] as [number, number];
  return d ? n / d : undefined;
};

/** 해상도 태그(282/283/296) → dpi. 단위가 없거나 값이 이상하면 null */
export function readDpi(ifd: IFD): { x: number; y: number } | null {
  const unit = tagNum(ifd, 296) ?? 2; // 1: 단위 없음, 2: inch(기본), 3: cm
  const x = tagRational(ifd, 282);
  const y = tagRational(ifd, 283) ?? x;
  if (unit === 1 || !x || !y) return null;
  const f = unit === 3 ? 2.54 : 1;
  const xd = x * f;
  const yd = y * f;
  // 1dpi처럼 의미 없는 값을 넣는 프로그램이 있어서 상식적인 범위만 인정한다
  if (xd < 20 || yd < 20 || xd > 10_000 || yd > 10_000) return null;
  return { x: Math.round(xd * 100) / 100, y: Math.round(yd * 100) / 100 };
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? (bytes.buffer as ArrayBuffer)
    : (bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
}

/** TIFF 구조만 읽는다 (픽셀은 아직 안 풂). 여러 쪽 TIFF면 쪽마다 하나씩 */
export function readTiff(bytes: Uint8Array): TiffFile {
  const kind = sniffTiff(bytes);
  if (kind === 'bigtiff') throw new Error('BigTIFF(4GB 이상용 형식)는 아직 지원하지 않아요');
  if (kind !== 'tiff') throw new Error('TIFF 파일이 아니에요');
  const buffer = toArrayBuffer(bytes);
  let all: IFD[];
  try {
    all = UTIF.decode(buffer);
  } catch (e) {
    throw new Error(`TIFF 구조를 읽지 못했어요 (${e instanceof Error ? e.message : String(e)})`);
  }
  // 이미지가 있는 IFD만, 축소판(NewSubfileType bit0 = 1)은 뺀다
  const ifds = all.filter((ifd) => tagNum(ifd, 256) && tagNum(ifd, 257) && !((tagNum(ifd, 254) ?? 0) & 1));
  if (ifds.length === 0) throw new Error('TIFF 안에 이미지가 없어요');
  const pages = ifds.map((ifd, index): TiffPage => {
    const dpi = readDpi(ifd);
    const cmp = tagNum(ifd, 259) ?? 1;
    return {
      index,
      width: tagNum(ifd, 256)!,
      height: tagNum(ifd, 257)!,
      xDpi: dpi?.x ?? DEFAULT_DPI,
      yDpi: dpi?.y ?? DEFAULT_DPI,
      dpiAssumed: !dpi,
      compression: COMPRESSION[cmp] ?? `압축 ${cmp}`,
    };
  });
  return { pages, ifds, buffer };
}

/** 한 쪽의 픽셀을 RGBA(쪽당 width*height*4 바이트)로 푼다 */
export function decodeTiffPage(tiff: TiffFile, index: number): Uint8Array {
  const page = tiff.pages[index];
  if (page.width * page.height > MAX_PIXELS) {
    throw new Error(`${index + 1}쪽이 너무 커요 (${page.width}×${page.height}). 1억 화소까지 지원해요`);
  }
  const ifd = tiff.ifds[index];
  try {
    UTIF.decodeImage(tiff.buffer, ifd);
    const rgba = UTIF.toRGBA8(ifd);
    if (rgba.length < page.width * page.height * 4) throw new Error('디코딩 결과 크기가 맞지 않아요');
    return rgba;
  } catch (e) {
    throw new Error(`${index + 1}쪽(${page.compression})을 풀지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    // 압축 해제된 원본 데이터는 크니까 바로 놓아 준다
    delete (ifd as Partial<IFD>).data;
  }
}

/**
 * 가로·세로 해상도가 다른 TIFF(팩스 204×98dpi 등)를 정사각 픽셀로 늘렸을 때의 크기.
 * 그대로 그리면 위아래로 납작해 보여서, 해상도가 낮은 쪽을 높은 쪽에 맞춰 늘린다.
 */
export function squarePixelSize(p: Pick<TiffPage, 'width' | 'height' | 'xDpi' | 'yDpi'>): { width: number; height: number; dpi: number } {
  if (p.xDpi === p.yDpi) return { width: p.width, height: p.height, dpi: p.xDpi };
  if (p.xDpi > p.yDpi) return { width: p.width, height: Math.round((p.height * p.xDpi) / p.yDpi), dpi: p.xDpi };
  return { width: Math.round((p.width * p.yDpi) / p.xDpi), height: p.height, dpi: p.yDpi };
}

/** 한 쪽을 PDF용 원시 래스터로 (흑백이면 1비트) + 해상도 기준 실제 크기(pt) */
export function tiffPageToRaw(tiff: TiffFile, index: number): { raw: RawImage; widthPt: number; heightPt: number } {
  const p = tiff.pages[index];
  const raw = rgbaToRaw(decodeTiffPage(tiff, index), p.width, p.height);
  return { raw, widthPt: (p.width / p.xDpi) * 72, heightPt: (p.height / p.yDpi) * 72 };
}

/** 브라우저 전용: 한 쪽을 canvas에 그린다 (정사각 픽셀로 보정, JPG용 흰 배경 선택) */
export function renderTiffPage(tiff: TiffFile, index: number, opt: { whiteBackground?: boolean } = {}): HTMLCanvasElement {
  const page = tiff.pages[index];
  const rgba = decodeTiffPage(tiff, index);
  const src = document.createElement('canvas');
  src.width = page.width;
  src.height = page.height;
  const pixels = new Uint8ClampedArray(rgba.buffer as ArrayBuffer, rgba.byteOffset, page.width * page.height * 4);
  src.getContext('2d')!.putImageData(new ImageData(pixels, page.width, page.height), 0, 0);

  const { width, height } = squarePixelSize(page);
  if (width === page.width && height === page.height && !opt.whiteBackground) return src;

  const dst = document.createElement('canvas');
  dst.width = width;
  dst.height = height;
  const ctx = dst.getContext('2d')!;
  if (opt.whiteBackground) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, width, height);
  src.width = 0; // 메모리 해제
  src.height = 0;
  return dst;
}
