// 정규식 테스터 (순수 함수): 매치·그룹·치환, 패턴 분석, DB(SQL) 정규식으로 옮기기
//
// DB별 규칙 출처 (2026-12 확인):
// - MySQL 8.4: ICU 엔진, REGEXP_LIKE(expr, pat, match_type) c·i·m·n, 문자열 안 \는 두 번 (NO_BACKSLASH_ESCAPES 아닐 때)
//   ICU: \x{hhhh}, (?<name>…), \k<name>, 뒤 탐색은 길이가 무한이면 안 됨(* + 금지), \d는 유니코드 Nd 전체
// - MariaDB: PCRE2, expr REGEXP pat, 대소문자는 collation 따름(기본은 구분 안 함), 패턴 안 옵션 (?i) (?m) (?s) (?-i),
//   \x{hhh}, 뒤 탐색은 고정 길이, 문자열 안 \는 두 번
// - PostgreSQL: ARE, ~ / ~*, 맨 앞 옵션 (?n)(?p)(?w), \b는 백스페이스·\B는 \ 와 같고 단어 경계는 \y·\Y,
//   \uwxyz·\Ustuvwxyz, \xhhh는 뒤 16진수를 모두 읽음, 이름 붙은 그룹 없음, 탐색 안에는 역참조 불가
// - Oracle 19c: POSIX ERE + \d\D\w\W\s\S\A\Z·게으른 수량자, 역참조 \1~\9, REGEXP_LIKE(src, pat, match_param) i·c·n·m·x

export const REGEX_FLAGS = ['g', 'i', 'm', 's', 'u', 'y'] as const;
export type RegexFlag = (typeof REGEX_FLAGS)[number];
export const FLAG_LABEL: Record<RegexFlag, string> = {
  g: '전체에서 모두 찾기',
  i: '대소문자 무시',
  m: '여러 줄 (^ $가 줄마다)',
  s: '점(.)이 줄바꿈도 포함',
  u: '유니코드 (\\u{…}, \\p{…})',
  y: '고정 위치 (lastIndex부터만)',
};

/** '/abc/gi' 같은 정규식 리터럴이면 패턴과 플래그로 나눈다 */
export function parseLiteral(input: string): { pattern: string; flags: string } | null {
  const m = /^\/([\s\S]+)\/([dgimsuvy]*)$/.exec(input);
  return m ? { pattern: m[1], flags: m[2] } : null;
}

/** 플래그 문자열 정리: 아는 것만, 순서대로, 한 번씩 (d는 내부에서 붙인다) */
export const normFlags = (flags: string) => REGEX_FLAGS.filter((f) => flags.includes(f)).join('');

/** 자주 나는 V8 정규식 오류를 한국어로 (모르는 메시지는 그대로) */
const ERROR_HINTS: [RegExp, string][] = [
  [/Unterminated group/i, '여는 괄호 ( 가 닫히지 않았어요'],
  [/Unmatched '\)'/i, '닫는 괄호 ) 의 짝이 없어요'],
  [/Nothing to repeat/i, '*, +, ?, {n} 앞에 반복할 대상이 없어요'],
  [/Unterminated character class/i, '[ 가 닫히지 않았어요'],
  [/numbers out of order/i, '{m,n}에서 m이 n보다 커요'],
  [/Duplicate capture group name/i, '같은 그룹 이름이 두 번 나와요'],
  [/Invalid capture group name/i, '그룹 이름이 잘못됐어요'],
  [/Invalid named (capture )?reference/i, '\\k<이름>이 가리키는 그룹이 없어요'],
  [/Invalid escape|Invalid Unicode escape/i, '잘못된 이스케이프예요 (u 플래그에서는 정해진 이스케이프만 쓸 수 있어요)'],
  [/Invalid property name/i, '\\p{…} 속성 이름이 잘못됐어요'],
  [/Invalid group/i, '잘못된 그룹 문법이에요'],
  [/Lone quantifier brackets/i, '짝이 없는 { } 가 있어요'],
];

