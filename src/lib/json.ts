// JSON 파싱·정리

export type JsonParseResult =
  | { ok: true; value: unknown }
  | { ok: false; message: string; line?: number; column?: number };

/** 오류 위치(line/column)까지 뽑아 주는 JSON.parse 래퍼 */
export function parseJson(text: string): JsonParseResult {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // V8 메시지 형식: '... at position 12 (line 2 column 5)' 또는 '... at position 12'
    const lc = /line (\d+) column (\d+)/.exec(message);
    if (lc) return { ok: false, message, line: Number(lc[1]), column: Number(lc[2]) };
    const pos = /position (\d+)/.exec(message);
    const idx = pos ? Number(pos[1]) : locateJsonError(text);
    if (idx !== null) {
      const lines = text.slice(0, idx).split('\n');
      return { ok: false, message, line: lines.length, column: lines[lines.length - 1].length + 1 };
    }
    return { ok: false, message };
  }
}

const NUMBER_RE = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

/**
 * JSON 문법 오류가 처음 나는 위치(문자 인덱스). 올바르면 null.
 * 브라우저마다 JSON.parse 오류 메시지에 위치가 없을 때가 있어서 직접 훑는다.
 */
export function locateJsonError(s: string): number | null {
  let i = 0;
  const ws = () => {
    while (i < s.length && (s[i] === ' ' || s[i] === '\t' || s[i] === '\n' || s[i] === '\r')) i++;
  };
  const fail = (): never => {
    throw i;
  };
  const str = () => {
    i++; // 여는 따옴표
    while (i < s.length) {
      const ch = s[i];
      if (ch === '"') {
        i++;
        return;
      }
      if (ch === '\\') {
        const n = s[i + 1];
        if (n !== undefined && '"\\/bfnrt'.includes(n)) i += 2;
        else if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) i += 6;
        else fail();
        continue;
      }
      if (ch < ' ') fail(); // 문자열 안의 줄바꿈 등 제어 문자
      i++;
    }
    fail();
  };
  const value = (): void => {
    ws();
    const c = s[i];
    if (c === '{') {
      i++;
      ws();
      if (s[i] === '}') return void i++;
      for (;;) {
        ws();
        if (s[i] !== '"') fail();
        str();
        ws();
        if (s[i] !== ':') fail();
        i++;
        value();
        ws();
        if (s[i] === ',') { i++; continue; }
        if (s[i] === '}') return void i++;
        fail();
      }
    }
    if (c === '[') {
      i++;
      ws();
      if (s[i] === ']') return void i++;
      for (;;) {
        value();
        ws();
        if (s[i] === ',') { i++; continue; }
        if (s[i] === ']') return void i++;
        fail();
      }
    }
    if (c === '"') return str();
    if (c === '-' || (c >= '0' && c <= '9')) {
      NUMBER_RE.lastIndex = i;
      const m = NUMBER_RE.exec(s);
      if (!m) fail();
      i += m![0].length;
      return;
    }
    for (const lit of ['true', 'false', 'null']) {
      if (s.startsWith(lit, i)) {
        i += lit.length;
        return;
      }
    }
    fail();
  };
  try {
    value();
    ws();
    if (i < s.length) fail();
    return null;
  } catch (e) {
    return typeof e === 'number' ? e : null; // 너무 깊은 중첩(RangeError)은 위치 없이
  }
}

/** 객체 키를 재귀적으로 정렬 */
export function sortKeysDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.keys(v as Record<string, unknown>)
        .sort()
        .map((k) => [k, sortKeysDeep((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

export type Indent = 2 | 4 | 'tab' | 'minify';

export function stringifyJson(value: unknown, indent: Indent, sortKeys = false): string {
  const v = sortKeys ? sortKeysDeep(value) : value;
  if (indent === 'minify') return JSON.stringify(v);
  return JSON.stringify(v, null, indent === 'tab' ? '\t' : indent);
}
