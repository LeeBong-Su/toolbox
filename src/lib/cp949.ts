// CP949(확장 완성형) ↔ 유니코드 변환표. EUC-KR(KS X 1001 완성형)은 그 부분집합이다.
//
// 브라우저의 TextDecoder('euc-kr')는 WHATWG 표준대로 CP949 전체를 풀지만, node(ICU)의 'euc-kr'은
// KS X 1001만 알아서 0x81 0x41을 U+0081 U+0041로 푼다. 환경마다 결과가 다르지 않게
//   - KS X 1001 영역(첫 바이트·둘째 바이트 모두 0xA1~0xFE)만 TextDecoder로 읽고
//   - 나머지 확장 한글 8,822자는 규칙으로 채운다: KS X 1001에 없는 한글 음절을 유니코드 순서대로
//     0x8141부터 (첫 바이트 0x81~0xA0은 둘째 바이트 0x41~0x5A·0x61~0x7A·0x81~0xFE,
//     0xA1~0xC6은 0x41~0x5A·0x61~0x7A·0x81~0xA0) 차례로 놓는다. 마지막은 0xC652.
// 브라우저(Chrome)에서 이 표가 TextDecoder('euc-kr')와 0x8141~0xFEFE 모든 조합(17,048자리)에서 같은지 검증했다.

interface Cp949Table {
  /** 코드 포인트 → 2바이트 값 (lead << 8 | trail) */
  enc: Map<number, number>;
  /** 2바이트 값 → 코드 포인트 */
  dec: Map<number, number>;
}

let table: Cp949Table | null = null;

const isTrailExt = (lead: number, t: number) =>
  (t >= 0x41 && t <= 0x5a) || (t >= 0x61 && t <= 0x7a) || (t >= 0x81 && t <= (lead <= 0xa0 ? 0xfe : 0xa0));

/** 확장 한글이 들어가는 자리 (0x8141 ~ 0xC6xx, 순서대로) */
function* extensionSlots(): Generator<number> {
  for (let lead = 0x81; lead <= 0xc6; lead++) {
    for (let t = 0x41; t <= 0xfe; t++) if (isTrailExt(lead, t)) yield (lead << 8) | t;
  }
}

function build(): Cp949Table {
  const enc = new Map<number, number>();
  const dec = new Map<number, number>();
  // KS X 1001: 쌍마다 줄바꿈을 끼워 한 번에 푼다. 없는 자리는 U+FFFD가 나온다
  const pairs: number[] = [];
  const buf: number[] = [];
  for (let lead = 0xa1; lead <= 0xfe; lead++) {
    for (let t = 0xa1; t <= 0xfe; t++) {
      pairs.push((lead << 8) | t);
      buf.push(lead, t, 0x0a);
    }
  }
  const parts = new TextDecoder('euc-kr').decode(new Uint8Array(buf)).split('\n');
  pairs.forEach((code, i) => {
    const s = parts[i];
    if (!s || s === '\ufffd') return;
    const cps = [...s];
    if (cps.length !== 1) return;
    const cp = cps[0].codePointAt(0)!;
    // node(ICU)는 KS X 1001의 사용자 정의 영역(0xC9, 0xFE 줄)을 사용자 정의 문자(U+E000~)로 옮기지만 브라우저는 비워 둔다
    if (cp >= 0xe000 && cp <= 0xf8ff) return;
    dec.set(code, cp);
    if (!enc.has(cp)) enc.set(cp, code);
  });
  // 브라우저(WHATWG)에는 있고 node(ICU)에는 없는 두 자리: 유로(€)와 ®. 환경마다 같게 직접 넣는다
  for (const [code, cp] of [[0xa2e6, 0x20ac], [0xa2e7, 0xae]]) {
    dec.set(code, cp);
    if (!enc.has(cp)) enc.set(cp, code);
  }
  // 확장 한글
  const slots = extensionSlots();
  for (let cp = 0xac00; cp <= 0xd7a3; cp++) {
    if (enc.has(cp)) continue;
    const { value, done } = slots.next();
    if (done) break;
    enc.set(cp, value);
    dec.set(value, cp);
  }
  return { enc, dec };
}

const get = () => (table ??= build());

export type KoreanCharset = 'ascii' | 'euc-kr' | 'cp949' | 'none';

/** 글자 하나가 어디까지 표현되는지: ASCII / EUC-KR(KS X 1001) / CP949 확장 / 표현 못 함 */
export function koreanCharsetOf(cp: number): KoreanCharset {
  if (cp < 0x80) return 'ascii';
  const code = get().enc.get(cp);
  if (code === undefined) return 'none';
  return code >> 8 >= 0xa1 && (code & 0xff) >= 0xa1 ? 'euc-kr' : 'cp949';
}

/** CP949 바이트 (글자 하나). 표현할 수 없으면 null */
export function cp949BytesOf(cp: number): number[] | null {
  if (cp < 0x80) return [cp];
  const code = get().enc.get(cp);
  return code === undefined ? null : [code >> 8, code & 0xff];
}

/** 문자열 → CP949 바이트. 표현할 수 없는 글자가 있으면 null */
export function encodeCp949(s: string): Uint8Array | null {
  const out: number[] = [];
  for (const ch of s) {
    const b = cp949BytesOf(ch.codePointAt(0)!);
    if (!b) return null;
    out.push(...b);
  }
  return new Uint8Array(out);
}

/** CP949 바이트 → 문자열. 풀 수 없는 바이트가 있으면 null (fatal) */
export function decodeCp949(bytes: Uint8Array): string | null {
  const { dec } = get();
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0x80) {
      out += String.fromCharCode(b);
      continue;
    }
    if (b < 0x81 || b > 0xfe || i + 1 >= bytes.length) return null;
    const cp = dec.get((b << 8) | bytes[i + 1]);
    if (cp === undefined) return null;
    out += String.fromCodePoint(cp);
    i++;
  }
  return out;
}

/** 검증용: 표 전체 (2바이트 값 → 코드 포인트) */
export const cp949DecodeTable = () => get().dec;