/** 'Invalid regular expression: /(a/dg: Unterminated group' → '여는 괄호 ( 가 닫히지 않았어요 (Unterminated group)' */
export function explainError(message: string): string {
  const reason = message.replace(/^Invalid regular expression: \/[\s\S]*\/[a-z]*: /, '');
  const hint = ERROR_HINTS.find(([re]) => re.test(reason));
  return hint ? `${hint[1]} (${reason})` : reason;
}

export function compile(pattern: string, flags: string): { re: RegExp; error?: undefined } | { error: string } {
  try {
    return { re: new RegExp(pattern, normFlags(flags)) };
  } catch (e) {
    return { error: explainError((e as Error).message) };
  }
}

export interface RegexMatch {
  index: number;
  end: number;
  text: string;
  /** 1번부터의 그룹 값 (안 걸린 그룹은 undefined) */
  groups: (string | undefined)[];
  /** 1번부터의 그룹 위치 */
  spans: ([number, number] | undefined)[];
  line: number;
  col: number;
}

export interface RunResult {
  matches: RegexMatch[];
  /** 전체 매치 수 (countLimit에서 멈춤) */
  total: number;
  /** countLimit을 넘어 세기를 멈췄는지 */
  capped: boolean;
  groupCount: number;
  /** 그룹 번호(1부터) → 이름 */
  groupNames: Record<number, string>;
  /** 치환 결과 (치환 문자열이 없으면 null) */
  replaced: string | null;
}

/** 줄 시작 위치들 → 위치를 (줄, 칸)으로. 칸은 코드 포인트가 아니라 UTF-16 단위+1 (편집기와 같게 쓰려면 이걸로 충분) */
function lineIndex(text: string) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return (pos: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, col: pos - starts[lo] + 1 };
  };
}

/** 그룹 번호 → 이름 (패턴을 훑어 이름 붙은 그룹의 번호를 찾는다) */
export function groupNamesOf(pattern: string, flags: string): Record<number, string> {
  const out: Record<number, string> = {};
  let n = 0;
  for (const t of tokenize(pattern, flags)) {
    if (t.type === 'open' && (t.kind === 'capture' || t.kind === 'named')) {
      n++;
      if (t.name) out[n] = t.name;
    }
  }
  return out;
}

/**
 * 매치를 찾는다. g·y가 없으면 첫 매치 하나만(자바스크립트와 같게). 빈 매치는 한 글자 건너 무한 반복을 막는다.
 * keep개까지 자세히 담고, 개수는 countLimit까지 센다.
 */
export function runRegex(pattern: string, flags: string, text: string, replacement: string | null = null, keep = 1000, countLimit = 100_000): RunResult | { error: string } {
  const f = normFlags(flags);
  const c = compile(pattern, f);
  if (c.error !== undefined) return { error: c.error };
  const re = new RegExp(pattern, f + 'd');
  const where = lineIndex(text);
  const matches: RegexMatch[] = [];
  let total = 0;
  let capped = false;
  const all = f.includes('g');
  const unicode = f.includes('u');
  let groupCount = 0;
  for (;;) {
    const m = re.exec(text);
    if (!m) break;
    groupCount = m.length - 1;
    total++;
    if (matches.length < keep) {
      const idx = (m as RegExpExecArray & { indices: [number, number][] }).indices;
      matches.push({
        index: m.index,
        end: m.index + m[0].length,
        text: m[0],
        groups: m.slice(1),
        spans: idx.slice(1).map((s) => (s ? [s[0], s[1]] : undefined)),
        ...where(m.index),
      });
    }
    if (!all) break;
    if (total >= countLimit) {
      capped = true;
      break;
    }
    if (m[0] === '') {
      const cp = unicode ? text.codePointAt(re.lastIndex) : undefined;
      re.lastIndex += cp !== undefined && cp > 0xffff ? 2 : 1;
      if (re.lastIndex > text.length) break;
    }
  }
  if (!matches.length) groupCount = countGroups(pattern, f);
  let replaced: string | null = null;
  if (replacement !== null) replaced = text.replace(new RegExp(pattern, f), replacement);
  return { matches, total, capped, groupCount, groupNames: groupNamesOf(pattern, f), replaced };
}

