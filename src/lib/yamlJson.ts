// YAML ↔ JSON 변환 (순수 함수, yaml 라이브러리 2.x)
//
// 근거 (2026-12 확인):
// - YAML 1.2.2 스펙: 1.2는 JSON의 엄격한 상위 집합이 목표였고 문제 많던 암시적 타입을 뺐다. 코어 스키마의 불리언은
//   true|True|TRUE|false|False|FALSE, 8진수는 0o…, 들여쓰기에 탭 금지
// - YAML 1.1 타입(yaml.org/type): bool은 y|Y|yes|Yes|YES|n|N|no|No|NO|true…|on|On|ON|off|Off|OFF,
//   int는 0으로 시작하면 8진수·0b 2진수·190:20:30 같은 60진수·_ 무시, timestamp, << 병합 키
// - PyYAML: "complete YAML 1.1 parser" (pyyaml.org)
// - yaml 라이브러리 옵션: version 기본 '1.2', intAsBigInt, merge, maxAliasCount 기본 100(별칭 폭탄 방지), lineWidth 0은 접기 끔
import YAML, { isScalar, visit } from 'yaml';
import { parseJson } from './json';

export type YamlVersion = '1.1' | '1.2';
export type JsonIndent = 2 | 4 | 'tab' | 'min';

export interface YamlIssue {
  code: string;
  line?: number;
  col?: number;
  /** 한국어 설명 (없으면 원래 메시지) */
  hint: string;
  message: string;
}

/** yaml 라이브러리 오류 코드 → 한국어 설명 (라이브러리 문서의 오류 코드 표 기준) */
const CODE_HINT: Record<string, string> = {
  BAD_INDENT: '들여쓰기가 맞지 않아요. 같은 단계의 항목은 같은 칸에서 시작해야 해요',
  TAB_AS_INDENT: '들여쓰기에 탭을 쓸 수 없어요. 스페이스로 바꾸세요',
  DUPLICATE_KEY: '같은 키가 두 번 나와요',
  BLOCK_AS_IMPLICIT_KEY: '들여쓰기가 틀렸거나 a: b: c처럼 키와 값이 헷갈리는 줄이 있어요',
  MULTILINE_IMPLICIT_KEY: '키는 한 줄이어야 해요. 값 안에 ": "(콜론+공백)가 있으면 따옴표로 감싸세요',
  MISSING_CHAR: '닫는 괄호·따옴표 같은 글자가 빠졌어요',
  BAD_SCALAR_START: '@ 나 ` 로 시작하는 값은 따옴표로 감싸야 해요',
  BAD_DQ_ESCAPE: '큰따옴표 안의 \\ 이스케이프가 잘못됐어요',
  BAD_ALIAS: '별칭(*이름)이 잘못됐어요',
  BLOCK_IN_FLOW: '[ ] { } 안에는 블록 문법(- 목록, 들여쓴 키)을 쓸 수 없어요',
  UNEXPECTED_TOKEN: '이 자리에 올 수 없는 글자가 있어요',
  KEY_OVER_1024_CHARS: '키가 너무 길어요 (콜론까지 1,024자 이내)',
  MULTIPLE_ANCHORS: '한 값에 앵커(&)가 두 개 있어요',
  MULTIPLE_TAGS: '한 값에 태그(!)가 두 개 있어요',
  BAD_DIRECTIVE: '%YAML·%TAG 지시문만 쓸 수 있어요',
  TAG_RESOLVE_FAILED: '태그(!!int 등)대로 값을 읽지 못했어요',
};

function issueOf(e: { code: string; message: string; linePos?: [{ line: number; col: number }, ...unknown[]] }): YamlIssue {
  const pos = e.linePos?.[0];
  const message = e.message.split('\n')[0];
  return { code: e.code, line: pos?.line, col: pos?.col, hint: CODE_HINT[e.code] ?? message, message };
}

// ── JSON 쓰기 (BigInt는 자릿수 그대로) ─────────────────────

export interface JsonOut {
  text: string;
  /** JSON에 없는 NaN·Infinity라 null로 바꾼 개수 */
  nonFinite: number;
  /** !!binary 값을 Base64 문자열로 바꾼 개수 */
  binary: number;
}

const b64 = (u: Uint8Array) => {
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s);
};

