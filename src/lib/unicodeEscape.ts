// 유니코드 이스케이프 변환 (순수 함수)
//
// 형식별 근거 (2026-12 확인):
// - JSON(RFC 8259 7절): \uXXXX, BMP 밖 글자는 UTF-16 서로게이트 쌍 12글자. Java Properties.store도 Latin-1 밖 글자를 \uxxxx로
// - ECMAScript(MDN Lexical grammar): \u{…} 코드 포인트 이스케이프, 0~0x10FFFF
// - Python(Lexical analysis): \xhh, \uxxxx(4자리), \Uxxxxxxxx(8자리)
// - HTML(WHATWG 13.1.4): &#x16진수; &#10진수; 이름 참조는 ;로 끝남
// - CSS Syntax 3: \ + 16진수 1~6자리, 뒤의 공백 하나는 이스케이프에 포함
// - PostgreSQL 4.1.2.3: U&'…' 안에서 \XXXX·\+XXXXXX, 이스케이프 문자(\)는 두 번
// - Oracle UNISTR: '\xxxx'(UCS-2), 보조 문자는 서로게이트 두 단위, \는 두 번
// - SQL Server NCHAR(int): SC 데이터 정렬이 아니면 0~65535만(밖이면 NULL), SC면 0~0x10FFFF
// - MySQL: 문자 집합 도입부 + 16진수 리터럴 (_utf8mb4 X'…')

export type EscapeFormat = 'js' | 'es6' | 'python' | 'html-hex' | 'html-dec' | 'css' | 'utf8' | 'pg' | 'oracle' | 'mssql' | 'mysql';

export const ESCAPE_FORMATS: { id: EscapeFormat; label: string; example: string }[] = [
  { id: 'js', label: 'JavaScript·JSON·Java (.properties)', example: '\\uAC00' },
  { id: 'es6', label: 'JavaScript ES2015+', example: '\\u{AC00}' },
  { id: 'python', label: 'Python', example: '\\uAC00 · \\U0001F600' },
  { id: 'html-hex', label: 'HTML 16진수 참조', example: '&#xAC00;' },
  { id: 'html-dec', label: 'HTML 10진수 참조', example: '&#44032;' },
  { id: 'css', label: 'CSS', example: '\\AC00' },
  { id: 'utf8', label: 'UTF-8 바이트', example: '\\xEA\\xB0\\x80' },
  { id: 'pg', label: 'PostgreSQL', example: "U&'\\AC00'" },
  { id: 'oracle', label: 'Oracle', example: "UNISTR('\\AC00')" },
  { id: 'mssql', label: 'SQL Server', example: 'NCHAR(44032)' },
  { id: 'mysql', label: 'MySQL·MariaDB', example: "_utf8mb4 X'EAB080'" },
];

export interface EscapeOptions {
  /** ASCII 밖 글자만(기본) / 모든 글자 */
  all: boolean;
  lowercase: boolean;
}

const hexOf = (n: number, width: number, lower: boolean) => {
  const h = n.toString(16).padStart(width, '0');
  return lower ? h : h.toUpperCase();
};
const units = (cp: number): number[] => (cp > 0xffff ? [0xd800 + ((cp - 0x10000) >> 10), 0xdc00 + ((cp - 0x10000) & 0x3ff)] : [cp]);
const isHexDigit = (c: string | undefined) => !!c && /^[0-9a-fA-F]$/.test(c);

export interface EscapeResult {
  text: string;
  /** 이스케이프한 글자 수 */
  escaped: number;
  /** SQL Server: 0xFFFF를 넘는 글자 수 (SC 데이터 정렬이 아니면 NCHAR가 NULL) */
  supplementary: number;
}

/** 백슬래시가 이스케이프 문자인 형식: 원문의 \\는 \\\\로 적어야 다음 글자와 엮이지 않는다 */
const BACKSLASH_FORMATS = new Set<EscapeFormat>(['js', 'es6', 'python', 'css', 'utf8']);

/** 글자 하나를 이스케이프할지 */
const need = (cp: number, o: EscapeOptions) => o.all || cp > 0x7e || cp < 0x20;
/** 줄바꿈·탭은 ASCII 밖만 바꿀 때 그대로 둔다 */
const keepControl = (cp: number, o: EscapeOptions) => !o.all && (cp === 0x0a || cp === 0x0d || cp === 0x09);

