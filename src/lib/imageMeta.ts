// 사진 메타데이터(EXIF·GPS·XMP·IPTC·주석)를 무손실로 지운다.
// 다시 인코딩하지 않고 JPEG 세그먼트·PNG 청크·WebP 청크만 걸러서, 이미지 데이터는 1바이트도 바뀌지 않는다.
// DOM 없음 (테스트·워커 공용)

export type MetaFormat = 'jpeg' | 'png' | 'webp';

export interface MetaReport {
  format: MetaFormat;
  /** EXIF의 TIFF 본문 (exifr에 넘겨 해석) */
  exif: Uint8Array | null;
  /** 1~8, 정보 없으면 1 */
  orientation: number;
  hasGps: boolean;
  /** 지울 대상 (사람이 읽는 이름) */
  found: string[];
  /** 이미지 끝(EOI) 뒤에 붙은 바이트 수: 움직이는 사진 영상, 부가 이미지 등 */
  trailing: number;
}

export interface StripResult {
  bytes: Uint8Array;
  removed: string[];
  /** 방향 정보만 담은 최소 EXIF를 다시 넣었는지 */
  keptOrientation: boolean;
}

const ascii = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));
const startsWith = (b: Uint8Array, at: number, s: string) => ascii(b, at, s.length) === s;

export function detectFormat(b: Uint8Array): MetaFormat | null {
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg';
  if (b.length > 8 && b[0] === 0x89 && startsWith(b, 1, 'PNG')) return 'png';
  if (b.length > 12 && startsWith(b, 0, 'RIFF') && startsWith(b, 8, 'WEBP')) return 'webp';
  return null;
}

// ── TIFF(EXIF 본문) 훑기: 방향, GPS 포인터 ──
export function readTiffBasics(t: Uint8Array): { orientation: number; hasGps: boolean } {
  const res = { orientation: 1, hasGps: false };
  if (t.length < 8) return res;
  const le = t[0] === 0x49; // 'II'
  if (!le && t[0] !== 0x4d) return res;
  const dv = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const u16 = (o: number) => dv.getUint16(o, le);
  const u32 = (o: number) => dv.getUint32(o, le);
  const ifd = u32(4);
  if (ifd + 2 > t.length) return res;
  const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > t.length) break;
    const tag = u16(e);
    if (tag === 0x0112) {
      const v = u16(e + 8);
      if (v >= 1 && v <= 8) res.orientation = v;
    } else if (tag === 0x8825) {
      // GPS IFD 포인터: 가리키는 IFD에 항목이 하나라도 있으면 위치 정보가 있다고 본다
      const p = u32(e + 8);
      res.hasGps = p + 2 <= t.length && u16(p) > 0;
    }
  }
  return res;
}

/** 방향(Orientation) 태그 하나만 담은 TIFF 본문 (빅엔디언, 26바이트) */
export function minimalTiff(orientation: number): Uint8Array {
  return Uint8Array.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);
}

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

// ── JPEG ──
interface JpegSeg {
  marker: number;
  start: number;
  end: number;
  /** APPn 식별자 (Exif, ICC_PROFILE 등) */
  id?: string;
}

