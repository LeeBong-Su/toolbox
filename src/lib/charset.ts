// 문자 인코딩 검사·깨진 한글 복구 (순수 함수)
import { cp949BytesOf, decodeCp949, encodeCp949, koreanCharsetOf, type KoreanCharset } from './cp949';
import { textStats } from './text';

// ── cp1252 (= MySQL latin1) ──────────────────────────────────
// MySQL 문서: MySQL의 latin1은 Windows cp1252와 같고, cp1252에 없는 0x81·0x8D·0x8F·0x90·0x9D는 U+0081처럼 그대로 옮긴다.
// 0x80~0x9F 자리의 글자 (나머지 0x00~0x7F·0xA0~0xFF는 바이트 값 = 코드 포인트)
const CP1252_HIGH = [
  0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f,
  0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178,
];
const CP1252_REV = new Map(CP1252_HIGH.map((cp, i) => [cp, 0x80 + i]));

/** cp1252 바이트 하나 → 글자 */
export const cp1252Char = (b: number) => String.fromCodePoint(b >= 0x80 && b <= 0x9f ? CP1252_HIGH[b - 0x80] : b);

/** 문자열을 cp1252(latin1)로 읽혔던 바이트로 되돌린다. 0x80~0x9F 자리는 cp1252 글자와 C1 제어문자(ISO 8859-1로 읽힌 경우) 둘 다 받는다 */
export function toLatin1Bytes(s: string): Uint8Array | null {
  const out: number[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp <= 0xff) out.push(cp);
    else {
      const b = CP1252_REV.get(cp);
      if (b === undefined) return null;
      out.push(b);
    }
  }
  return new Uint8Array(out);
}

export const fromLatin1Bytes = (bytes: Uint8Array) => Array.from(bytes, cp1252Char).join('');

export function decodeUtf8(bytes: Uint8Array, fatal = true): string | null {
  try {
    return new TextDecoder('utf-8', { fatal }).decode(bytes);
  } catch {
    return null;
  }
}

// ── 글자 분류 ───────────────────────────────────────────────

/** 보이지 않거나 공백처럼 보이는 글자 이름 */
const SPECIAL_NAMES: Record<number, string> = {
  0x09: '탭',
  0x0a: '줄바꿈(LF)',
  0x0d: '줄바꿈(CR)',
  0xa0: '줄 바꿈 없는 공백(NBSP)',
  0xad: '소프트 하이픈',
  0x115f: '한글 초성 채움',
  0x1160: '한글 중성 채움',
  0x180e: '몽골어 모음 구분',
  0x200b: '폭 없는 공백(ZWSP)',
  0x200c: '폭 없는 비결합자(ZWNJ)',
  0x200d: '폭 없는 결합자(ZWJ)',
  0x200e: '왼쪽→오른쪽 표시(LRM)',
  0x200f: '오른쪽→왼쪽 표시(RLM)',
  0x2028: '줄 구분자',
  0x2029: '문단 구분자',
  0x202f: '좁은 NBSP',
  0x205f: '수학 공백',
  0x2060: '단어 결합자(WJ)',
  0x3000: '전각 공백',
  0x3164: '한글 채움 문자',
  0xfe0f: '이모지 표시 선택자',
  0xfeff: 'BOM(폭 없는 NBSP)',
  0xffa0: '반각 한글 채움',
  0xfffd: '대체 문자(�)',
};

export type CharFlag = 'supplementary' | 'invisible' | 'control' | 'c1' | 'nfd-jamo' | 'replacement' | 'not-euckr' | 'cp949-only';

export const FLAG_LABEL: Record<CharFlag, string> = {
  supplementary: '4바이트 (utf8mb3 불가)',
  invisible: '보이지 않는 문자',
  control: '제어 문자',
  c1: 'C1 제어 문자',
  'nfd-jamo': '조합형 자모 (NFD)',
  replacement: '대체 문자 (이미 깨짐)',
  'not-euckr': 'EUC-KR·CP949로 표현 불가',
  'cp949-only': 'CP949 확장 (EUC-KR 불가)',
};

export interface CharInfo {
  /** 글자 (보이지 않는 문자는 이름) */
  ch: string;
  name?: string;
  cp: number;
  /** 몇 번째 코드 포인트 (0부터) */
  index: number;
  utf8: number[];
  korean: KoreanCharset;
  cp949: number[] | null;
  flags: CharFlag[];
}