export function escapeText(text: string, format: EscapeFormat, o: EscapeOptions): EscapeResult {
  const L = o.lowercase;
  const cps = Array.from(text, (c) => c.codePointAt(0)!);
  let escaped = 0;
  let supplementary = 0;

  if (format === 'mysql') {
    const bytes = new TextEncoder().encode(text);
    return { text: `_utf8mb4 X'${Array.from(bytes, (b) => hexOf(b, 2, L)).join('')}'`, escaped: cps.length, supplementary: 0 };
  }

  if (format === 'mssql') {
    // N'ASCII 부분' + NCHAR(코드) + … 로 잇는다
    const parts: string[] = [];
    let run = '';
    const flush = () => {
      if (run) parts.push(`N'${run.replace(/'/g, "''")}'`);
      run = '';
    };
    for (const cp of cps) {
      if (need(cp, o) && !keepControl(cp, o)) {
        flush();
        parts.push(`NCHAR(${cp})`);
        escaped++;
        if (cp > 0xffff) supplementary++;
      } else run += String.fromCodePoint(cp);
    }
    flush();
    return { text: parts.length ? parts.join(' + ') : "N''", escaped, supplementary };
  }

  let out = '';
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i];
    const ch = String.fromCodePoint(cp);
    if (!need(cp, o) || keepControl(cp, o)) {
      // SQL 문자열 안에서는 작은따옴표·이스케이프 문자를 두 번, 백슬래시가 이스케이프 문자인 형식은 \\로
      if ((format === 'pg' || format === 'oracle') && (ch === "'" || ch === '\\')) out += ch + ch;
      else if (ch === '\\' && BACKSLASH_FORMATS.has(format)) out += '\\\\';
      else out += ch;
      continue;
    }
    escaped++;
    switch (format) {
      case 'js':
        out += units(cp).map((u) => '\\u' + hexOf(u, 4, L)).join('');
        break;
      case 'es6':
        out += `\\u{${hexOf(cp, 1, L)}}`;
        break;
      case 'python':
        // \xhh도 되지만, 이어진 \xhh는 UTF-8 바이트와 헷갈려서 \u00hh로 쓴다
        out += cp <= 0xffff ? '\\u' + hexOf(cp, 4, L) : '\\U' + hexOf(cp, 8, L);
        break;
      case 'html-hex':
        out += `&#x${hexOf(cp, 1, L)};`;
        break;
      case 'html-dec':
        out += `&#${cp};`;
        break;
      case 'css': {
        out += '\\' + hexOf(cp, 1, L);
        const next = cps[i + 1] === undefined ? undefined : String.fromCodePoint(cps[i + 1]);
        // 다음 글자가 16진수 숫자나 공백이면 이스케이프 끝을 공백으로 표시 (공백 하나는 이스케이프에 먹힌다)
        if (isHexDigit(next) || next === ' ' || next === '\t' || next === '\n') out += ' ';
        break;
      }
      case 'utf8':
        out += Array.from(new TextEncoder().encode(ch), (b) => '\\x' + hexOf(b, 2, L)).join('');
        break;
      case 'pg':
        out += cp > 0xffff ? '\\+' + hexOf(cp, 6, L) : '\\' + hexOf(cp, 4, L);
        break;
      case 'oracle':
        out += units(cp).map((u) => '\\' + hexOf(u, 4, L)).join('');
        break;
    }
  }
  if (format === 'pg') out = `U&'${out}'`;
  if (format === 'oracle') out = `UNISTR('${out}')`;
  return { text: out, escaped, supplementary };
}

// ── 풀기 ────────────────────────────────────────────────────

export interface UnescapeOptions {
  /** \n \t \r \0 \\ \" \' \/ 도 푼다 */
  controls: boolean;
  /** CSS 이스케이프(\AC00)도 푼다. 윈도 경로(C:\dev)가 깨질 수 있어 기본은 끈다 */
  css: boolean;
}

export type UnescapeKind = 'u4' | 'u-brace' | 'U8' | 'x-bytes' | 'html-hex' | 'html-dec' | 'html-named' | 'control' | 'css' | 'pg' | 'oracle' | 'mssql' | 'mysql';