export function toJsonText(value: unknown, indent: JsonIndent): JsonOut {
  const marker = '\uE000BIGINT' + Math.random().toString(36).slice(2, 8) + ':';
  let nonFinite = 0;
  let binary = 0;
  const space = indent === 'min' ? undefined : indent === 'tab' ? '\t' : indent;
  const json = JSON.stringify(
    value,
    function (this: Record<string, unknown>, k, v) {
      // toJSON 전의 값(this[k])으로 본다: node의 Buffer는 toJSON이 있어서 v로는 바이너리인지 모른다
      const raw = k === '' ? v : this[k];
      if (raw instanceof Uint8Array) {
        binary++;
        return b64(raw);
      }
      if (typeof v === 'bigint') return marker + v.toString();
      if (typeof v === 'number' && !Number.isFinite(v)) {
        nonFinite++;
        return null;
      }
      return v;
    },
    space,
  );
  const text = (json ?? 'null').replace(new RegExp(`"${marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(-?\\d+)"`, 'g'), '$1');
  return { text, nonFinite, binary };
}

// ── 두 버전 비교 ────────────────────────────────────────────

export interface VersionDiff {
  path: string;
  /** 1.2로 읽은 값 (키가 없으면 undefined) */
  v12: unknown;
  v11: unknown;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && !(v instanceof Uint8Array);
const keyPath = (base: string, k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? (base ? `${base}.${k}` : k) : `${base}[${JSON.stringify(k)}]`);
const same = (a: unknown, b: unknown) => {
  const norm = (v: unknown) =>
    typeof v === 'bigint' ? `${v}n` : v instanceof Date ? `date:${v.toISOString()}` : v instanceof Uint8Array ? `bin:${b64(v)}` : typeof v === 'number' && Number.isNaN(v) ? 'NaN' : v;
  return Object.is(norm(a), norm(b));
};

/** 1.2로 읽은 값과 1.1로 읽은 값이 다른 곳 (최대 limit개) */
export function diffValues(a: unknown, b: unknown, path = '', out: VersionDiff[] = [], limit = 30): VersionDiff[] {
  if (out.length >= limit) return out;
  if (isPlainObject(a) && isPlainObject(b)) {
    for (const k of Object.keys(a)) {
      if (!(k in b)) out.push({ path: keyPath(path, k), v12: a[k], v11: undefined });
      else diffValues(a[k], b[k], keyPath(path, k), out, limit);
      if (out.length >= limit) return out;
    }
    for (const k of Object.keys(b)) if (!(k in a) && out.length < limit) out.push({ path: keyPath(path, k), v12: undefined, v11: b[k] });
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n && out.length < limit; i++) diffValues(a[i], b[i], `${path}[${i}]`, out, limit);
    return out;
  }
  if (!same(a, b)) out.push({ path: path || '(전체)', v12: a, v11: b });
  return out;
}

/** 비교 표에 보여 줄 값 모양: 문자열 "NO", 불리언 false, 숫자 493, 날짜 … */
export function describeValue(v: unknown): string {
  if (v === undefined) return '(키 없음)';
  if (v === null) return 'null';
  if (typeof v === 'string') return `문자열 ${JSON.stringify(v)}`;
  if (typeof v === 'boolean') return `불리언 ${v}`;
  if (typeof v === 'number' || typeof v === 'bigint') return `숫자 ${v}`;
  if (v instanceof Date) return `날짜 ${v.toISOString()}`;
  if (Array.isArray(v)) return `목록 (${v.length}개)`;
  if (v instanceof Uint8Array) return `바이너리 (${v.length}바이트)`;
  return `객체 (키 ${Object.keys(v as object).length}개)`;
}

// ── YAML → JSON ─────────────────────────────────────────────

export type YamlToJson =
  | ({ ok: true; docs: number; diffs: VersionDiff[]; warnings: string[] } & JsonOut)
  | { ok: false; errors: YamlIssue[] };

