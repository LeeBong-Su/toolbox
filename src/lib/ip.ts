// IP 대역·서브넷 계산 (IPv4·IPv6 공통, BigInt)
// - CIDR·넷마스크·와일드카드 마스크 입력 해석, 네트워크·브로드캐스트·호스트 범위·주소 수
// - 시작~끝 범위 ↔ 최소 CIDR 목록, 여러 대역 합치기, 서브넷 나누기, 포함 여부
// - 특수 용도 주소: IANA IPv4/IPv6 Special-Purpose Address Space (2025-10-09 갱신판, 2026-12-08 확인)
//   + 멀티캐스트(IPv4 224.0.0.0/4, IPv6 ff00::/8)
// 화면 없이 테스트할 수 있게 DOM을 쓰지 않는다.

export type IpVersion = 4 | 6;
export const BITS: Record<IpVersion, number> = { 4: 32, 6: 128 };
const ALL = (v: IpVersion) => (1n << BigInt(BITS[v])) - 1n;

export type Result<T> = (T & { error?: undefined }) | { error: string };

// ── 파싱 ─────────────────────────────────────────────────────

/** IPv4 점 표기 → 정수. 칸마다 0~255, 앞자리 0(010 등)은 받지 않는다 */
export function parseIPv4(s: string): Result<{ n: bigint }> {
  const parts = s.split('.');
  if (parts.length !== 4) return { error: 'IPv4 주소는 점으로 나눈 숫자 4칸이에요 (예: 192.168.0.1)' };
  let n = 0n;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return { error: `'${p}'는 IPv4 주소 칸으로 쓸 수 없어요` };
    if (p.length > 1 && p.startsWith('0')) return { error: `'${p}'처럼 앞에 0을 붙인 칸은 프로그램마다 다르게 읽을 수 있어서 받지 않아요` };
    const x = Number(p);
    if (x > 255) return { error: `IPv4 주소 칸은 0~255예요 ('${p}')` };
    n = (n << 8n) | BigInt(x);
  }
  return { n };
}

/** IPv6 표기 → 정수. '::' 줄임, 끝 32비트의 IPv4 표기(::ffff:192.0.2.1), 대괄호를 받는다 */
export function parseIPv6(input: string): Result<{ n: bigint }> {
  let s = input.trim();
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  if (s.includes('%')) return { error: "영역 ID(예: %eth0)는 빼고 넣어 주세요" };
  if (!/^[0-9a-fA-F:.]+$/.test(s)) return { error: 'IPv6 주소에 쓸 수 없는 글자가 있어요' };
  const dbl = s.split('::');
  if (dbl.length > 2) return { error: "'::'는 한 번만 쓸 수 있어요" };
  const toGroups = (part: string): Result<{ g: number[] }> => {
    if (part === '') return { g: [] };
    const out: number[] = [];
    const items = part.split(':');
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      if (it.includes('.')) {
        if (k !== items.length - 1) return { error: 'IPv4 표기는 IPv6 주소 맨 끝에만 올 수 있어요' };
        const v4 = parseIPv4(it);
        if (v4.error !== undefined) return { error: v4.error };
        out.push(Number(v4.n >> 16n), Number(v4.n & 0xffffn));
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(it)) return { error: `'${it || '(빈 칸)'}'은 IPv6 주소 칸으로 쓸 수 없어요 (16진수 1~4자리)` };
        out.push(parseInt(it, 16));
      }
    }
    return { g: out };
  };
  const head = toGroups(dbl[0]);
  if (head.error !== undefined) return head;
  const tail = dbl.length === 2 ? toGroups(dbl[1]) : { g: [] as number[] };
  if (tail.error !== undefined) return tail;
  let groups: number[];
  if (dbl.length === 2) {
    const fill = 8 - head.g.length - tail.g.length;
    if (fill < 1) return { error: "'::'를 쓰면 칸이 8개보다 적어야 해요" };
    groups = [...head.g, ...Array(fill).fill(0), ...tail.g];
  } else {
    if (head.g.length !== 8) return { error: 'IPv6 주소는 콜론으로 나눈 8칸이에요 (줄이려면 ::)' };
    groups = head.g;
  }
  return { n: groups.reduce((a, g) => (a << 16n) | BigInt(g), 0n) };
}