export const UNESCAPE_LABEL: Record<UnescapeKind, string> = {
  u4: '\\uXXXX',
  'u-brace': '\\u{…}',
  U8: '\\UXXXXXXXX',
  'x-bytes': '\\xHH',
  'html-hex': '&#x…;',
  'html-dec': '&#…;',
  'html-named': '&amp; 같은 이름 참조',
  control: '\\n·\\t 등',
  css: 'CSS \\HHHH',
  pg: "PostgreSQL U&'…'",
  oracle: "Oracle UNISTR('…')",
  mssql: 'SQL Server NCHAR()',
  mysql: "MySQL X'…'",
};

export interface UnescapeResult {
  text: string;
  counts: Partial<Record<UnescapeKind, number>>;
  /** 짝이 없는 서로게이트라 �로 바꾼 개수 */
  lone: number;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const CONTROL: Record<string, string> = { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', '"': '"', "'": "'", '/': '/', b: '\b', f: '\f', v: '\v' };

/** UTF-16 단위 목록 → 문자열. 짝 없는 서로게이트는 � */
function fromUnits(us: number[], count: { lone: number }): string {
  let s = '';
  for (let i = 0; i < us.length; i++) {
    const u = us[i];
    if (u >= 0xd800 && u <= 0xdbff && us[i + 1] >= 0xdc00 && us[i + 1] <= 0xdfff) {
      s += String.fromCodePoint(0x10000 + ((u - 0xd800) << 10) + (us[i + 1] - 0xdc00));
      i++;
    } else if (u >= 0xd800 && u <= 0xdfff) {
      s += '\ufffd';
      count.lone++;
    } else s += String.fromCharCode(u);
  }
  return s;
}

const cpChar = (cp: number, count: { lone: number }) => {
  if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
    count.lone++;
    return '\ufffd';
  }
  return String.fromCodePoint(cp);
};

/** SQL 식 하나로 된 입력이면(U&'…', UNISTR('…'), N'…' + NCHAR(…), _utf8mb4 X'…') 그것만 푼다 */
function unescapeSql(input: string, count: { lone: number }): { text: string; kind: UnescapeKind } | null {
  const s = input.trim();
  let m: RegExpExecArray | null;
  if ((m = /^[uU]&'((?:[^']|'')*)'$/.exec(s))) {
    const body = m[1].replace(/''/g, "'");
    const us: number[] = [];
    let text = '';
    const flushUnits = () => {
      if (us.length) text += fromUnits(us.splice(0), count);
    };
    for (let i = 0; i < body.length; i++) {
      if (body[i] === '\\') {
        if (body[i + 1] === '\\') {
          flushUnits();
          text += '\\';
          i++;
        } else if (body[i + 1] === '+' && /^[0-9a-fA-F]{6}$/.test(body.slice(i + 2, i + 8))) {
          const cp = parseInt(body.slice(i + 2, i + 8), 16);
          if (cp <= 0xffff) us.push(cp);
          else {
            flushUnits();
            text += cpChar(cp, count);
          }
          i += 7;
        } else if (/^[0-9a-fA-F]{4}$/.test(body.slice(i + 1, i + 5))) {
          us.push(parseInt(body.slice(i + 1, i + 5), 16));
          i += 4;
        } else {
          flushUnits();
          text += '\\';
        }
      } else {
        flushUnits();
        text += body[i];
      }
    }
    flushUnits();
    return { text, kind: 'pg' };
  }
  if ((m = /^UNISTR\s*\(\s*'((?:[^']|'')*)'\s*\)$/i.exec(s))) {
    const body = m[1].replace(/''/g, "'");
    const us: number[] = [];
    let text = '';
    for (let i = 0; i < body.length; i++) {
      if (body[i] === '\\' && body[i + 1] === '\\') {
        text += fromUnits(us.splice(0), count) + '\\';
        i++;
      } else if (body[i] === '\\' && /^[0-9a-fA-F]{4}$/.test(body.slice(i + 1, i + 5))) {
        us.push(parseInt(body.slice(i + 1, i + 5), 16));
        i += 4;
      } else text += fromUnits(us.splice(0), count) + body[i];
    }
    return { text: text + fromUnits(us, count), kind: 'oracle' };
  }
  if ((m = /^_utf8mb4\s*(?:[xX]'([0-9a-fA-F]*)'|0x([0-9a-fA-F]*))$/.exec(s))) {
    const hex = m[1] ?? m[2];
    if (hex.length % 2) return null;
    const bytes = new Uint8Array(hex.length / 2).map((_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
    return { text: new TextDecoder().decode(bytes), kind: 'mysql' };
  }
  const part = /\s*(?:N?'((?:[^']|'')*)'|NCHAR\s*\(\s*(0x[0-9a-fA-F]+|\d+)\s*\))\s*/iy;
  if (/^\s*(?:N?'|NCHAR\s*\()/i.test(s) && /NCHAR\s*\(/i.test(s)) {
    let pos = 0;
    let text = '';
    for (;;) {
      part.lastIndex = pos;
      const p = part.exec(s);
      if (!p) return null;
      text += p[1] !== undefined ? p[1].replace(/''/g, "'") : cpChar(Number(p[2]), count);
      pos = part.lastIndex;
      if (pos >= s.length) break;
      if (s[pos] !== '+') return null;
      pos++;
    }
    return { text, kind: 'mssql' };
  }
  return null;
}