/** SOI부터 EOI까지 세그먼트로 나눈다. SOS 뒤 압축 데이터는 다음 마커까지 한 덩어리로 */
function jpegSegments(b: Uint8Array): { segs: JpegSeg[]; eoiEnd: number } {
  const segs: JpegSeg[] = [{ marker: 0xd8, start: 0, end: 2 }];
  let i = 2;
  const n = b.length;
  while (i < n) {
    if (b[i] !== 0xff) throw new Error(`JPEG 구조가 깨졌어요 (${i}바이트 위치)`);
    while (b[i + 1] === 0xff) i++; // 채움 바이트
    const m = b[i + 1];
    if (m === 0xd9) {
      segs.push({ marker: m, start: i, end: i + 2 });
      return { segs, eoiEnd: i + 2 };
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      segs.push({ marker: m, start: i, end: i + 2 });
      i += 2;
      continue;
    }
    if (i + 4 > n) break;
    const len = (b[i + 2] << 8) | b[i + 3];
    const end = i + 2 + len;
    if (end > n) throw new Error('JPEG 세그먼트 길이가 파일보다 길어요');
    const seg: JpegSeg = { marker: m, start: i, end };
    if (m >= 0xe0 && m <= 0xef) seg.id = ascii(b, i + 4, Math.min(32, len - 2)).split('\0')[0];
    segs.push(seg);
    i = end;
    if (m === 0xda) {
      // 압축 데이터: FF00(바이트 채움)과 RSTn은 데이터의 일부, 그 밖의 FFxx가 나오면 끝
      let j = i;
      while (j < n) {
        if (b[j] === 0xff) {
          const nx = b[j + 1];
          if (nx === 0x00 || (nx >= 0xd0 && nx <= 0xd7)) {
            j += 2;
            continue;
          }
          if (nx !== 0xff) break;
        }
        j++;
      }
      segs.push({ marker: -1, start: i, end: j }); // 압축 데이터
      i = j;
    }
  }
  return { segs, eoiEnd: n }; // EOI가 없는(잘린) 파일
}

type Verdict = { keep: true } | { keep: false; label: string };

function judgeJpeg(s: JpegSeg): Verdict {
  const m = s.marker;
  if (m === 0xe1) {
    if (s.id === 'Exif') return { keep: false, label: 'EXIF (촬영 정보·위치·썸네일)' };
    if (s.id?.startsWith('http://ns.adobe.com/x')) return { keep: false, label: 'XMP' };
    return { keep: false, label: `APP1 ${s.id ?? ''}`.trim() };
  }
  if (m === 0xe2) {
    if (s.id === 'ICC_PROFILE') return { keep: true }; // 색 프로파일: 지우면 색이 바뀔 수 있다
    if (s.id === 'MPF') return { keep: false, label: 'MPF (부가 이미지 목록)' };
    return { keep: false, label: `APP2 ${s.id ?? ''}`.trim() };
  }
  if (m === 0xe0 || m === 0xee) return { keep: true }; // JFIF(해상도), Adobe(색 변환: CMYK 해석에 필요)
  if (m === 0xed) return { keep: false, label: 'IPTC·Photoshop 정보' };
  if (m >= 0xe3 && m <= 0xef) return { keep: false, label: `APP${m - 0xe0} ${s.id ?? ''}`.trim() };
  if (m === 0xfe) return { keep: false, label: '주석(COM)' };
  return { keep: true };
}

function inspectJpeg(b: Uint8Array): MetaReport {
  const { segs, eoiEnd } = jpegSegments(b);
  const found = new Set<string>();
  let exif: Uint8Array | null = null;
  for (const s of segs) {
    const v = judgeJpeg(s);
    if (!v.keep) found.add(v.label);
    if (s.marker === 0xe1 && s.id === 'Exif' && !exif) exif = b.subarray(s.start + 10, s.end);
  }
  const trailing = b.length - eoiEnd;
  if (trailing > 0) found.add('사진 뒤에 붙은 데이터');
  const basics = exif ? readTiffBasics(exif) : { orientation: 1, hasGps: false };
  return { format: 'jpeg', exif, ...basics, found: [...found], trailing };
}

