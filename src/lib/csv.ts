// CSV·TSV 읽기 (순수 함수): 인코딩 판별, 구분자 감지, RFC 4180 따옴표 규칙
import { decodeCp949 } from './cp949';

export type Delimiter = ',' | '\t' | ';' | '|';
export const DELIMITERS: Delimiter[] = [',', '\t', ';', '|'];
export const DELIMITER_LABEL: Record<Delimiter, string> = { ',': '쉼표', '\t': '탭', ';': '세미콜론', '|': '세로줄' };

export type TextEncodingId = 'utf-8' | 'cp949' | 'utf-16le' | 'utf-16be';
export const ENCODING_LABEL: Record<TextEncodingId, string> = {
  'utf-8': 'UTF-8',
  cp949: 'CP949(EUC-KR)',
  'utf-16le': 'UTF-16 LE',
  'utf-16be': 'UTF-16 BE',
};

export interface DecodedText {
  text: string;
  encoding: TextEncodingId;
  bom: boolean;
  /** 풀 수 없는 바이트가 있어 대체 문자(�)로 바꾼 곳이 있는지 */
  lossy: boolean;
}

function decodeWith(bytes: Uint8Array, enc: TextEncodingId): { text: string; lossy: boolean } {
  if (enc === 'cp949') {
    const strict = decodeCp949(bytes);
    if (strict !== null) return { text: strict, lossy: false };
    return { text: new TextDecoder('euc-kr').decode(bytes), lossy: true };
  }
  try {
    return { text: new TextDecoder(enc, { fatal: true }).decode(bytes), lossy: false };
  } catch {
    return { text: new TextDecoder(enc).decode(bytes), lossy: true };
  }
}

/**
 * 파일 바이트 → 글. BOM이 있으면 그대로 따르고, 없으면 UTF-8로 읽어 보고 안 되면 CP949로 읽는다
 * (한국어 윈도 엑셀의 'CSV(쉼표로 분리)'는 CP949로 저장된다). forced를 주면 그 인코딩으로 읽는다.
 */
export function decodeTextFile(bytes: Uint8Array, forced?: TextEncodingId): DecodedText {
  let bomEnc: TextEncodingId | null = null;
  let skip = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) [bomEnc, skip] = ['utf-8', 3];
  else if (bytes[0] === 0xff && bytes[1] === 0xfe) [bomEnc, skip] = ['utf-16le', 2];
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) [bomEnc, skip] = ['utf-16be', 2];

  const enc: TextEncodingId = forced ?? bomEnc ?? 'utf-8';
  const body = bomEnc && enc === bomEnc ? bytes.subarray(skip) : bytes;
  const first = decodeWith(body, enc);
  if (forced || bomEnc || !first.lossy) return { ...first, encoding: enc, bom: !!bomEnc && enc === bomEnc };
  // BOM 없는 UTF-8로 안 풀리면 CP949
  const cp = decodeWith(bytes, 'cp949');
  return cp.lossy ? { ...first, encoding: 'utf-8', bom: false } : { ...cp, encoding: 'cp949', bom: false };
}

/** 따옴표 밖에 있는 구분자 개수를 줄마다 센다 (앞 maxLines줄) */
function countPerLine(text: string, d: Delimiter, maxLines: number): number[] {
  const counts: number[] = [];
  let n = 0;
  let inQ = false;
  let atStart = true;
  for (let i = 0; i < text.length && counts.length < maxLines; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') i++;
        else inQ = false;
      }
      continue;
    }
    if (c === '"' && atStart) {
      inQ = true;
      atStart = false;
    } else if (c === d) {
      n++;
      atStart = true;
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      counts.push(n);
      n = 0;
      atStart = true;
    } else atStart = false;
  }
  if (counts.length < maxLines && n > 0) counts.push(n);
  return counts;
}

/** 앞 20줄에서 줄마다 같은 개수로 나오는 구분자를 고른다. 탭이 고르게 있으면 탭(엑셀에서 복사한 셀) */
export function detectDelimiter(text: string): Delimiter {
  let best: Delimiter = ',';
  let bestScore = -1;
  for (const d of ['\t', ',', ';', '|'] as Delimiter[]) {
    const counts = countPerLine(text.slice(0, 65536), d, 20);
    if (!counts.length || counts[0] === 0) continue;
    const same = counts.filter((c) => c === counts[0]).length;
    // 줄 수가 같다면 구분자가 많은 쪽 (주소 안의 쉼표보다 탭이 먼저)
    const score = same * 1000 + Math.min(counts[0], 999);
    if (score > bestScore) [best, bestScore] = [d, score];
  }
  return best;
}

export interface ParsedCsv {
  rows: string[][];
  /** 각 행이 시작하는 원문 줄 번호 (1부터) */
  lines: number[];
  /** 닫히지 않은 따옴표가 시작된 줄 (없으면 null) */
  unclosedQuoteLine: number | null;
}

/**
 * RFC 4180: 따옴표로 감싼 칸 안의 구분자·줄바꿈은 값, "" 는 " 하나. 칸 첫 글자가 아닌 따옴표는 그냥 글자로 본다.
 * 줄바꿈은 CRLF·LF·CR 모두. 맨 끝 줄바꿈 뒤의 빈 줄은 행으로 치지 않는다.
 */
export function parseDelimited(input: string, delimiter: Delimiter): ParsedCsv {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  const lines: number[] = [];
  let row: string[] = [];
  let field = '';
  let inQ = false;
  let quoted = false; // 이 칸이 따옴표로 시작했는지
  let line = 1;
  let rowLine = 1;
  let quoteLine = 0;
  const endField = () => {
    row.push(field);
    field = '';
    quoted = false;
  };
  const endRow = () => {
    endField();
    rows.push(row);
    lines.push(rowLine);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQ = false;
      } else {
        if (c === '\n' || (c === '\r' && text[i + 1] !== '\n')) line++;
        field += c;
      }
      continue;
    }
    if (c === '"' && field === '' && !quoted) {
      inQ = true;
      quoted = true;
      quoteLine = line;
    } else if (c === delimiter) endField();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
      line++;
      rowLine = line;
    } else field += c;
  }
  if (field !== '' || row.length > 0 || quoted) endRow();
  return { rows, lines, unclosedQuoteLine: inQ ? quoteLine : null };
}
