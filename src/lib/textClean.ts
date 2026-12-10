// 텍스트 정리: 줄바꿈 합치기·공백 정리·빈 줄·중복 줄·정렬·찾아 바꾸기·줄 꾸미기 (순수 함수)
import { textStats } from './text';

export type JoinGlue = 'space' | 'hangul';
export type BlankMode = 'keep' | 'collapse' | 'remove';
export type SortMode = 'none' | 'asc' | 'desc' | 'reverse';
export type CaseMode = 'none' | 'upper' | 'lower';

export interface CleanOptions {
  /** 찾아 바꾸기 (빈 칸이면 안 함) */
  find: string;
  replace: string;
  regex: boolean;
  ignoreCase: boolean;
  /** NBSP·전각 공백 등 → 보통 공백, 폭 없는 공백(ZWSP·BOM 등) 지우기 */
  specialSpaces: boolean;
  /** 문단 안의 줄바꿈 합치기 (빈 줄과 목록 기호로 시작하는 줄에서는 줄을 바꾼다) */
  joinLines: boolean;
  /** space: 띄어서 잇기 / hangul: 한글과 한글 사이는 붙이고 나머지는 띄어서 잇기 */
  joinGlue: JoinGlue;
  /** 마침표·물음표·느낌표·쌍점으로 끝난 줄은 문단 끝으로 보고 줄바꿈을 남긴다 */
  keepSentenceEnd: boolean;
  /** 줄 앞뒤 공백(탭 포함) 지우기 */
  trimLines: boolean;
  /** 이어진 보통 공백을 하나로 (탭은 그대로: 엑셀에서 복사한 표의 칸 구분이다) */
  collapseSpaces: boolean;
  blank: BlankMode;
  dedupe: boolean;
  dedupeIgnoreCase: boolean;
  sort: SortMode;
  caseMode: CaseMode;
  /** 빈 줄이 아닌 줄마다 앞뒤에 붙일 글자 */
  prefix: string;
  suffix: string;
  /** 값 안의 작은따옴표를 두 번 쓴다 (SQL 문자열) */
  escapeQuote: boolean;
  /** 빈 줄이 아닌 줄을 구분자로 이어 한 줄로 */
  joinAll: boolean;
  /** 구분자. \t·\n은 탭·줄바꿈으로 읽는다 */
  separator: string;
}

export const defaultCleanOptions: CleanOptions = {
  find: '',
  replace: '',
  regex: false,
  ignoreCase: false,
  specialSpaces: false,
  joinLines: false,
  joinGlue: 'space',
  keepSentenceEnd: false,
  trimLines: false,
  collapseSpaces: false,
  blank: 'keep',
  dedupe: false,
  dedupeIgnoreCase: false,
  sort: 'none',
  caseMode: 'none',
  prefix: '',
  suffix: '',
  escapeQuote: false,
  joinAll: false,
  separator: ', ',
};

/** 자주 쓰는 조합 (모두 끄기 기준에서 바꾸는 값만) */
export const cleanPresets = {
  /** PDF·웹에서 복사해 줄이 중간중간 끊긴 글 */
  pdf: { specialSpaces: true, joinLines: true, trimLines: true, collapseSpaces: true, blank: 'collapse' },
  /** 이름·코드 목록: 앞뒤 공백, 빈 줄, 중복을 없애고 가나다순 */
  list: { specialSpaces: true, trimLines: true, blank: 'remove', dedupe: true, sort: 'asc' },
  /** 엑셀 열 → SQL IN 목록 ('a', 'b', 'c') */
  sqlIn: { specialSpaces: true, trimLines: true, blank: 'remove', dedupe: true, prefix: "'", suffix: "'", escapeQuote: true, joinAll: true, separator: ', ' },
} satisfies Record<string, Partial<CleanOptions>>;

export interface CleanStats {
  linesIn: number;
  linesOut: number;
  charsIn: number;
  charsOut: number;
  /** 찾아 바꾼 곳 */
  replaced: number;
  /** 합친 줄바꿈 */
  joined: number;
  /** 지운 중복 줄 */
  duplicates: number;
}

export interface CleanResult {
  text: string;
  stats: CleanStats;
  /** 정규식 오류 등 (이때 찾아 바꾸기만 건너뛰고 나머지는 한다) */
  error?: string;
}