const countGroups = (pattern: string, flags: string) =>
  tokenize(pattern, flags).filter((t) => t.type === 'open' && (t.kind === 'capture' || t.kind === 'named')).length;

export interface Segment {
  text: string;
  /** 몇 번째 매치인지 (매치가 아니면 undefined) */
  match?: number;
}

/** 매치 위치로 글을 나눈다 (하이라이트용). 빈 매치는 빈 조각으로 넣어 자리를 표시한다 */
export function segments(text: string, matches: RegexMatch[]): Segment[] {
  const out: Segment[] = [];
  let pos = 0;
  matches.forEach((m, i) => {
    if (m.index < pos) return;
    if (m.index > pos) out.push({ text: text.slice(pos, m.index) });
    out.push({ text: m.text, match: i });
    pos = m.end;
  });
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}

// ── 패턴 토큰 ───────────────────────────────────────────────

export type EscapeKind = 'class' | 'boundary' | 'backref' | 'namedBackref' | 'property' | 'unicode4' | 'unicodeBrace' | 'hex' | 'control' | 'ctrlX' | 'identity';
export type GroupKind = 'capture' | 'noncapture' | 'lookahead' | 'lookbehind' | 'named' | 'modifier';

export type Token =
  | { type: 'char'; raw: string; inClass: boolean }
  | { type: 'escape'; raw: string; kind: EscapeKind; inClass: boolean; value?: string }
  | { type: 'open'; raw: string; kind: GroupKind; name?: string; negative?: boolean }
  | { type: 'close'; raw: ')' }
  | { type: 'classOpen'; raw: string; negated: boolean }
  | { type: 'classClose'; raw: ']' };