export function parseIp(s: string): Result<{ v: IpVersion; n: bigint }> {
  const t = s.trim();
  if (!t) return { error: 'IP 주소를 넣어 주세요' };
  if (t.includes(':')) {
    const r = parseIPv6(t);
    return r.error !== undefined ? r : { v: 6, n: r.n };
  }
  const r = parseIPv4(t);
  return r.error !== undefined ? r : { v: 4, n: r.n };
}

// ── 표기 ─────────────────────────────────────────────────────

export function formatIPv4(n: bigint): string {
  return [24n, 16n, 8n, 0n].map((sh) => String((n >> sh) & 255n)).join('.');
}

function groups6(n: bigint): number[] {
  return Array.from({ length: 8 }, (_, k) => Number((n >> BigInt(112 - k * 16)) & 0xffffn));
}

/** RFC 5952 권장 표기: 소문자, 앞자리 0 생략, 0이 2칸 이상 이어진 가장 긴 곳(같으면 앞쪽)을 '::'로. IPv4-mapped는 끝을 점 표기로 */
export function formatIPv6(n: bigint): string {
  const g = groups6(n);
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return `::ffff:${formatIPv4(n & 0xffffffffn)}`;
  let best = -1;
  let bestLen = 0;
  for (let k = 0; k < 8; ) {
    if (g[k] !== 0) { k++; continue; }
    let e = k;
    while (e < 8 && g[e] === 0) e++;
    if (e - k > bestLen) { best = k; bestLen = e - k; }
    k = e;
  }
  const hex = g.map((x) => x.toString(16));
  if (bestLen < 2) return hex.join(':');
  return `${hex.slice(0, best).join(':')}::${hex.slice(best + bestLen).join(':')}`;
}

/** IPv6 전체 표기 (8칸, 칸마다 4자리) */
export function expandIPv6(n: bigint): string {
  return groups6(n).map((x) => x.toString(16).padStart(4, '0')).join(':');
}

export const formatIp = (v: IpVersion, n: bigint) => (v === 4 ? formatIPv4(n) : formatIPv6(n));

/** 접두 길이 → 마스크 정수 */
export function maskOf(v: IpVersion, prefix: number): bigint {
  const host = BigInt(BITS[v] - prefix);
  return ALL(v) ^ ((1n << host) - 1n);
}

const popcount = (n: bigint) => {
  let c = 0;
  for (let x = n; x > 0n; x >>= 1n) c += Number(x & 1n);
  return c;
};
/** 1이 왼쪽부터 이어진 마스크인지 (255.255.255.0 O, 255.0.255.0 X) */
const isContiguousMask = (v: IpVersion, m: bigint) => {
  const inv = ALL(v) ^ m;
  return ((inv + 1n) & inv) === 0n;
};

// ── 입력 해석 ────────────────────────────────────────────────

export interface ParsedBlock {
  v: IpVersion;
  /** 입력한 주소 그대로 (호스트 비트 포함) */
  addr: bigint;
  prefix: number;
  /** 어떻게 읽었는지: 접두 길이 / 넷마스크 / 와일드카드 마스크 / 주소만 */
  via: 'prefix' | 'netmask' | 'wildcard' | 'none';
}

/**
 * '192.168.10.77/26', '192.168.10.77 255.255.255.192', '10.0.0.0/0.0.0.255'(와일드카드),
 * '2001:db8::1/64', 주소만('10.0.0.1' → /32) 을 받는다
 */
export function parseBlock(input: string): Result<ParsedBlock> {
  const t = input.trim().replace(/\s*\/\s*/, '/');
  if (!t) return { error: 'IP 주소나 CIDR을 넣어 주세요 (예: 192.168.0.0/24)' };
  const m = t.match(/^(\S+?)(?:[/\s]+(\S+))?$/);
  if (!m) return { error: '형식을 알아볼 수 없어요. 예: 192.168.0.0/24, 10.0.0.1 255.255.255.0' };
  const ip = parseIp(m[1]);
  if (ip.error !== undefined) return ip;
  const bits = BITS[ip.v];
  const rest = m[2];
  if (rest === undefined) return { v: ip.v, addr: ip.n, prefix: bits, via: 'none' };
  if (/^\d{1,3}$/.test(rest)) {
    const p = Number(rest);
    if (p > bits) return { error: `IPv${ip.v} 접두 길이는 0~${bits}예요` };
    return { v: ip.v, addr: ip.n, prefix: p, via: 'prefix' };
  }
  if (ip.v === 6) return { error: 'IPv6는 /64처럼 접두 길이로 넣어 주세요' };
  const mask = parseIPv4(rest);
  if (mask.error !== undefined) return { error: `마스크를 읽을 수 없어요: ${mask.error}` };
  // 넷마스크로 먼저 본다. 아니면 와일드카드(넷마스크를 뒤집은 것, 예: 0.0.0.255)로 본다
  if (isContiguousMask(4, mask.n)) return { v: 4, addr: ip.n, prefix: popcount(mask.n), via: 'netmask' };
  const inv = ALL(4) ^ mask.n;
  if (isContiguousMask(4, inv)) return { v: 4, addr: ip.n, prefix: popcount(inv), via: 'wildcard' };
  return { error: `${rest}는 1이 왼쪽부터 이어진 마스크가 아니라서 대역으로 바꿀 수 없어요` };
}