function stripJpeg(b: Uint8Array, keepOrientation: boolean): StripResult {
  const rep = inspectJpeg(b);
  const { segs, eoiEnd } = jpegSegments(b);
  const parts: Uint8Array[] = [];
  const removed = new Set<string>();
  let inserted = false;
  const wantOrientation = keepOrientation && rep.orientation !== 1;
  const app1 = () => {
    const t = minimalTiff(rep.orientation);
    const len = 2 + 6 + t.length;
    return concat([Uint8Array.from([0xff, 0xe1, len >> 8, len & 0xff]), new TextEncoder().encode('Exif\0\0'), t]);
  };
  for (const s of segs) {
    const v = judgeJpeg(s);
    if (v.keep) parts.push(b.subarray(s.start, s.end));
    else removed.add(v.label);
    // 방향 정보는 SOI(+JFIF) 바로 뒤에 넣는다
    if (wantOrientation && !inserted && (s.marker === 0xd8 ? segs[1]?.marker !== 0xe0 : s.marker === 0xe0)) {
      parts.push(app1());
      inserted = true;
    }
  }
  if (b.length > eoiEnd) removed.add(`사진 뒤에 붙은 데이터 (${(b.length - eoiEnd).toLocaleString()}바이트)`);
  return { bytes: concat(parts), removed: [...removed], keptOrientation: inserted };
}

// ── PNG ──
const PNG_DROP: Record<string, string> = { eXIf: 'EXIF (촬영 정보·위치)', tEXt: '텍스트 정보', zTXt: '텍스트 정보', iTXt: '텍스트 정보·XMP', tIME: '수정 시각' };

function pngChunks(b: Uint8Array) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const chunks: { type: string; start: number; end: number; data: Uint8Array }[] = [];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = dv.getUint32(i);
    const type = ascii(b, i + 4, 4);
    const end = i + 12 + len;
    if (end > b.length) throw new Error('PNG 청크 길이가 파일보다 길어요');
    chunks.push({ type, start: i, end, data: b.subarray(i + 8, i + 8 + len) });
    i = end;
    if (type === 'IEND') break;
  }
  return { chunks, end: i };
}

let crcTable: Uint32Array | null = null;
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const x of data) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function inspectPng(b: Uint8Array): MetaReport {
  const { chunks, end } = pngChunks(b);
  const found = new Set<string>();
  let exif: Uint8Array | null = null;
  for (const c of chunks) {
    if (c.type in PNG_DROP) found.add(PNG_DROP[c.type]);
    if (c.type === 'eXIf' && !exif) exif = c.data;
  }
  const trailing = b.length - end;
  if (trailing > 0) found.add('파일 뒤에 붙은 데이터');
  return { format: 'png', exif, ...(exif ? readTiffBasics(exif) : { orientation: 1, hasGps: false }), found: [...found], trailing };
}

function stripPng(b: Uint8Array, keepOrientation: boolean): StripResult {
  const rep = inspectPng(b);
  const { chunks, end } = pngChunks(b);
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  const removed = new Set<string>();
  let inserted = false;
  for (const c of chunks) {
    if (c.type === 'IDAT' && !inserted && keepOrientation && rep.orientation !== 1) {
      parts.push(pngChunk('eXIf', minimalTiff(rep.orientation))); // 브라우저는 IDAT 앞의 eXIf만 본다
      inserted = true;
    }
    if (c.type in PNG_DROP) removed.add(PNG_DROP[c.type]);
    else parts.push(b.subarray(c.start, c.end));
  }
  if (b.length > end) removed.add(`파일 뒤에 붙은 데이터 (${(b.length - end).toLocaleString()}바이트)`);
  return { bytes: concat(parts), removed: [...removed], keptOrientation: inserted };
}

// ── WebP ──
function webpChunks(b: Uint8Array) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const riffEnd = Math.min(b.length, 8 + dv.getUint32(4, true));
  const chunks: { type: string; start: number; end: number; data: Uint8Array }[] = [];
  let i = 12;
  while (i + 8 <= riffEnd) {
    const type = ascii(b, i, 4);
    const len = dv.getUint32(i + 4, true);
    const end = Math.min(riffEnd, i + 8 + len + (len & 1)); // 홀수 길이는 1바이트 채움
    chunks.push({ type, start: i, end, data: b.subarray(i + 8, i + 8 + len) });
    i = end;
  }
  return { chunks, riffEnd };
}