/** 자바스크립트 정규식 패턴을 토큰으로 (검사·변환용, 문법 오류 검사는 RegExp에 맡긴다) */
export function tokenize(pattern: string, flags: string): Token[] {
  const u = /[uv]/.test(flags);
  const out: Token[] = [];
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') {
      const n = pattern[i + 1] ?? '';
      let raw = '\\' + n;
      let kind: EscapeKind = 'identity';
      let value: string | undefined;
      if ('dDwWsS'.includes(n) && n) kind = 'class';
      else if ((n === 'b' || n === 'B') && !inClass) kind = 'boundary';
      else if (n === 'b' && inClass) kind = 'control'; // [\b]는 백스페이스
      else if (/[1-9]/.test(n) && !inClass) {
        const d = /^[1-9]\d*/.exec(pattern.slice(i + 1))![0];
        raw = '\\' + d;
        kind = 'backref';
        value = d;
      } else if (n === 'k' && pattern[i + 2] === '<') {
        const end = pattern.indexOf('>', i + 3);
        if (end > 0) {
          raw = pattern.slice(i, end + 1);
          kind = 'namedBackref';
          value = pattern.slice(i + 3, end);
        }
      } else if ((n === 'p' || n === 'P') && u && pattern[i + 2] === '{') {
        const end = pattern.indexOf('}', i + 3);
        if (end > 0) {
          raw = pattern.slice(i, end + 1);
          kind = 'property';
        }
      } else if (n === 'u' && u && pattern[i + 2] === '{') {
        const end = pattern.indexOf('}', i + 3);
        if (end > 0) {
          raw = pattern.slice(i, end + 1);
          kind = 'unicodeBrace';
          value = pattern.slice(i + 3, end);
        }
      } else if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(pattern.slice(i + 2, i + 6))) {
        raw = pattern.slice(i, i + 6);
        kind = 'unicode4';
        value = pattern.slice(i + 2, i + 6);
      } else if (n === 'x' && /^[0-9a-fA-F]{2}$/.test(pattern.slice(i + 2, i + 4))) {
        raw = pattern.slice(i, i + 4);
        kind = 'hex';
        value = pattern.slice(i + 2, i + 4);
      } else if (n === 'c' && /[A-Za-z]/.test(pattern[i + 2] ?? '')) {
        raw = pattern.slice(i, i + 3);
        kind = 'ctrlX';
      } else if ('tnrfv0'.includes(n) && n) kind = 'control';
      out.push({ type: 'escape', raw, kind, inClass, value });
      i += raw.length - 1;
      continue;
    }
    if (inClass) {
      if (c === ']') {
        inClass = false;
        out.push({ type: 'classClose', raw: ']' });
      } else out.push({ type: 'char', raw: c, inClass: true });
      continue;
    }
    if (c === '[') {
      const negated = pattern[i + 1] === '^';
      out.push({ type: 'classOpen', raw: negated ? '[^' : '[', negated });
      if (negated) i++;
      inClass = true;
      continue;
    }
    if (c === '(') {
      const rest = pattern.slice(i + 1);
      let m: RegExpExecArray | null;
      if (rest.startsWith('?:')) out.push({ type: 'open', raw: '(?:', kind: 'noncapture' });
      else if (rest.startsWith('?=') || rest.startsWith('?!')) out.push({ type: 'open', raw: '(' + rest.slice(0, 2), kind: 'lookahead', negative: rest[1] === '!' });
      else if (rest.startsWith('?<=') || rest.startsWith('?<!')) out.push({ type: 'open', raw: '(' + rest.slice(0, 3), kind: 'lookbehind', negative: rest[2] === '!' });
      else if ((m = /^\?<([^>=!][^>]*)>/.exec(rest))) out.push({ type: 'open', raw: '(' + m[0], kind: 'named', name: m[1] });
      else if ((m = /^\?[a-z]*(?:-[a-z]+)?:/.exec(rest))) out.push({ type: 'open', raw: '(' + m[0], kind: 'modifier' });
      else out.push({ type: 'open', raw: '(', kind: 'capture' });
      i += out[out.length - 1].raw.length - 1;
      continue;
    }
    if (c === ')') {
      out.push({ type: 'close', raw: ')' });
      continue;
    }
    out.push({ type: 'char', raw: c, inClass: false });
  }
  return out;
}

// ── SQL로 옮기기 ────────────────────────────────────────────

export type RegexDialect = 'mysql' | 'mariadb' | 'postgresql' | 'oracle';
export const REGEX_DIALECTS: { value: RegexDialect; label: string }[] = [
  { value: 'mysql', label: 'MySQL 8 (ICU)' },
  { value: 'mariadb', label: 'MariaDB (PCRE2)' },
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'oracle', label: 'Oracle' },
];

export interface SqlNote {
  level: 'error' | 'warn' | 'info';
  text: string;
}

export interface SqlRegex {
  /** DB 정규식 패턴 (SQL 문자열로 감싸기 전) */
  pattern: string;
  sql: string;
  notes: SqlNote[];
}

/** 탐색(lookaround) 본문: 여는 토큰 위치 → 닫는 위치까지의 토큰 */
function groupBodies(tokens: Token[]) {
  const stack: number[] = [];
  const bodies: { open: Extract<Token, { type: 'open' }>; body: Token[] }[] = [];
  tokens.forEach((t, i) => {
    if (t.type === 'open') stack.push(i);
    else if (t.type === 'close') {
      const s = stack.pop();
      if (s !== undefined) bodies.push({ open: tokens[s] as Extract<Token, { type: 'open' }>, body: tokens.slice(s + 1, i) });
    }
  });
  return bodies;
}

const rawOf = (ts: Token[]) => ts.map((t) => t.raw).join('');
/** 문자 클래스 밖의 글자만 남기고 나머지는 자리표시로 바꾼 모양 (수량자 찾기용) */
const shapeOf = (ts: Token[]) => ts.map((t) => (t.type === 'char' && !t.inClass ? t.raw : t.type === 'open' ? '(' : t.type === 'close' ? ')' : 'e')).join('');
/** 길이 끝이 없는 수량자 (* + {m,}) */
const hasUnbounded = (ts: Token[]) => /[*+]|\{\d+,\}/.test(shapeOf(ts));
/** 길이가 바뀌는 수량자·선택 (* + ? | {m,n}) */
const hasVariable = (ts: Token[]) => /[*+?|]|\{\d+,\d*\}/.test(shapeOf(ts));