const isInvisible = (cp: number) =>
  cp === 0xa0 || cp === 0xad || cp === 0x115f || cp === 0x1160 || cp === 0x180e || (cp >= 0x2000 && cp <= 0x200f) || (cp >= 0x2028 && cp <= 0x202f) ||
  (cp >= 0x205f && cp <= 0x206f) || cp === 0x3000 || cp === 0x3164 || (cp >= 0xfe00 && cp <= 0xfe0f) || cp === 0xfeff || cp === 0xffa0;

export function charInfo(ch: string, index: number): CharInfo {
  const cp = ch.codePointAt(0)!;
  const utf8 = Array.from(new TextEncoder().encode(ch));
  const korean = koreanCharsetOf(cp);
  const flags: CharFlag[] = [];
  if (cp > 0xffff) flags.push('supplementary');
  if (cp === 0xfffd) flags.push('replacement');
  else if (cp >= 0x80 && cp <= 0x9f) flags.push('c1');
  else if ((cp < 0x20 && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) || cp === 0x7f) flags.push('control');
  else if (isInvisible(cp)) flags.push('invisible');
  if (cp >= 0x1100 && cp <= 0x11ff && cp !== 0x115f && cp !== 0x1160) flags.push('nfd-jamo');
  if (korean === 'none') flags.push('not-euckr');
  else if (korean === 'cp949') flags.push('cp949-only');
  return { ch, name: SPECIAL_NAMES[cp], cp, index, utf8, korean, cp949: cp949BytesOf(cp), flags };
}

export interface InspectResult {
  /** 화면 글자 수 (이모지·결합 문자도 한 글자) */
  graphemes: number;
  /** 코드 포인트 수 = MySQL CHAR_LENGTH() */
  codePoints: number;
  /** UTF-8 바이트 = utf8mb4 컬럼에서 MySQL LENGTH() */
  utf8Bytes: number;
  /** UTF-16 코드 유닛 = JavaScript .length, Java String.length() */
  utf16Units: number;
  /** CP949 바이트 (표현 못 하는 글자가 있으면 null) */
  cp949Bytes: number | null;
  /** 깃발별 개수 */
  counts: Record<CharFlag, number>;
  /** NFC로 바꾸면 달라지는지 (조합형 자모 등) */
  notNfc: boolean;
  /** 각 깃발이 처음 나온 위치들 (코드 포인트 위치, 깃발마다 최대 20개) */
  positions: Record<CharFlag, number[]>;
  chars: CharInfo[];
}

/** maxChars: 글자별 표에 담을 최대 개수 (요약은 전체로 센다) */
export function inspectText(text: string, maxChars = 500): InspectResult {
  const counts = Object.fromEntries(Object.keys(FLAG_LABEL).map((k) => [k, 0])) as Record<CharFlag, number>;
  const positions = Object.fromEntries(Object.keys(FLAG_LABEL).map((k) => [k, [] as number[]])) as Record<CharFlag, number[]>;
  const chars: CharInfo[] = [];
  let codePoints = 0;
  let utf8Bytes = 0;
  let cp949: number | null = 0;
  for (const ch of text) {
    const info = charInfo(ch, codePoints);
    for (const f of info.flags) {
      counts[f]++;
      if (positions[f].length < 20) positions[f].push(codePoints);
    }
    utf8Bytes += info.utf8.length;
    if (cp949 !== null) cp949 = info.cp949 ? cp949 + info.cp949.length : null;
    if (chars.length < maxChars) chars.push(info);
    codePoints++;
  }
  return {
    graphemes: textStats(text).chars,
    codePoints,
    utf8Bytes,
    utf16Units: text.length,
    cp949Bytes: cp949,
    counts,
    notNfc: text.normalize('NFC') !== text,
    positions,
    chars,
  };
}

/** 공백처럼 보이는 특수 공백 (보통 공백으로 바꾼다) */
const SPACE_LIKE = (cp: number) => cp === 0xa0 || (cp >= 0x2000 && cp <= 0x200a) || cp === 0x202f || cp === 0x205f || cp === 0x3000;