// ── 특수 용도 주소 ───────────────────────────────────────────

export interface SpecialRange {
  cidr: string;
  name: string;
  rfc: string;
  /** IANA 'Globally Reachable'. null은 해당 없음(N/A·폐지·멀티캐스트) */
  global: boolean | null;
}

/** IANA IPv4 Special-Purpose Address Space (Last Updated 2025-10-09) + 멀티캐스트 */
export const SPECIAL_V4: readonly SpecialRange[] = [
  { cidr: '0.0.0.0/8', name: '"이 네트워크" (This network)', rfc: 'RFC 791', global: false },
  { cidr: '0.0.0.0/32', name: '"이 네트워크의 이 호스트"', rfc: 'RFC 1122', global: false },
  { cidr: '10.0.0.0/8', name: '사설 주소 (Private-Use)', rfc: 'RFC 1918', global: false },
  { cidr: '100.64.0.0/10', name: '공유 주소 (Shared Address Space, 통신사 CGNAT)', rfc: 'RFC 6598', global: false },
  { cidr: '127.0.0.0/8', name: '루프백 (Loopback)', rfc: 'RFC 1122', global: false },
  { cidr: '169.254.0.0/16', name: '링크 로컬 (Link Local)', rfc: 'RFC 3927', global: false },
  { cidr: '172.16.0.0/12', name: '사설 주소 (Private-Use)', rfc: 'RFC 1918', global: false },
  { cidr: '192.0.0.0/24', name: 'IETF 프로토콜 할당', rfc: 'RFC 6890', global: false },
  { cidr: '192.0.0.0/29', name: 'IPv4 Service Continuity Prefix', rfc: 'RFC 7335', global: false },
  { cidr: '192.0.0.8/32', name: 'IPv4 dummy address', rfc: 'RFC 7600', global: false },
  { cidr: '192.0.0.9/32', name: 'Port Control Protocol Anycast', rfc: 'RFC 7723', global: true },
  { cidr: '192.0.0.10/32', name: 'TURN Anycast', rfc: 'RFC 8155', global: true },
  { cidr: '192.0.0.170/32', name: 'NAT64/DNS64 Discovery', rfc: 'RFC 8880', global: false },
  { cidr: '192.0.0.171/32', name: 'NAT64/DNS64 Discovery', rfc: 'RFC 8880', global: false },
  { cidr: '192.0.2.0/24', name: '문서·예시용 (TEST-NET-1)', rfc: 'RFC 5737', global: false },
  { cidr: '192.31.196.0/24', name: 'AS112-v4', rfc: 'RFC 7535', global: true },
  { cidr: '192.52.193.0/24', name: 'AMT', rfc: 'RFC 7450', global: true },
  { cidr: '192.88.99.0/24', name: '폐지됨 (6to4 Relay Anycast)', rfc: 'RFC 7526', global: null },
  { cidr: '192.88.99.2/32', name: '6a44-relay anycast', rfc: 'RFC 6751', global: false },
  { cidr: '192.168.0.0/16', name: '사설 주소 (Private-Use)', rfc: 'RFC 1918', global: false },
  { cidr: '192.175.48.0/24', name: 'Direct Delegation AS112 Service', rfc: 'RFC 7534', global: true },
  { cidr: '198.18.0.0/15', name: '벤치마크 시험용 (Benchmarking)', rfc: 'RFC 2544', global: false },
  { cidr: '198.51.100.0/24', name: '문서·예시용 (TEST-NET-2)', rfc: 'RFC 5737', global: false },
  { cidr: '203.0.113.0/24', name: '문서·예시용 (TEST-NET-3)', rfc: 'RFC 5737', global: false },
  { cidr: '224.0.0.0/4', name: '멀티캐스트', rfc: 'RFC 5771', global: null },
  { cidr: '240.0.0.0/4', name: '예약 (Reserved)', rfc: 'RFC 1112', global: false },
  { cidr: '255.255.255.255/32', name: '제한 브로드캐스트 (Limited Broadcast)', rfc: 'RFC 919, RFC 8190', global: false },
];