const sqlString = (s: string, backslash: boolean) => "'" + (backslash ? s.replace(/\\/g, '\\\\') : s).replace(/'/g, "''") + "'";

/**
 * 자바스크립트 패턴 → DB 정규식 WHERE 조건. 바꿀 수 있는 문법은 바꾸고(\b → \y 등) 바꿀 수 없는 문법은 오류로 알린다.
 * column: 비교할 컬럼 이름 (그대로 넣는다)
 */
export function toSqlRegex(pattern: string, flags: string, dialect: RegexDialect, column: string): SqlRegex {
  const f = normFlags(flags);
  const tokens = tokenize(pattern, f);
  const notes: SqlNote[] = [];
  const note = (level: SqlNote['level'], text: string) => {
    if (!notes.some((n) => n.text === text)) notes.push({ level, text });
  };
  const has = (pred: (t: Token) => boolean) => tokens.some(pred);
  const hasBackref = has((t) => t.type === 'escape' && (t.kind === 'backref' || t.kind === 'namedBackref'));
  const bodies = groupBodies(tokens);
  const col = column.trim() || 'col';
  const i = f.includes('i');
  const m = f.includes('m');
  const s = f.includes('s');
  if (f.includes('y')) note('info', 'y(고정 위치) 플래그는 SQL 조건에는 뜻이 없어 뺐어요.');

  let out: string[] = [];
  if (dialect === 'mysql' || dialect === 'mariadb') {
    for (const t of tokens) {
      if (t.type === 'escape' && t.kind === 'unicodeBrace') out.push(`\\x{${t.value}}`);
      else if (dialect === 'mariadb' && t.type === 'escape' && t.kind === 'unicode4') {
        out.push(`\\x{${t.value}}`);
        note('info', 'MariaDB(PCRE2)는 \\uXXXX를 모르니 \\x{XXXX}로 바꿨어요.');
      } else out.push(t.raw);
    }
    for (const b of bodies) {
      if (b.open.kind !== 'lookbehind') continue;
      if (dialect === 'mysql' && hasUnbounded(b.body)) note('error', `뒤 탐색 ${b.open.raw}${rawOf(b.body)}) 안에 * 나 + 가 있어요. MySQL(ICU)은 길이가 정해지지 않은 뒤 탐색을 못 써요.`);
      if (dialect === 'mariadb' && hasVariable(b.body)) note('error', `뒤 탐색 ${b.open.raw}${rawOf(b.body)}) 의 길이가 고정돼 있지 않아요. MariaDB(PCRE)는 고정 길이 뒤 탐색만 써요.`);
    }
    if (dialect === 'mysql' && has((t) => t.type === 'escape' && t.kind === 'class' && (t.raw === '\\d' || t.raw === '\\D'))) {
      note('info', 'MySQL(ICU)의 \\d는 유니코드 숫자(Nd) 전체라, 자바스크립트와 달리 ٣ 같은 다른 숫자도 맞아요.');
    }
  } else if (dialect === 'postgresql') {
    const namedRefs = has((t) => t.type === 'escape' && t.kind === 'namedBackref');
    for (const t of tokens) {
      if (t.type === 'escape') {
        if (t.kind === 'boundary') {
          out.push(t.raw === '\\b' ? '\\y' : '\\Y');
          note('info', 'PostgreSQL에서 \\b는 백스페이스라, 단어 경계 \\b·\\B를 \\y·\\Y로 바꿨어요.');
          continue;
        }
        if (t.kind === 'unicodeBrace') {
          out.push('\\U' + t.value!.padStart(8, '0'));
          continue;
        }
        if (t.kind === 'hex') {
          out.push('\\u00' + t.value);
          note('info', 'PostgreSQL의 \\x는 뒤의 16진수를 모두 읽어서, \\xHH를 \\u00HH로 바꿨어요.');
          continue;
        }
        if (t.kind === 'namedBackref') note('error', `이름 역참조 ${t.raw}는 PostgreSQL에 없어요. 번호(\\1)로 바꿔 쓰세요.`);
        if (t.kind === 'property') note('error', `유니코드 속성 ${t.raw}는 PostgreSQL에 없어요.`);
      }
      if (t.type === 'open' && t.kind === 'named') {
        if (!namedRefs) {
          out.push('(');
          note('info', 'PostgreSQL에는 이름 붙은 그룹이 없어 (?<이름>…)을 번호 그룹 (…)으로 바꿨어요.');
          continue;
        }
        note('error', `이름 붙은 그룹 ${t.raw}는 PostgreSQL에 없어요.`);
      }
      if (t.type === 'open' && t.kind === 'modifier') note('error', `${t.raw}처럼 일부에만 플래그를 거는 문법은 PostgreSQL에 없어요.`);
      out.push(t.raw);
    }
    for (const b of bodies) {
      if ((b.open.kind === 'lookahead' || b.open.kind === 'lookbehind') && b.body.some((t) => t.type === 'escape' && (t.kind === 'backref' || t.kind === 'namedBackref'))) {
        note('error', 'PostgreSQL은 앞·뒤 탐색 안에 역참조(\\1)를 못 써요.');
      }
    }
    // 줄 처리: JS 기본(. 은 줄바꿈 제외, ^$는 전체 처음·끝)에 맞는 맨 앞 옵션
    const opt = s ? (m ? 'w' : '') : m ? 'n' : 'p';
    if (opt) out = [`(?${opt})`, ...out];
    if (!s && has((t) => t.type === 'classOpen' && t.negated)) {
      note('warn', `PostgreSQL의 (?${opt}) 모드에서는 [^…]도 줄바꿈과 맞지 않아요. 자바스크립트의 [^…]는 줄바꿈도 맞아요.`);
    }
  } else {
    // Oracle
    for (const t of tokens) {
      if (t.type === 'open') {
        if (t.kind === 'noncapture' || t.kind === 'named') {
          if (!hasBackref) {
            out.push('(');
            note('info', t.kind === 'named' ? 'Oracle에는 이름 붙은 그룹이 없어 (?<이름>…)을 번호 그룹 (…)으로 바꿨어요.' : 'Oracle에는 비캡처 그룹 (?:…)이 없어 번호 그룹 (…)으로 바꿨어요.');
            continue;
          }
          note('error', `${t.raw} 그룹은 Oracle에 없어요. 역참조가 있어 번호 그룹으로 바꾸면 번호가 달라져요.`);
        } else if (t.kind === 'lookahead' || t.kind === 'lookbehind') note('error', `앞·뒤 탐색 ${t.raw}는 Oracle에 없어요.`);
        else if (t.kind === 'modifier') note('error', `${t.raw}처럼 일부에만 플래그를 거는 문법은 Oracle에 없어요.`);
      }
      if (t.type === 'escape') {
        if (t.kind === 'boundary') note('error', `단어 경계 ${t.raw}는 Oracle에 없어요.`);
        else if (t.kind === 'namedBackref') note('error', `이름 역참조 ${t.raw}는 Oracle에 없어요.`);
        else if (t.kind === 'property') note('error', `유니코드 속성 ${t.raw}는 Oracle에 없어요. [[:alpha:]] 같은 POSIX 문자 클래스를 쓰세요.`);
        else if (t.kind === 'backref' && +t.value! > 9) note('error', `Oracle 역참조는 \\1~\\9까지예요 (${t.raw}).`);
        else if (['unicode4', 'unicodeBrace', 'hex', 'control', 'ctrlX'].includes(t.kind)) {
          note('warn', `${t.raw}는 Oracle 정규식 문서의 이스케이프 목록에 없어 다르게 읽힐 수 있어요. 탭·줄바꿈은 CHR(9)·CHR(10)을 이어 붙이는 방법이 있어요.`);
        }
      }
      out.push(t.raw);
    }
  }

  const pat = out.join('');
  let sql: string;
  if (dialect === 'mysql') sql = `WHERE REGEXP_LIKE(${col}, ${sqlString(pat, true)}, '${(i ? 'i' : 'c') + (m ? 'm' : '') + (s ? 'n' : '')}')`;
  else if (dialect === 'mariadb') {
    const on = (i ? 'i' : '') + (m ? 'm' : '') + (s ? 's' : '');
    const inline = `(?${on}${i ? '' : '-i'})`;
    sql = `WHERE ${col} REGEXP ${sqlString(inline + pat, true)}`;
    if (!i) note('info', 'MariaDB의 REGEXP는 collation에 따라 대소문자를 구분하지 않을 수 있어서, 패턴 앞에 (?-i)를 붙여 구분하게 했어요.');
    return { pattern: inline + pat, sql, notes };
  } else if (dialect === 'postgresql') sql = `WHERE ${col} ${i ? '~*' : '~'} ${sqlString(pat, false)}`;
  else sql = `WHERE REGEXP_LIKE(${col}, ${sqlString(pat, false)}, '${(i ? 'i' : 'c') + (m ? 'm' : '') + (s ? 'n' : '')}')`;
  return { pattern: pat, sql, notes };
}

// ── 예시 ────────────────────────────────────────────────────

export interface RegexExample {
  label: string;
  pattern: string;
  flags: string;
  text: string;
  replace?: string;
}

/** 자주 쓰는 패턴. 각 예시 글에서 실제로 찾히는지 tests/regex.test.ts가 확인한다 */
export const REGEX_EXAMPLES: RegexExample[] = [
  { label: '이메일', pattern: '[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+', flags: 'g', text: '문의: help@example.com, 담당자 kim.dba+alert@db-team.co.kr\n잘못된 주소: user@, @example.com' },
  { label: '휴대폰 번호', pattern: '01[016789]-?\\d{3,4}-?\\d{4}', flags: 'g', text: '연락처 010-1234-5678 / 01098765432\n사무실 02-123-4567' },
  { label: '날짜 (이름 붙은 그룹)', pattern: '(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})', flags: 'g', text: '배포일 2026-12-10, 점검일 2027-01-05', replace: '$<year>년 $<month>월 $<day>일' },
  { label: 'IPv4 주소', pattern: '\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\b', flags: 'g', text: 'db1 10.0.12.34 / vip 192.168.0.100\n잘못된 값 300.1.1.1' },
  { label: '한글만', pattern: '[가-힣]+', flags: 'g', text: 'MySQL 8.4 업그레이드 체크리스트 (v2)' },
  { label: '줄 끝 공백', pattern: '[ \\t]+$', flags: 'gm', text: 'SELECT *   \nFROM orders\t\nWHERE id = 1', replace: '' },
  { label: '슬로 쿼리 로그 시간', pattern: '^# Query_time: ([\\d.]+)\\s+Lock_time: ([\\d.]+)\\s+Rows_sent: (\\d+)\\s+Rows_examined: (\\d+)', flags: 'gm', text: '# Time: 2026-12-10T09:15:02.123456Z\n# Query_time: 3.204511  Lock_time: 0.000120 Rows_sent: 1  Rows_examined: 1048576\nSELECT COUNT(*) FROM orders WHERE memo LIKE \'%환불%\';\n# Query_time: 0.812300  Lock_time: 0.000098 Rows_sent: 20  Rows_examined: 52000' },
  { label: '겹친 단어', pattern: '\\b(\\w+)\\s+\\1\\b', flags: 'gi', text: 'This is is a test. The the index was rebuilt.', replace: '$1' },
  { label: 'HTML 태그 지우기', pattern: '<[^>]+>', flags: 'g', text: '<p>안녕하세요 <b>Toolbox</b>입니다.</p>', replace: '' },
];