/** 줄바꿈을 남길 목록 기호: - • · ※ ○ □ ▶, 1. 1) (1), ①, 가. 가) (가), a. a) */
const LIST_MARK = /^\s*(?:[-–—•·▪◦*‣○●□■◆◇▶►※✓✔]\s?|\d{1,3}[.)]\s|\(\d{1,3}\)|[①-⑳㉠-㉭㉮-㉻]|[가나다라마바사아자차카타파하][.)]\s|\([가-힣]\)|[a-zA-Z][.)]\s)/;
/** 문장이 끝난 줄: 마침표·물음표·느낌표·말줄임·쌍점 (닫는 따옴표·괄호가 뒤에 와도) */
const SENTENCE_END = /[.?!。…:][\s"'”’)\]」』]*$/;
const HANGUL_END = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]$/;
const HANGUL_START = /^[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/;
/** 보통 공백으로 바꿀 공백: NBSP, 전각 공백, 여러 폭의 공백(U+2000~200A), 좁은 NBSP, 수학 공백 */
const ODD_SPACES = /[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g;
/** 지울 폭 없는 문자: ZWSP, WORD JOINER, BOM. ZWJ(U+200D)·ZWNJ(U+200C)는 이모지·글자 결합에 쓰여서 그대로 둔다 */
const ZERO_WIDTH = /[\u200b\u2060\ufeff]/g;

const lineCount = (s: string) => (s === '' ? 0 : s.split('\n').length);
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 구분자 칸의 \t, \n을 실제 글자로 */
export const unescapeSeparator = (s: string) => s.replace(/\\([tn\\])/g, (_, c: string) => (c === 't' ? '\t' : c === 'n' ? '\n' : '\\'));

function findReplace(text: string, o: CleanOptions): { text: string; count: number; error?: string } {
  if (!o.find) return { text, count: 0 };
  let re: RegExp;
  try {
    // m: ^·$가 줄마다 맞는다 (줄 앞에 붙이기 같은 쓰임)
    re = o.regex ? new RegExp(o.find, `gm${o.ignoreCase ? 'i' : ''}`) : new RegExp(escapeRegExp(o.find), `g${o.ignoreCase ? 'i' : ''}`);
  } catch (e) {
    return { text, count: 0, error: `정규식이 올바르지 않아요: ${e instanceof Error ? e.message : String(e)}` };
  }
  // 정규식이면 $1 같은 참조를 쓰고(기본 replace 규칙), 아니면 바꿀 글자를 그대로 넣는다 ($&가 특수 문자로 읽히지 않게 함수로)
  if (o.regex) {
    const count = [...text.matchAll(re)].length;
    return { text: text.replace(re, o.replace), count };
  }
  let count = 0;
  const out = text.replace(re, () => {
    count++;
    return o.replace;
  });
  return { text: out, count };
}

function joinParagraphLines(lines: string[], o: CleanOptions): { lines: string[]; joined: number } {
  const out: string[] = [];
  let cur: string | null = null;
  let joined = 0;
  const flush = () => {
    if (cur !== null) out.push(cur);
    cur = null;
  };
  for (const line of lines) {
    if (line.trim() === '') {
      flush();
      out.push(line);
      continue;
    }
    if (cur === null) {
      cur = line;
      continue;
    }
    if (LIST_MARK.test(line) || (o.keepSentenceEnd && SENTENCE_END.test(cur))) {
      flush();
      cur = line;
      continue;
    }
    const a: string = cur.replace(/\s+$/, '');
    const b = line.replace(/^\s+/, '');
    if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) cur = a.slice(0, -1) + b; // 영어 단어 중간의 하이픈 줄 나눔
    else if (o.joinGlue === 'hangul' && HANGUL_END.test(a) && HANGUL_START.test(b)) cur = a + b;
    else cur = `${a} ${b}`;
    joined++;
  }
  flush();
  return { lines: out, joined };
}

export function cleanText(input: string, opt: Partial<CleanOptions> = {}): CleanResult {
  const o = { ...defaultCleanOptions, ...opt };
  const src = input.replace(/\r\n?/g, '\n');
  const r = findReplace(src, o);
  let text = r.text;
  if (o.specialSpaces) text = text.replace(ODD_SPACES, ' ').replace(ZERO_WIDTH, '');

  let lines = text.split('\n');
  let joined = 0;
  if (o.joinLines) ({ lines, joined } = joinParagraphLines(lines, o));
  if (o.trimLines) lines = lines.map((l) => l.trim());
  if (o.collapseSpaces) lines = lines.map((l) => l.replace(/ {2,}/g, ' '));

  const isBlank = (l: string) => l.trim() === '';
  if (o.blank === 'remove') lines = lines.filter((l) => !isBlank(l));
  else if (o.blank === 'collapse') {
    const next: string[] = [];
    for (const l of lines) {
      if (isBlank(l)) {
        if (next.length && next[next.length - 1] !== '') next.push('');
      } else next.push(l);
    }
    while (next.length && next[next.length - 1] === '') next.pop();
    lines = next;
  }

  let duplicates = 0;
  if (o.dedupe) {
    const seen = new Set<string>();
    lines = lines.filter((l) => {
      if (isBlank(l)) return true; // 빈 줄은 문단 구분이라 남긴다
      const key = o.dedupeIgnoreCase ? l.trim().toLowerCase() : l.trim();
      if (seen.has(key)) {
        duplicates++;
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  if (o.sort === 'reverse') lines = lines.slice().reverse();
  else if (o.sort !== 'none') {
    // 한국어 규칙(기호 → 숫자 → 한글 → 영문), 숫자는 크기순(항목2 < 항목10). 빈 줄은 맨 뒤로
    const coll = new Intl.Collator('ko', { numeric: true });
    const dir = o.sort === 'asc' ? 1 : -1;
    lines = lines.slice().sort((a, b) => {
      const ea = isBlank(a);
      const eb = isBlank(b);
      if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
      return dir * coll.compare(a, b);
    });
  }

  if (o.caseMode === 'upper') lines = lines.map((l) => l.toUpperCase());
  else if (o.caseMode === 'lower') lines = lines.map((l) => l.toLowerCase());

  if (o.prefix || o.suffix || o.escapeQuote) {
    lines = lines.map((l) => (isBlank(l) ? l : `${o.prefix}${o.escapeQuote ? l.replace(/'/g, "''") : l}${o.suffix}`));
  }

  let out = lines.join('\n');
  if (o.joinAll) out = lines.filter((l) => !isBlank(l)).join(unescapeSeparator(o.separator));

  return {
    text: out,
    error: r.error,
    stats: {
      linesIn: lineCount(src),
      linesOut: lineCount(out),
      charsIn: textStats(src).chars,
      charsOut: textStats(out).chars,
      replaced: r.count,
      joined,
      duplicates,
    },
  };
}