/** IANA IPv6 Special-Purpose Address Space (Last Updated 2025-10-09) + 멀티캐스트 */
export const SPECIAL_V6: readonly SpecialRange[] = [
  { cidr: '::1/128', name: '루프백 (Loopback)', rfc: 'RFC 4291', global: false },
  { cidr: '::/128', name: '미지정 주소 (Unspecified)', rfc: 'RFC 4291', global: false },
  { cidr: '::ffff:0:0/96', name: 'IPv4-mapped 주소', rfc: 'RFC 4291', global: false },
  { cidr: '64:ff9b::/96', name: 'IPv4-IPv6 변환 (NAT64)', rfc: 'RFC 6052', global: true },
  { cidr: '64:ff9b:1::/48', name: 'IPv4-IPv6 변환 (로컬)', rfc: 'RFC 8215', global: false },
  { cidr: '100::/64', name: '버림 전용 (Discard-Only)', rfc: 'RFC 6666', global: false },
  { cidr: '100:0:0:1::/64', name: 'Dummy IPv6 Prefix', rfc: 'RFC 9780', global: false },
  { cidr: '2001::/23', name: 'IETF 프로토콜 할당', rfc: 'RFC 2928', global: false },
  { cidr: '2001::/32', name: 'TEREDO', rfc: 'RFC 4380', global: null },
  { cidr: '2001:1::1/128', name: 'Port Control Protocol Anycast', rfc: 'RFC 7723', global: true },
  { cidr: '2001:1::2/128', name: 'TURN Anycast', rfc: 'RFC 8155', global: true },
  { cidr: '2001:1::3/128', name: 'DNS-SD Service Registration Protocol Anycast', rfc: 'RFC 9665', global: true },
  { cidr: '2001:2::/48', name: '벤치마크 시험용 (Benchmarking)', rfc: 'RFC 5180', global: false },
  { cidr: '2001:3::/32', name: 'AMT', rfc: 'RFC 7450', global: true },
  { cidr: '2001:4:112::/48', name: 'AS112-v6', rfc: 'RFC 7535', global: true },
  { cidr: '2001:10::/28', name: '폐지됨 (ORCHID)', rfc: 'RFC 4843', global: null },
  { cidr: '2001:20::/28', name: 'ORCHIDv2', rfc: 'RFC 7343', global: true },
  { cidr: '2001:30::/28', name: 'Drone Remote ID (DET)', rfc: 'RFC 9374', global: true },
  { cidr: '2001:db8::/32', name: '문서·예시용 (Documentation)', rfc: 'RFC 3849', global: false },
  { cidr: '2002::/16', name: '6to4', rfc: 'RFC 3056', global: null },
  { cidr: '2620:4f:8000::/48', name: 'Direct Delegation AS112 Service', rfc: 'RFC 7534', global: true },
  { cidr: '3fff::/20', name: '문서·예시용 (Documentation)', rfc: 'RFC 9637', global: false },
  { cidr: '5f00::/16', name: 'Segment Routing (SRv6) SIDs', rfc: 'RFC 9602', global: false },
  { cidr: 'fc00::/7', name: '고유 로컬 (Unique-Local, ULA)', rfc: 'RFC 4193', global: false },
  { cidr: 'fe80::/10', name: '링크 로컬 (Link-Local Unicast)', rfc: 'RFC 4291', global: false },
  { cidr: 'ff00::/8', name: '멀티캐스트', rfc: 'RFC 4291', global: null },
];

interface SpecialParsed extends SpecialRange {
  start: bigint;
  end: bigint;
  prefix: number;
}
const parseSpecial = (v: IpVersion, list: readonly SpecialRange[]): SpecialParsed[] =>
  list.map((x) => {
    const b = parseBlock(x.cidr);
    if (b.error !== undefined) throw new Error(`특수 주소 표 오류: ${x.cidr}`);
    const net = b.addr & maskOf(v, b.prefix);
    return { ...x, start: net, end: net | (ALL(v) ^ maskOf(v, b.prefix)), prefix: b.prefix };
  });