/**
 * 보이지 않는 문자 정리: 공백처럼 보이는 특수 공백은 보통 공백으로, 폭 없는 문자·BOM·방향 표시·한글 채움 문자는 지운다.
 * 이모지를 잇는 ZWJ(U+200D)와 이모지 표시 선택자(U+FE0F)는 남긴다 (지우면 이모지가 나뉜다).
 */
export function cleanInvisible(s: string): string {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x200d || cp === 0xfe0f) out += ch;
    else if (SPACE_LIKE(cp)) out += ' ';
    else if (!isInvisible(cp)) out += ch;
  }
  return out;
}

// ── 바이트 표기 풀기 ────────────────────────────────────────

export interface ByteNotation {
  bytes: Uint8Array;
  /** 어떤 표기였는지 */
  kind: '\\x' | '%' | 'hex';
  /** 원문에서 바이트 표기 부분 (오류 메시지 안에 있을 때) */
  source: string;
  /** 끝에 '...'처럼 잘린 표시가 있었는지 */
  truncated: boolean;
}

/**
 * 바이트 표기를 찾아 바이트로: \xF0\x9F (MySQL 오류 메시지·파이썬), %EC%95 (URL), 0xEC95 / EC 95 88 / ec9588 (16진수).
 * \x와 %는 글 안에 섞여 있어도 가장 긴 연속 부분을 찾고, 16진수는 글 전체가 16진수일 때만 본다.
 */
export function parseByteNotation(text: string): ByteNotation | null {
  const t = text.trim();
  for (const [kind, re] of [['\\x', /(?:\\x[0-9a-fA-F]{2})+/g], ['%', /(?:%[0-9a-fA-F]{2})+/g]] as const) {
    const runs = t.match(re);
    if (!runs) continue;
    const best = runs.reduce((a, b) => (b.length > a.length ? b : a));
    const n = kind === '\\x' ? 4 : 3;
    if (best.length / n < 2) continue; // 1바이트짜리는 글자일 수 있어 건너뛴다
    const bytes = new Uint8Array(best.length / n);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(best.slice(i * n + n - 2, i * n + n), 16);
    const after = t.slice(t.indexOf(best) + best.length);
    return { bytes, kind, source: best, truncated: /^\.\.\.|^…/.test(after) };
  }
  const hex = t.replace(/^0x/i, '').replace(/[\s,:-]+/g, '');
  // 숫자만 있는 글(전화번호 등)은 16진수로 보지 않는다: 0x로 시작하거나, a~f가 있거나, 두 자리씩 띄어 쓴 경우만
  const looksHex = /^0x/i.test(t) || /[a-fA-F]/.test(hex) || /^[0-9a-fA-F]{2}(?:[\s,:-]+[0-9a-fA-F]{2})+$/.test(t);
  if (looksHex && /^(?:[0-9a-fA-F]{2}){2,}$/.test(hex)) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return { bytes, kind: 'hex', source: t, truncated: false };
  }
  return null;
}

// ── 깨진 글자 복구 ──────────────────────────────────────────

/**
 * 글이 얼마나 '정상'으로 보이는지 (−1 ~ 1). 한글 음절·ASCII·흔한 문장부호는 +, 깨진 글에 흔한
 * Latin-1 보조 글자·C1 제어문자·상자 그리기·한자·사용자 정의 영역·대체 문자는 −.
 */
export function readability(s: string): number {
  let n = 0;
  let score = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    n++;
    if ((c >= 0x20 && c < 0x7f) || c === 0x09 || c === 0x0a || c === 0x0d) score += 1;
    else if (c >= 0xac00 && c <= 0xd7a3) score += 1;
    else if ((c >= 0x3131 && c <= 0x318e) || (c >= 0x3000 && c <= 0x303f) || (c >= 0xff01 && c <= 0xff5e) || (c >= 0x2010 && c <= 0x2027) || (c >= 0x1f300 && c <= 0x1faff)) score += 0.5;
    else if (c === 0xfffd || (c >= 0x80 && c <= 0x9f) || (c >= 0xe000 && c <= 0xf8ff) || c < 0x20) score -= 1;
    else if ((c >= 0xa0 && c <= 0x24f) || (c >= 0x2500 && c <= 0x257f) || (c >= 0x2b0 && c <= 0x2ff)) score -= 1;
    else if (c >= 0x4e00 && c <= 0x9fff) score -= 0.5;
    else if ((c >= 0x370 && c <= 0x4ff) || (c >= 0x3040 && c <= 0x30ff)) score -= 0.5;
  }
  return n ? score / n : 0;
}