/** WebP EXIF 청크는 TIFF 본문으로 시작하지만 'Exif\0\0'을 붙여 쓰는 프로그램도 있다 */
const webpTiff = (d: Uint8Array) => (startsWith(d, 0, 'Exif\0\0') ? d.subarray(6) : d);

function inspectWebp(b: Uint8Array): MetaReport {
  const { chunks, riffEnd } = webpChunks(b);
  const found = new Set<string>();
  let exif: Uint8Array | null = null;
  for (const c of chunks) {
    if (c.type === 'EXIF') {
      found.add('EXIF (촬영 정보·위치)');
      exif ??= webpTiff(c.data);
    }
    if (c.type === 'XMP ') found.add('XMP');
  }
  const trailing = b.length - riffEnd;
  if (trailing > 0) found.add('파일 뒤에 붙은 데이터');
  return { format: 'webp', exif, ...(exif ? readTiffBasics(exif) : { orientation: 1, hasGps: false }), found: [...found], trailing };
}

function stripWebp(b: Uint8Array, keepOrientation: boolean): StripResult {
  const rep = inspectWebp(b);
  const { chunks, riffEnd } = webpChunks(b);
  const removed = new Set<string>();
  const parts: Uint8Array[] = [];
  let vp8x: Uint8Array | null = null;
  for (const c of chunks) {
    if (c.type === 'EXIF') removed.add('EXIF (촬영 정보·위치)');
    else if (c.type === 'XMP ') removed.add('XMP');
    else {
      const copy = b.slice(c.start, c.end);
      if (c.type === 'VP8X') vp8x = copy;
      parts.push(copy);
    }
  }
  let inserted = false;
  if (vp8x) {
    vp8x[8] &= ~(0x08 | 0x04); // EXIF·XMP 플래그 끄기
    if (keepOrientation && rep.orientation !== 1) {
      const t = minimalTiff(rep.orientation);
      const head = new Uint8Array(8);
      head.set(new TextEncoder().encode('EXIF'));
      new DataView(head.buffer).setUint32(4, t.length, true);
      parts.push(head, t); // 26바이트(짝수)라 채움 없음
      vp8x[8] |= 0x08;
      inserted = true;
    }
  }
  const body = concat(parts);
  const header = new Uint8Array(12);
  header.set(new TextEncoder().encode('RIFF'));
  new DataView(header.buffer).setUint32(4, 4 + body.length, true);
  header.set(new TextEncoder().encode('WEBP'), 8);
  if (b.length > riffEnd) removed.add(`파일 뒤에 붙은 데이터 (${(b.length - riffEnd).toLocaleString()}바이트)`);
  return { bytes: concat([header, body]), removed: [...removed], keptOrientation: inserted };
}

// ── 공개 함수 ──
export function inspectMeta(b: Uint8Array): MetaReport {
  const f = detectFormat(b);
  if (f === 'jpeg') return inspectJpeg(b);
  if (f === 'png') return inspectPng(b);
  if (f === 'webp') return inspectWebp(b);
  throw new Error('JPG·PNG·WebP만 지원해요');
}

export function stripMeta(b: Uint8Array, opt: { keepOrientation?: boolean } = {}): StripResult {
  const keep = opt.keepOrientation ?? true;
  const f = detectFormat(b);
  if (f === 'jpeg') return stripJpeg(b, keep);
  if (f === 'png') return stripPng(b, keep);
  if (f === 'webp') return stripWebp(b, keep);
  throw new Error('JPG·PNG·WebP만 지원해요');
}

export const ORIENTATION_LABEL: Record<number, string> = {
  1: '그대로',
  2: '좌우 뒤집기',
  3: '180도 회전',
  4: '상하 뒤집기',
  5: '좌우 뒤집고 반시계 90도',
  6: '시계 방향 90도',
  7: '좌우 뒤집고 시계 90도',
  8: '반시계 방향 90도',
};