let specialCache: Record<IpVersion, SpecialParsed[]> | null = null;
const specials = (v: IpVersion) => (specialCache ??= { 4: parseSpecial(4, SPECIAL_V4), 6: parseSpecial(6, SPECIAL_V6) })[v];

export interface SpecialMatch {
  /** 이 대역 전체가 들어가는 가장 좁은 특수 대역 */
  within: SpecialRange | null;
  /** 이 대역 안에 일부가 걸친 특수 대역 (within이 없을 때만, 최대 6개) */
  overlaps: SpecialRange[];
}

export function specialOf(v: IpVersion, start: bigint, end: bigint): SpecialMatch {
  const list = specials(v);
  const within = list.filter((x) => x.start <= start && end <= x.end).sort((a, b) => b.prefix - a.prefix)[0] ?? null;
  const overlaps = within ? [] : list.filter((x) => x.start <= end && start <= x.end).slice(0, 6);
  const strip = (x: SpecialParsed): SpecialRange => ({ cidr: x.cidr, name: x.name, rfc: x.rfc, global: x.global });
  return { within: within ? strip(within) : null, overlaps: overlaps.map(strip) };
}

// ── 서브넷 정보 ──────────────────────────────────────────────

export interface SubnetInfo {
  v: IpVersion;
  prefix: number;
  addr: bigint;
  network: bigint;
  /** 대역의 마지막 주소 (IPv4에서는 브로드캐스트 주소) */
  last: bigint;
  mask: bigint;
  /** 전체 주소 수 */
  total: bigint;
  /** 장비에 줄 수 있는 주소 수 (IPv4: /30까지 네트워크·브로드캐스트 2개 제외, /31은 2개(RFC 3021), /32는 1개. IPv6: 전체) */
  usable: bigint;
  firstHost: bigint;
  lastHost: bigint;
  /** 입력 주소가 대역의 몇 번째인지 (0부터) */
  offset: bigint;
  /** IPv4 옛 클래스 (A~E) */
  ipClass?: 'A' | 'B' | 'C' | 'D' | 'E';
  special: SpecialMatch;
}

export function subnetInfo(v: IpVersion, addr: bigint, prefix: number): SubnetInfo {
  const mask = maskOf(v, prefix);
  const network = addr & mask;
  const last = network | (ALL(v) ^ mask);
  const total = last - network + 1n;
  let usable = total;
  let firstHost = network;
  let lastHost = last;
  if (v === 4 && prefix <= 30) {
    usable = total - 2n;
    firstHost = network + 1n;
    lastHost = last - 1n;
  }
  const info: SubnetInfo = { v, prefix, addr, network, last, mask, total, usable, firstHost, lastHost, offset: addr - network, special: specialOf(v, network, last) };
  if (v === 4) {
    const o = Number(addr >> 24n);
    info.ipClass = o < 128 ? 'A' : o < 192 ? 'B' : o < 224 ? 'C' : o < 240 ? 'D' : 'E';
  }
  return info;
}

/** IPv4 넷마스크·와일드카드 표기 */
export const netmaskOf = (prefix: number) => formatIPv4(maskOf(4, prefix));
export const wildcardOf = (prefix: number) => formatIPv4(ALL(4) ^ maskOf(4, prefix));

/** 2진 표기. IPv4는 8비트씩 점으로, IPv6는 16비트씩 콜론으로 */
export function binaryOf(v: IpVersion, n: bigint): string {
  const s = n.toString(2).padStart(BITS[v], '0');
  const size = v === 4 ? 8 : 16;
  return (s.match(new RegExp(`.{${size}}`, 'g')) ?? []).join(v === 4 ? '.' : ':');
}

/** 역방향 DNS 이름 (in-addr.arpa / ip6.arpa) */
export function reverseDns(v: IpVersion, n: bigint): string {
  if (v === 4) return `${formatIPv4(n).split('.').reverse().join('.')}.in-addr.arpa`;
  return `${expandIPv6(n).replace(/:/g, '').split('').reverse().join('.')}.ip6.arpa`;
}