function readYaml(text: string, version: YamlVersion): { values: unknown[]; errors: YamlIssue[]; warnings: string[] } {
  const docs = YAML.parseAllDocuments(text, { version, intAsBigInt: true, merge: true, prettyErrors: true });
  const list = Array.isArray(docs) ? docs : [];
  const errors = list.flatMap((d) => d.errors.map(issueOf));
  const warnings = list.flatMap((d) => d.warnings.map((w) => w.message.split('\n')[0]));
  if (errors.length) return { values: [], errors, warnings };
  try {
    return { values: list.map((d) => d.toJS({ maxAliasCount: 100 })), errors: [], warnings };
  } catch (e) {
    const msg = (e as Error).message;
    const bomb = /alias count/i.test(msg);
    return { values: [], errors: [{ code: bomb ? 'ALIAS_COUNT' : 'TO_JS', hint: bomb ? '별칭(*이름)이 너무 많이 펼쳐져요. 별칭 폭탄 같은 입력을 막으려고 100개까지만 펼쳐요' : msg, message: msg }], warnings };
  }
}

/** 문서가 여러 개(---)면 JSON 배열로 */
export function yamlToJson(text: string, version: YamlVersion, indent: JsonIndent): YamlToJson {
  const main = readYaml(text, version);
  if (main.errors.length) return { ok: false, errors: main.errors.slice(0, 10) };
  // 문서가 없으면(주석만) null, 하나면 그 값, 여럿이면 배열
  const pick = (vs: unknown[]) => (vs.length === 0 ? null : vs.length === 1 ? vs[0] : vs);
  const value = pick(main.values);
  const other = readYaml(text, version === '1.2' ? '1.1' : '1.2');
  const otherValue = pick(other.values);
  const diffs = other.errors.length ? [] : version === '1.2' ? diffValues(value, otherValue) : diffValues(otherValue, value);
  return { ok: true, docs: main.values.length, diffs, warnings: main.warnings, ...toJsonText(value, indent) };
}

// ── JSON → YAML ─────────────────────────────────────────────

export interface JsonToYamlOptions {
  indent: 2 | 4;
  sortKeys: boolean;
  /** 1.1 파서(PyYAML 등)로 읽어도 같은 값이 되게, 헷갈리는 문자열을 따옴표로 감싼다 */
  safe: boolean;
  /** 최상위가 배열이면 항목마다 --- 문서로 나눈다 */
  splitDocs: boolean;
}

export type JsonToYaml = { ok: true; yaml: string; quoted: number; docs: number } | { ok: false; message: string; line?: number; column?: number };

const ambiguityCache = new Map<string, boolean>();
/** 따옴표 없이 쓰면 1.1이나 1.2에서 문자열이 아닌 값(또는 다른 문자열)으로 읽히는지 */
export function isAmbiguous(s: string): boolean {
  if (s.includes('\n')) return false;
  const hit = ambiguityCache.get(s);
  if (hit !== undefined) return hit;
  const res = (['1.1', '1.2'] as const).some((version) => {
    try {
      return YAML.parse(s, { version }) !== s;
    } catch {
      return true;
    }
  });
  if (ambiguityCache.size > 5000) ambiguityCache.clear();
  ambiguityCache.set(s, res);
  return res;
}

function toYamlDoc(value: unknown, o: JsonToYamlOptions): { text: string; quoted: number } {
  const doc = new YAML.Document(value, { sortMapEntries: o.sortKeys });
  let quoted = 0;
  if (o.safe) {
    visit(doc, {
      Scalar(_key, node) {
        if (isScalar(node) && typeof node.value === 'string' && isAmbiguous(node.value)) {
          node.type = 'QUOTE_DOUBLE';
          quoted++;
        }
      },
    });
  }
  return { text: doc.toString({ indent: o.indent, lineWidth: 0 }), quoted };
}

export function jsonToYaml(text: string, o: JsonToYamlOptions): JsonToYaml {
  const check = parseJson(text);
  if (!check.ok) return { ok: false, message: check.message, line: check.line, column: check.column };
  // 값은 yaml로 다시 읽는다: JSON은 YAML 1.2의 부분집합이고, 2^53을 넘는 정수도 자릿수 그대로(BigInt) 남길 수 있다
  const value = YAML.parse(text, { intAsBigInt: true, uniqueKeys: false });
  if (o.splitDocs && Array.isArray(value)) {
    let quoted = 0;
    const parts = value.map((v) => {
      const r = toYamlDoc(v, o);
      quoted += r.quoted;
      return r.text;
    });
    return { ok: true, yaml: parts.map((p) => '---\n' + p).join(''), quoted, docs: parts.length };
  }
  const r = toYamlDoc(value, o);
  return { ok: true, yaml: r.text, quoted: r.quoted, docs: 1 };
}
