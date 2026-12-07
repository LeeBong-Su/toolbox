// RGBA 픽셀 → PDF에 바로 넣을 수 있는 원시 래스터.
// 흑백 문서는 1비트, 회색조는 8비트 회색, 나머지는 RGB로 줄여서 용량과 처리 시간을 아낀다.

export interface RawImage {
  width: number;
  height: number;
  colorSpace: 'DeviceGray' | 'DeviceRGB';
  bitsPerComponent: 1 | 8;
  /** 압축 전 픽셀. 1비트는 행마다 바이트 경계로 채운다(PDF 규칙) */
  data: Uint8Array;
}

/**
 * 투명도는 흰 배경에 합성한다. 그다음 모든 픽셀이
 * - 검정(0)/흰색(255)뿐이면 1비트 회색 (1 = 흰색)
 * - R=G=B면 8비트 회색
 * - 아니면 8비트 RGB
 */
export function rgbaToRaw(rgba: Uint8Array, width: number, height: number): RawImage {
  const n = width * height;
  let gray = true;
  let bilevel = true;
  // 1차: 형식 판별 (알파 합성 포함)
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    let r = rgba[o], g = rgba[o + 1], b = rgba[o + 2];
    const a = rgba[o + 3];
    if (a !== 255) {
      r = Math.round((r * a + 255 * (255 - a)) / 255);
      g = Math.round((g * a + 255 * (255 - a)) / 255);
      b = Math.round((b * a + 255 * (255 - a)) / 255);
    }
    if (r !== g || g !== b) {
      gray = false;
      bilevel = false;
      break;
    }
    if (r !== 0 && r !== 255) bilevel = false;
  }

  const composite = (o: number, c: number) => {
    const a = rgba[o + 3];
    return a === 255 ? rgba[o + c] : Math.round((rgba[o + c] * a + 255 * (255 - a)) / 255);
  };

  if (bilevel) {
    const rowBytes = Math.ceil(width / 8);
    const data = new Uint8Array(rowBytes * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (composite((y * width + x) * 4, 0) === 255) data[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
    return { width, height, colorSpace: 'DeviceGray', bitsPerComponent: 1, data };
  }
  if (gray) {
    const data = new Uint8Array(n);
    for (let i = 0; i < n; i++) data[i] = composite(i * 4, 0);
    return { width, height, colorSpace: 'DeviceGray', bitsPerComponent: 8, data };
  }
  const data = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    data[i * 3] = composite(o, 0);
    data[i * 3 + 1] = composite(o, 1);
    data[i * 3 + 2] = composite(o, 2);
  }
  return { width, height, colorSpace: 'DeviceRGB', bitsPerComponent: 8, data };
}