/** 큰 수를 쉼표로 (BigInt) */
export const groupDigits = (n: bigint) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** 2의 거듭제곱 표기 (IPv6 주소 수 등) */
export function powerOfTwo(n: bigint): number | null {
  if (n <= 0n || (n & (n - 1n)) !== 0n) return null;
  return n.toString(2).length - 1;
}

/**
 * MySQL·MariaDB 계정 호스트 표기 (IPv4만)
 * - 넷마스크 'ip/netmask': MySQL 8.4·MariaDB 문서. 조건이 client_ip & netmask = host_ip라 네트워크 주소를 쓴다
 * - CIDR 'ip/24': MySQL 8.4 문서 (MariaDB 문서에는 넷마스크 표기만 있다)
 * - '%' 와일드카드: 문자열 패턴이라 /8·/16·/24처럼 점 단위로 끊길 때만 같은 범위가 된다
 */
export function mysqlHosts(info: SubnetInfo): { netmask: string; cidr: string; wildcard: string | null } | null {
  if (info.v !== 4) return null;
  const net = formatIPv4(info.network);
  const octets = net.split('.');
  const wildcard = info.prefix === 32 ? net : info.prefix === 0 ? '%' : info.prefix % 8 === 0 ? `${octets.slice(0, info.prefix / 8).join('.')}.%` : null;
  return { netmask: `${net}/${netmaskOf(info.prefix)}`, cidr: `${net}/${info.prefix}`, wildcard };
}

/** AWS VPC 서브넷: /16~/28만 되고, 서브넷마다 앞 4개·마지막 1개 주소를 예약한다 (Amazon VPC 사용 설명서 'Subnet sizing') */
export function awsUsable(info: SubnetInfo): bigint | null {
  if (info.v !== 4 || info.prefix < 16 || info.prefix > 28) return null;
  return info.total - 5n;
}

// ── 범위 ↔ CIDR ──────────────────────────────────────────────

export interface IpRange {
  v: IpVersion;
  start: bigint;
  end: bigint;
}

const bitLength = (n: bigint) => (n === 0n ? 0 : n.toString(2).length);
const trailingZeros = (n: bigint, max: number) => {
  if (n === 0n) return max;
  let c = 0;
  for (let x = n; (x & 1n) === 0n; x >>= 1n) c++;
  return c;
};

/** 시작~끝 범위를 겹치지 않는 최소 CIDR 목록으로 */
export function rangeToCidrs(r: IpRange): { network: bigint; prefix: number }[] {
  const bits = BITS[r.v];
  const out: { network: bigint; prefix: number }[] = [];
  let cur = r.start;
  while (cur <= r.end) {
    const k = Math.min(trailingZeros(cur, bits), bitLength(r.end - cur + 1n) - 1);
    out.push({ network: cur, prefix: bits - k });
    cur += 1n << BigInt(k);
  }
  return out;
}

export const cidrText = (v: IpVersion, c: { network: bigint; prefix: number }) => `${formatIp(v, c.network)}/${c.prefix}`;

/** 한 줄 해석: '시작 - 끝'(-, ~, – 모두), CIDR, 'IP 넷마스크', 'IP IP'(공백 범위), IP 하나 */
export function parseRangeLine(line: string): Result<IpRange> {
  const t = line.trim();
  const toRange = (x: string, y: string): Result<IpRange> => {
    const a = parseIp(x);
    if (a.error !== undefined) return a;
    const b = parseIp(y);
    if (b.error !== undefined) return b;
    if (a.v !== b.v) return { error: '시작과 끝의 IP 버전이 달라요' };
    return a.n <= b.n ? { v: a.v, start: a.n, end: b.n } : { v: a.v, start: b.n, end: a.n };
  };
  // 구분자가 있으면 범위 (IPv6 표기에는 '-'·'~'가 없다)
  const sep = t.match(/^(\S+?)\s*[-~–]\s*(\S+)$/);
  if (sep) return toRange(sep[1], sep[2]);
  const blk = parseBlock(t);
  if (blk.error === undefined) {
    const net = blk.addr & maskOf(blk.v, blk.prefix);
    return { v: blk.v, start: net, end: net | (ALL(blk.v) ^ maskOf(blk.v, blk.prefix)) };
  }
  // '10.0.0.1 10.0.0.9'처럼 뒤가 마스크로 읽히지 않는 IP 두 개면 범위로 본다
  const two = t.match(/^(\S+)\s+(\S+)$/);
  if (two && parseIp(two[1]).error === undefined && parseIp(two[2]).error === undefined) return toRange(two[1], two[2]);
  return blk;
}