export function unescapeText(input: string, o: UnescapeOptions): UnescapeResult {
  const counts: Partial<Record<UnescapeKind, number>> = {};
  const count = { lone: 0 };
  const hit = (k: UnescapeKind, n = 1) => (counts[k] = (counts[k] ?? 0) + n);

  const sql = unescapeSql(input, count);
  if (sql) {
    hit(sql.kind);
    return { text: sql.text, counts, lone: count.lone };
  }

  let out = '';
  let units: number[] = []; // 이어지는 \uXXXX (서로게이트 쌍을 합치려고)
  const flush = () => {
    if (units.length) out += fromUnits(units, count);
    units = [];
  };
  const s = input;
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === '\\') {
      const n = s[i + 1];
      let m: RegExpExecArray | null;
      if (n === 'u' && s[i + 2] === '{' && (m = /^\\u\{([0-9a-fA-F]{1,6})\}/.exec(s.slice(i, i + 10)))) {
        flush();
        out += cpChar(parseInt(m[1], 16), count);
        hit('u-brace');
        i += m[0].length;
        continue;
      }
      if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) {
        units.push(parseInt(s.slice(i + 2, i + 6), 16));
        hit('u4');
        i += 6;
        continue;
      }
      if (n === 'U' && /^[0-9a-fA-F]{8}$/.test(s.slice(i + 2, i + 10))) {
        flush();
        out += cpChar(parseInt(s.slice(i + 2, i + 10), 16), count);
        hit('U8');
        i += 10;
        continue;
      }
      if (n === 'x' && /^[0-9a-fA-F]{2}$/.test(s.slice(i + 2, i + 4))) {
        // 이어지는 \xHH를 모아 UTF-8로 풀어 보고, 안 되면 바이트 값 = 코드 포인트(Python 문자열과 같게)
        flush();
        const bytes: number[] = [];
        let j = i;
        while (s[j] === '\\' && s[j + 1] === 'x' && /^[0-9a-fA-F]{2}$/.test(s.slice(j + 2, j + 4))) {
          bytes.push(parseInt(s.slice(j + 2, j + 4), 16));
          j += 4;
        }
        let text: string;
        try {
          text = bytes.some((b) => b > 0x7f) ? new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes)) : String.fromCharCode(...bytes);
        } catch {
          text = String.fromCharCode(...bytes);
        }
        out += text;
        hit('x-bytes', bytes.length);
        i = j;
        continue;
      }
      if (o.css && (m = /^\\([0-9a-fA-F]{1,6})[ \t\n]?/.exec(s.slice(i, i + 8)))) {
        flush();
        out += cpChar(parseInt(m[1], 16), count);
        hit('css');
        i += m[0].length;
        continue;
      }
      if (o.controls && n !== undefined && n in CONTROL) {
        flush();
        out += CONTROL[n];
        hit('control');
        i += 2;
        continue;
      }
    } else if (c === '&') {
      const m = /^&(?:#[xX]([0-9a-fA-F]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos|nbsp));/.exec(s.slice(i, i + 12));
      if (m) {
        flush();
        if (m[1]) {
          out += cpChar(parseInt(m[1], 16), count);
          hit('html-hex');
        } else if (m[2]) {
          out += cpChar(Number(m[2]), count);
          hit('html-dec');
        } else {
          out += NAMED[m[3]];
          hit('html-named');
        }
        i += m[0].length;
        continue;
      }
    }
    flush();
    out += c;
    i++;
  }
  flush();
  return { text: out, counts, lone: count.lone };
}