export type RecoveryKind = 'utf8-as-latin1' | 'cp949-as-latin1' | 'utf8-as-cp949' | 'utf8-as-latin1-twice' | 'bytes-utf8' | 'bytes-cp949';

export const RECOVERY_LABEL: Record<RecoveryKind, string> = {
  'utf8-as-latin1': 'UTF-8 글을 latin1(cp1252)로 읽어서 깨진 것',
  'cp949-as-latin1': 'EUC-KR(CP949) 글을 latin1(cp1252)로 읽어서 깨진 것',
  'utf8-as-cp949': 'UTF-8 글을 EUC-KR(CP949)로 읽어서 깨진 것',
  'utf8-as-latin1-twice': 'UTF-8이 latin1(cp1252)을 거쳐 두 번 깨진 것',
  'bytes-utf8': '바이트 표기를 UTF-8로 푼 것',
  'bytes-cp949': '바이트 표기를 EUC-KR(CP949)로 푼 것',
};

export interface Recovery {
  kind: RecoveryKind;
  text: string;
  score: number;
  /** 끝이 잘린 바이트라 마지막 글자가 불완전한지 */
  partial?: boolean;
}

export interface RecoveryResult {
  inputScore: number;
  /** 점수가 원문보다 나은 후보 (좋은 순) */
  candidates: Recovery[];
  /** 대체 문자(U+FFFD)가 있어 원래 바이트를 잃은 글자가 있는지 */
  lossy: boolean;
  notation: ByteNotation | null;
}

export function recoverText(text: string): RecoveryResult {
  const inputScore = readability(text);
  const out: Recovery[] = [];
  const add = (kind: RecoveryKind, t: string | null, partial = false) => {
    if (t === null || t === text || t === '') return;
    out.push({ kind, text: t, score: readability(t), partial });
  };

  const notation = parseByteNotation(text);
  if (notation) {
    const full = decodeUtf8(notation.bytes);
    if (full !== null) add('bytes-utf8', full);
    else {
      // 잘린 바이트: 끝의 불완전한 글자만 대체 문자로
      const loose = decodeUtf8(notation.bytes, false);
      if (loose !== null && [...loose].filter((c) => c === '\ufffd').length <= 1) add('bytes-utf8', loose, true);
    }
    add('bytes-cp949', decodeCp949(notation.bytes));
  }

  const latin = toLatin1Bytes(text);
  if (latin) {
    const once = decodeUtf8(latin);
    add('utf8-as-latin1', once);
    if (once !== null) {
      const again = toLatin1Bytes(once);
      if (again) add('utf8-as-latin1-twice', decodeUtf8(again));
    }
    add('cp949-as-latin1', decodeCp949(latin));
  }
  const cp = encodeCp949(text);
  if (cp) add('utf8-as-cp949', decodeUtf8(cp));

  const seen = new Set<string>();
  const candidates = out
    .filter((c) => c.kind.startsWith('bytes') || c.score > inputScore + 0.15)
    .sort((a, b) => b.score - a.score)
    .filter((c) => (seen.has(c.text) ? false : (seen.add(c.text), true)));
  return { inputScore, candidates, lossy: text.includes('\ufffd'), notation };
}

// ── 일부러 깨뜨리기 (설명·테스트용) ─────────────────────────

/** UTF-8 바이트를 latin1(cp1252)로 읽은 모양 */
export const breakUtf8AsLatin1 = (s: string) => fromLatin1Bytes(new TextEncoder().encode(s));

/** CP949 바이트를 latin1(cp1252)로 읽은 모양 */
export function breakCp949AsLatin1(s: string): string | null {
  const b = encodeCp949(s);
  return b ? fromLatin1Bytes(b) : null;
}

/** UTF-8 바이트를 CP949로 읽은 모양 (풀 수 없는 자리는 null) */
export const breakUtf8AsCp949 = (s: string) => decodeCp949(new TextEncoder().encode(s));
