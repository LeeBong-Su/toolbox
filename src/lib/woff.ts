// WOFF 1.0 → TTF/OTF(sfnt). fontkit도 WOFF를 열 수 있지만 순수 JS inflate라 1MB 글꼴에 수백 ms가 걸려서,
// fflate로 한 번 풀어 두고 재사용한다.
import { unzlibSync } from 'fflate';

export function woffToSfnt(woff: Uint8Array): Uint8Array {
  const dv = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  if (dv.getUint32(0) !== 0x774f4646) throw new Error('WOFF 글꼴이 아니에요'); // 'wOFF'
  const flavor = dv.getUint32(4);
  const numTables = dv.getUint16(12);
  const tables = Array.from({ length: numTables }, (_, i) => {
    const o = 44 + i * 20;
    return { tag: dv.getUint32(o), offset: dv.getUint32(o + 4), compLength: dv.getUint32(o + 8), origLength: dv.getUint32(o + 12), checksum: dv.getUint32(o + 16) };
  });
  const datas = tables.map((t) => {
    const raw = woff.subarray(t.offset, t.offset + t.compLength);
    const data = t.compLength < t.origLength ? unzlibSync(raw) : raw;
    if (data.length !== t.origLength) throw new Error('WOFF 표 길이가 맞지 않아요');
    return data;
  });
  const pad4 = (n: number) => (n + 3) & ~3;
  const headerSize = 12 + numTables * 16;
  const total = headerSize + datas.reduce((s, d) => s + pad4(d.length), 0);
  const out = new Uint8Array(total);
  const ov = new DataView(out.buffer);
  const entrySelector = Math.floor(Math.log2(numTables));
  const searchRange = 2 ** entrySelector * 16;
  ov.setUint32(0, flavor);
  ov.setUint16(4, numTables);
  ov.setUint16(6, searchRange);
  ov.setUint16(8, entrySelector);
  ov.setUint16(10, numTables * 16 - searchRange);
  let offset = headerSize;
  tables.forEach((t, i) => {
    const r = 12 + i * 16;
    ov.setUint32(r, t.tag);
    ov.setUint32(r + 4, t.checksum);
    ov.setUint32(r + 8, offset);
    ov.setUint32(r + 12, t.origLength);
    out.set(datas[i], offset);
    offset += pad4(datas[i].length);
  });
  return out;
}