/** 범위들을 정렬하고 겹치거나 맞닿은 것을 합친다 (버전별) */
export function mergeRanges(list: IpRange[]): IpRange[] {
  const out: IpRange[] = [];
  for (const v of [4, 6] as IpVersion[]) {
    const xs = list.filter((x) => x.v === v).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    for (const x of xs) {
      const top = out[out.length - 1];
      if (top && top.v === v && x.start <= top.end + 1n) {
        if (x.end > top.end) top.end = x.end;
      } else out.push({ ...x });
    }
  }
  return out;
}

export interface Summary {
  ranges: IpRange[];
  cidrs: string[];
  /** 버전별 전체 주소 수 */
  total: Record<IpVersion, bigint>;
  errors: { line: number; text: string; error: string }[];
  /** 입력 대역 수 (빈 줄·주석 제외) */
  inputCount: number;
}

/** 여러 줄(대역·범위)을 합쳐 최소 CIDR 목록으로. '#' 뒤는 주석 */
export function summarize(text: string): Summary {
  const parsed: IpRange[] = [];
  const errors: Summary['errors'] = [];
  text.split(/\r?\n/).forEach((rawLine, k) => {
    // 한 줄에 쉼표로 여러 개를 적어도 된다. 오류는 실제 줄 번호로 알려 준다
    for (const raw of rawLine.replace(/#.*/, '').split(',')) {
      const line = raw.trim();
      if (!line) continue;
      const r = parseRangeLine(line);
      if (r.error !== undefined) errors.push({ line: k + 1, text: line, error: r.error });
      else parsed.push(r);
    }
  });
  const ranges = mergeRanges(parsed);
  const cidrs = ranges.flatMap((r) => rangeToCidrs(r).map((c) => cidrText(r.v, c)));
  const total: Record<IpVersion, bigint> = { 4: 0n, 6: 0n };
  for (const r of ranges) total[r.v] += r.end - r.start + 1n;
  return { ranges, cidrs, total, errors, inputCount: parsed.length + errors.length };
}

/** IP가 들어 있는 범위 목록 */
export function containing(ranges: IpRange[], v: IpVersion, n: bigint): IpRange[] {
  return ranges.filter((r) => r.v === v && r.start <= n && n <= r.end);
}

// ── 서브넷 나누기 ────────────────────────────────────────────

export interface SplitRow {
  network: bigint;
  last: bigint;
  firstHost: bigint;
  lastHost: bigint;
}

/** 대역을 새 접두 길이로 나눈다. 너무 많으면 앞에서 limit개만 */
export function splitSubnet(v: IpVersion, network: bigint, prefix: number, newPrefix: number, limit = 256): { count: bigint; rows: SplitRow[]; size: bigint } {
  if (newPrefix < prefix || newPrefix > BITS[v]) return { count: 0n, rows: [], size: 0n };
  const size = 1n << BigInt(BITS[v] - newPrefix);
  const count = 1n << BigInt(newPrefix - prefix);
  const rows: SplitRow[] = [];
  const base = network & maskOf(v, prefix);
  for (let k = 0n; k < count && k < BigInt(limit); k++) {
    const net = base + k * size;
    const info = subnetInfo(v, net, newPrefix);
    rows.push({ network: net, last: info.last, firstHost: info.firstHost, lastHost: info.lastHost });
  }
  return { count, rows, size };
}

/** 서브넷 n개 이상으로 나눌 때의 접두 길이 */
export function prefixForCount(v: IpVersion, prefix: number, n: number): number | null {
  if (!Number.isInteger(n) || n < 1) return null;
  const p = prefix + bitLength(BigInt(n - 1));
  return p <= BITS[v] ? p : null;
}

/** 서브넷마다 장비 h대를 넣을 때의 접두 길이 (IPv4는 네트워크·브로드캐스트 2개를 더해서 계산) */
export function prefixForHosts(v: IpVersion, h: number): number | null {
  if (!Number.isInteger(h) || h < 1) return null;
  const need = BigInt(h) + (v === 4 ? 2n : 0n);
  const p = BITS[v] - bitLength(need - 1n);
  return p >= 0 ? p : null;
}
