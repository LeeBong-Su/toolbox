// UUID·ULID 만들기와 분석 (RFC 9562). 생성은 uuid 패키지, 분석·변환은 직접 구현
import { MAX, NIL, v1, v3, v4, v5, v6, v7 } from 'uuid';

export type UuidKind = 'v4' | 'v7' | 'v1' | 'v6' | 'v5' | 'v3' | 'ulid' | 'nil' | 'max';

export const KIND_INFO: Record<UuidKind, { label: string; desc: string }> = {
  v4: { label: 'v4', desc: '완전 무작위. 가장 많이 쓰는 형식' },
  v7: { label: 'v7', desc: '시간순 + 무작위. DB 기본키로 쓰면 인덱스가 덜 흩어져요' },
  v1: { label: 'v1', desc: '시간 + 노드(무작위). 오래된 방식' },
  v6: { label: 'v6', desc: 'v1을 시간순으로 정렬되게 재배열한 것' },
  v5: { label: 'v5', desc: '이름 기반(SHA-1). 같은 네임스페이스·이름이면 항상 같은 값' },
  v3: { label: 'v3', desc: '이름 기반(MD5). v5의 옛 버전' },
  ulid: { label: 'ULID', desc: '26자 시간순 ID (Crockford Base32)' },
  nil: { label: 'NIL', desc: '모든 비트가 0' },
  max: { label: 'MAX', desc: '모든 비트가 1' },
};

/** RFC 9562 부록의 표준 네임스페이스 */
export const NAMESPACES = {
  DNS: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
  URL: '6ba7b811-9dad-11d1-80b4-00c04fd430c8',
  OID: '6ba7b812-9dad-11d1-80b4-00c04fd430c8',
  X500: '6ba7b814-9dad-11d1-80b4-00c04fd430c8',
} as const;

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const MAX_COUNT = 1000;

// ── ULID ──
let lastUlid: { ms: number; rand: bigint } | null = null;

function randomBits80(): bigint {
  const b = crypto.getRandomValues(new Uint8Array(10));
  return b.reduce((n, x) => (n << 8n) | BigInt(x), 0n);
}

/** 128비트 정수 → ULID 26자 */
export function bigintToUlid(n: bigint): string {
  let s = '';
  for (let i = 0; i < 26; i++) {
    s = CROCKFORD[Number(n & 31n)] + s;
    n >>= 5n;
  }
  return s;
}

/** 단조 증가 ULID: 같은 ms 안에서는 무작위 부분을 1씩 올려 정렬 순서를 지킨다 */
export function ulid(now = Date.now()): string {
  let rand: bigint;
  if (lastUlid && lastUlid.ms === now && lastUlid.rand < (1n << 80n) - 1n) rand = lastUlid.rand + 1n;
  else rand = randomBits80();
  lastUlid = { ms: now, rand };
  return bigintToUlid((BigInt(now) << 80n) | rand);
}

// ── 생성 ──
export interface GenerateOptions {
  count?: number;
  /** v3·v5: 네임스페이스 UUID */
  namespace?: string;
  /** v3·v5: 이름 목록 (이름마다 UUID 하나) */
  names?: string[];
}

export function generate(kind: UuidKind, opt: GenerateOptions = {}): string[] {
  if (kind === 'v3' || kind === 'v5') {
    const ns = opt.namespace?.trim() ?? '';
    if (!isUuid(ns)) throw new Error('네임스페이스는 UUID 형식이어야 해요');
    const names = opt.names ?? [];
    if (!names.length) throw new Error('이름을 한 줄에 하나씩 넣어 주세요');
    if (names.length > MAX_COUNT) throw new Error(`이름은 ${MAX_COUNT}개까지 넣을 수 있어요`);
    const fn = kind === 'v5' ? v5 : v3;
    return names.map((n) => fn(n, ns.toLowerCase()));
  }
  const count = Math.min(Math.max(1, Math.floor(opt.count ?? 1)), MAX_COUNT);
  const make: Record<Exclude<UuidKind, 'v3' | 'v5'>, () => string> = { v4, v7, v1, v6, ulid: () => ulid(), nil: () => NIL, max: () => MAX };
  // uuid 함수는 (options, buf, offset)을 받아서 map 콜백 인자(값, 인덱스)를 그대로 넘기면 안 된다
  return Array.from({ length: count }, () => make[kind]());
}

// ── 표기 ──
export interface FormatOptions {
  upper?: boolean;
  hyphens?: boolean;
  braces?: boolean;
}

export function formatUuid(u: string, o: FormatOptions = {}): string {
  if (u.length === 26) return u; // ULID는 정해진 표기 그대로
  let s = u.toLowerCase();
  if (o.hyphens === false) s = s.replace(/-/g, '');
  if (o.upper) s = s.toUpperCase();
  return o.braces ? `{${s}}` : s;
}

export type JoinMode = 'lines' | 'comma' | 'quoted' | 'json';
export const JOIN_LABEL: Record<JoinMode, string> = { lines: '줄마다', comma: '쉼표', quoted: "SQL 'a', 'b'", json: 'JSON 배열' };

export function joinList(list: string[], mode: JoinMode): string {
  if (mode === 'comma') return list.join(', ');
  if (mode === 'quoted') return list.map((s) => `'${s}'`).join(',\n');
  if (mode === 'json') return JSON.stringify(list, null, 2);
  return list.join('\n');
}

// ── 분석 ──
const HEX32 = /^[0-9a-f]{32}$/i;
export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s.trim());

export type Variant = 'NCS' | 'RFC 9562' | 'Microsoft' | 'Future';

export interface UuidInfo {
  /** 입력이 어떤 표기였는지 */
  inputForm: 'UUID' | 'ULID' | 'Base64' | 'hex';
  canonical: string;
  variant: Variant;
  version: number | null;
  versionLabel: string;
  /** 시간이 들어 있는 형식(v1·v6·v7·ULID)의 Unix ms */
  timeMs?: number;
  /** v1·v6: ms 아래 100ns 단위 (0~9999) */
  subMs100ns?: number;
  clockSeq?: number;
  node?: string;
  /** node의 멀티캐스트 비트가 켜져 있으면 MAC이 아니라 무작위 값 */
  nodeRandom?: boolean;
  forms: { label: string; value: string; note?: string }[];
}

const hexToBytes = (h: string) => Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16));
const bytesToHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const hyphenate = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
const toBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

function ulidToHex(s: string): string | null {
  const t = s.toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0');
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(t)) return null;
  if (t[0] > '7') throw new Error('ULID 첫 글자는 0~7이어야 해요 (128비트를 넘어요)');
  let n = 0n;
  for (const c of t) n = n * 32n + BigInt(CROCKFORD.indexOf(c));
  return n.toString(16).padStart(32, '0');
}

/** .NET Guid·SQL Server uniqueidentifier의 바이트 순서 (앞 세 묶음이 리틀엔디언) */
export function toMixedEndianHex(hex: string): string {
  const b = hexToBytes(hex);
  const order = [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15];
  return bytesToHex(Uint8Array.from(order, (i) => b[i]));
}

/** MySQL UUID_TO_BIN(uuid, 1): time_low와 time_high 자리를 바꿔 v1을 시간순으로 */
export const mysqlSwap = (hex: string) => hex.slice(12, 16) + hex.slice(8, 12) + hex.slice(0, 8) + hex.slice(16);

const GREGORIAN_OFFSET = 0x01b21dd213814000n; // 1582-10-15 ~ 1970-01-01 (100ns 단위)

export function parseUuid(input: string): UuidInfo {
  let s = input.trim().replace(/^urn:uuid:/i, '').replace(/^\{(.*)\}$/, '$1').replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1').trim();
  let inputForm: UuidInfo['inputForm'] = 'UUID';
  let hex: string;
  if (isUuid(s)) hex = s.replace(/-/g, '').toLowerCase();
  else if (/^(0x|x')?[0-9a-f]{32}'?$/i.test(s)) {
    hex = s.replace(/^0x|^x'|'$/gi, '').toLowerCase();
    inputForm = 'hex';
  } else if (s.length === 26 && ulidToHex(s)) {
    hex = ulidToHex(s)!;
    inputForm = 'ULID';
  } else if (/^[A-Za-z0-9+/_-]{22}(==)?$/.test(s)) {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(24, '='));
    hex = bytesToHex(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    inputForm = 'Base64';
  } else {
    throw new Error('UUID(8-4-4-4-12), 하이픈 없는 32자리 16진수, ULID(26자), Base64(22자) 중 하나를 넣어 주세요');
  }
  if (!HEX32.test(hex)) throw new Error('16바이트가 아니에요');

  const canonical = hyphenate(hex);
  const v8 = parseInt(hex[16], 16);
  const variant: Variant = v8 < 8 ? 'NCS' : v8 < 12 ? 'RFC 9562' : v8 < 14 ? 'Microsoft' : 'Future';
  let version: number | null = variant === 'RFC 9562' ? parseInt(hex[12], 16) : null;
  let versionLabel = version !== null ? `v${version}` : `${variant} 변형`;
  if (hex === '0'.repeat(32)) [version, versionLabel] = [null, 'NIL'];
  if (hex === 'f'.repeat(32)) [version, versionLabel] = [null, 'MAX'];
  const info: UuidInfo = { inputForm, canonical, variant, version, versionLabel, forms: [] };

  if (version === 1 || version === 6) {
    const ts =
      version === 1
        ? (BigInt(`0x${hex.slice(13, 16)}`) << 48n) | (BigInt(`0x${hex.slice(8, 12)}`) << 32n) | BigInt(`0x${hex.slice(0, 8)}`)
        : (BigInt(`0x${hex.slice(0, 8)}`) << 28n) | (BigInt(`0x${hex.slice(8, 12)}`) << 12n) | BigInt(`0x${hex.slice(13, 16)}`);
    const unix100ns = ts - GREGORIAN_OFFSET;
    info.timeMs = Number(unix100ns / 10000n);
    info.subMs100ns = Number(((unix100ns % 10000n) + 10000n) % 10000n);
    info.clockSeq = parseInt(hex.slice(16, 20), 16) & 0x3fff;
    info.node = hex.slice(20).match(/../g)!.join(':');
    info.nodeRandom = (parseInt(hex.slice(20, 22), 16) & 1) === 1;
  } else if (version === 7 || inputForm === 'ULID') {
    info.timeMs = parseInt(hex.slice(0, 12), 16);
  }

  const bytes = hexToBytes(hex);
  info.forms = [
    { label: '표준', value: canonical },
    { label: '대문자', value: canonical.toUpperCase() },
    { label: '하이픈 없음', value: hex, note: 'Oracle RAW(16)·SYS_GUID는 대문자로' },
    { label: 'URN', value: `urn:uuid:${canonical}` },
    { label: 'MySQL BINARY(16)', value: `0x${hex.toUpperCase()}`, note: 'UUID_TO_BIN(uuid)' },
    ...(version === 1 ? [{ label: 'MySQL 시간순 BINARY(16)', value: `0x${mysqlSwap(hex).toUpperCase()}`, note: 'UUID_TO_BIN(uuid, 1)' }] : []),
    { label: 'SQL Server·.NET 바이트', value: `0x${toMixedEndianHex(hex).toUpperCase()}`, note: 'uniqueidentifier를 BINARY로 바꾼 값' },
    { label: 'Base64', value: toBase64(bytes) },
    { label: 'ULID 표기', value: bigintToUlid(BigInt(`0x${hex}`)) },
  ];
  return info;
}
