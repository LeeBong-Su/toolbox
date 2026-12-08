// IP 대역·서브넷 계산 테스트. 기대값은 손으로 계산했거나 RFC 예시에서 가져왔다.
import { describe, expect, it } from 'vitest';
import {
  awsUsable,
  binaryOf,
  containing,
  expandIPv6,
  formatIPv4,
  formatIPv6,
  groupDigits,
  mergeRanges,
  mysqlHosts,
  netmaskOf,
  parseBlock,
  parseIPv4,
  parseIPv6,
  parseIp,
  parseRangeLine,
  powerOfTwo,
  prefixForCount,
  prefixForHosts,
  rangeToCidrs,
  cidrText,
  reverseDns,
  specialOf,
  splitSubnet,
  subnetInfo,
  summarize,
  wildcardOf,
  SPECIAL_V4,
  SPECIAL_V6,
  type ParsedBlock,
} from '@/lib/ip';

const v4 = (s: string) => {
  const r = parseIPv4(s);
  if (r.error !== undefined) throw new Error(r.error);
  return r.n;
};
const v6 = (s: string) => {
  const r = parseIPv6(s);
  if (r.error !== undefined) throw new Error(r.error);
  return r.n;
};
const block = (s: string): ParsedBlock => {
  const r = parseBlock(s);
  if (r.error !== undefined) throw new Error(r.error);
  return r;
};
const info = (s: string) => {
  const b = block(s);
  return subnetInfo(b.v, b.addr, b.prefix);
};

describe('IPv4 파싱·표기', () => {
  it('점 표기 ↔ 정수', () => {
    expect(v4('192.168.10.77')).toBe(0xc0a80a4dn);
    expect(formatIPv4(0xc0a80a4dn)).toBe('192.168.10.77');
    expect(v4('0.0.0.0')).toBe(0n);
    expect(v4('255.255.255.255')).toBe(0xffffffffn);
  });

  it('잘못된 주소는 이유와 함께 거절한다 (앞자리 0 포함)', () => {
    for (const s of ['256.1.1.1', '1.2.3', '1.2.3.4.5', 'a.b.c.d', '01.2.3.4', '1..2.3']) expect(parseIPv4(s).error, s).toBeDefined();
    expect(parseIPv4('010.0.0.1').error).toContain('앞에 0');
  });
});

describe('IPv6 파싱·표기 (RFC 5952)', () => {
  it(':: 줄임과 전체 표기', () => {
    const n = v6('2001:0db8:0000:0000:0001:0000:0000:0001');
    // 0이 2칸씩 두 곳이면 앞쪽을 줄인다
    expect(formatIPv6(n)).toBe('2001:db8::1:0:0:1');
    expect(expandIPv6(n)).toBe('2001:0db8:0000:0000:0001:0000:0000:0001');
    // 0 한 칸은 줄이지 않는다
    expect(formatIPv6(v6('2001:db8:0:1:1:1:1:1'))).toBe('2001:db8:0:1:1:1:1:1');
    // 더 긴 쪽을 줄인다
    expect(formatIPv6(v6('2001:0:0:1:0:0:0:1'))).toBe('2001:0:0:1::1');
    expect([formatIPv6(0n), formatIPv6(1n), formatIPv6(v6('1::'))]).toEqual(['::', '::1', '1::']);
    expect(formatIPv6(v6('2001:DB8::ABCD'))).toBe('2001:db8::abcd');
  });

  it('끝 32비트 IPv4 표기, 대괄호', () => {
    expect(v6('::ffff:192.0.2.1')).toBe(0xffffc0000201n);
    expect(formatIPv6(0xffffc0000201n)).toBe('::ffff:192.0.2.1');
    expect(v6('[2001:db8::1]')).toBe(v6('2001:db8::1'));
  });

  it('잘못된 IPv6는 거절', () => {
    for (const s of [':::', '1::2::3', '12345::', '1:2:3:4:5:6:7:8:9', '1:2:3:4:5:6:7', 'fe80::1%eth0', 'g::1', '1:2:3:4:5:6:7::8', '::1.2.3.4:5']) expect(parseIPv6(s).error, s).toBeDefined();
  });

  it('parseIp는 콜론이 있으면 IPv6로 본다', () => {
    expect(parseIp('10.0.0.1')).toMatchObject({ v: 4 });
    expect(parseIp('::1')).toMatchObject({ v: 6, n: 1n });
    expect(parseIp('  ').error).toBeDefined();
  });
});

describe('입력 해석 (CIDR·넷마스크·와일드카드)', () => {
  it('접두 길이·넷마스크·와일드카드가 같은 대역이 된다', () => {
    expect(block('192.168.10.77/26')).toMatchObject({ v: 4, prefix: 26, via: 'prefix' });
    expect(block('192.168.10.77 / 26')).toMatchObject({ prefix: 26 });
    expect(block('192.168.10.77 255.255.255.192')).toMatchObject({ prefix: 26, via: 'netmask' });
    expect(block('192.168.10.77/255.255.255.192')).toMatchObject({ prefix: 26, via: 'netmask' });
    expect(block('10.1.2.3 0.0.0.255')).toMatchObject({ prefix: 24, via: 'wildcard' });
    expect(block('10.1.2.3')).toMatchObject({ prefix: 32, via: 'none' });
    expect(block('2001:db8::1/64')).toMatchObject({ v: 6, prefix: 64 });
    expect(block('2001:db8::')).toMatchObject({ v: 6, prefix: 128 });
  });

  it('잘못된 마스크·접두 길이', () => {
    expect(parseBlock('10.0.0.0 255.0.255.0').error).toContain('이어진 마스크가 아니');
    expect(parseBlock('10.0.0.0/33').error).toContain('0~32');
    expect(parseBlock('2001:db8::/129').error).toContain('0~128');
    expect(parseBlock('2001:db8:: ffff::').error).toContain('접두 길이');
    expect(parseBlock('').error).toBeDefined();
  });
});

describe('서브넷 정보', () => {
  it('192.168.10.77/26: 네트워크 .64, 브로드캐스트 .127, 64개 중 62개', () => {
    const r = info('192.168.10.77/26');
    expect([formatIPv4(r.network), formatIPv4(r.last), formatIPv4(r.firstHost), formatIPv4(r.lastHost)]).toEqual(['192.168.10.64', '192.168.10.127', '192.168.10.65', '192.168.10.126']);
    expect([r.total, r.usable, r.offset]).toEqual([64n, 62n, 13n]);
    expect([netmaskOf(26), wildcardOf(26), r.ipClass]).toEqual(['255.255.255.192', '0.0.0.63', 'C']);
    expect(r.special.within).toMatchObject({ cidr: '192.168.0.0/16', rfc: 'RFC 1918' });
  });

  it('/31은 2개 모두(RFC 3021), /32는 1개, /0은 2^32 − 2', () => {
    expect(info('10.0.0.5/31')).toMatchObject({ network: v4('10.0.0.4'), total: 2n, usable: 2n, firstHost: v4('10.0.0.4'), lastHost: v4('10.0.0.5') });
    expect(info('10.0.0.5/32')).toMatchObject({ total: 1n, usable: 1n, firstHost: v4('10.0.0.5') });
    expect(info('10.0.0.5/30')).toMatchObject({ total: 4n, usable: 2n });
    expect(info('1.2.3.4/0')).toMatchObject({ network: 0n, last: 0xffffffffn, total: 4_294_967_296n, usable: 4_294_967_294n });
  });

  it('IPv6 /64: 2^64개, 브로드캐스트 없이 전부', () => {
    const r = info('2001:db8:abcd:12::1/64');
    expect([formatIPv6(r.network), formatIPv6(r.last)]).toEqual(['2001:db8:abcd:12::', '2001:db8:abcd:12:ffff:ffff:ffff:ffff']);
    expect(r.total).toBe(18_446_744_073_709_551_616n);
    expect(r.usable).toBe(r.total);
    expect(powerOfTwo(r.total)).toBe(64);
    expect(r.special.within).toMatchObject({ cidr: '2001:db8::/32' });
    expect(r.ipClass).toBeUndefined();
  });

  it('옛 클래스 A~E 경계', () => {
    expect(['127.255.255.255', '128.0.0.0', '191.255.0.0', '192.0.0.0', '223.255.255.255', '224.0.0.0', '240.0.0.0'].map((s) => info(s).ipClass)).toEqual(['A', 'B', 'B', 'C', 'C', 'D', 'E']);
  });

  it('2진·역방향 DNS 표기 (RFC 3596 예시)', () => {
    expect(binaryOf(4, v4('192.168.10.77'))).toBe('11000000.10101000.00001010.01001101');
    expect(binaryOf(6, 1n).endsWith(':0000000000000001')).toBe(true);
    expect(reverseDns(4, v4('192.0.2.1'))).toBe('1.2.0.192.in-addr.arpa');
    expect(reverseDns(6, v6('4321:0:1:2:3:4:567:89ab'))).toBe('b.a.9.8.7.6.5.0.4.0.0.0.3.0.0.0.2.0.0.0.1.0.0.0.0.0.0.0.1.2.3.4.ip6.arpa');
  });

  it('큰 수 표기', () => {
    expect(groupDigits(4_294_967_296n)).toBe('4,294,967,296');
    expect([powerOfTwo(1n), powerOfTwo(6n), powerOfTwo(0n)]).toEqual([0, null, null]);
  });
});

describe('특수 용도 주소 (IANA 2025-10-09)', () => {
  const sp = (s: string) => {
    const r = info(s);
    return specialOf(r.v, r.network, r.last);
  };
  it('가장 좁은 대역을 고른다', () => {
    expect(sp('100.64.0.1').within?.rfc).toBe('RFC 6598');
    expect(sp('192.0.0.9').within?.name).toBe('Port Control Protocol Anycast');
    expect(sp('192.0.0.5').within?.cidr).toBe('192.0.0.0/29');
    expect(sp('192.0.0.100').within?.cidr).toBe('192.0.0.0/24');
    expect(sp('224.0.0.1').within?.name).toBe('멀티캐스트');
    expect(sp('255.255.255.255').within?.cidr).toBe('255.255.255.255/32');
    expect(sp('fe80::1').within?.cidr).toBe('fe80::/10');
    expect(sp('fd12:3456::1').within?.cidr).toBe('fc00::/7');
    expect(sp('2001:0:1::/48').within?.cidr).toBe('2001::/32');
    expect(sp('::ffff:10.0.0.1').within?.cidr).toBe('::ffff:0:0/96');
  });

  it('일반 주소는 없음, 큰 대역은 걸친 특수 대역을 보여 준다', () => {
    expect(sp('8.8.8.8')).toEqual({ within: null, overlaps: [] });
    const big = sp('192.0.0.0/16');
    expect(big.within).toBeNull();
    expect(big.overlaps[0].cidr).toBe('192.0.0.0/24');
    expect(big.overlaps.length).toBe(6);
    // 10.0.0.0/7(10~11)은 10.0.0.0/8과 걸친다
    expect(sp('10.0.0.0/7').overlaps.map((x) => x.cidr)).toEqual(['10.0.0.0/8']);
  });

  it('표의 모든 대역이 올바른 CIDR이고 네트워크 주소로 적혀 있다', () => {
    for (const x of [...SPECIAL_V4, ...SPECIAL_V6]) {
      const b = block(x.cidr);
      const r = subnetInfo(b.v, b.addr, b.prefix);
      expect(r.network, x.cidr).toBe(b.addr);
    }
  });
});

describe('MySQL·AWS 표기', () => {
  it('MySQL 계정 호스트: 넷마스크·CIDR은 네트워크 주소로, %는 점 단위일 때만', () => {
    expect(mysqlHosts(info('192.168.10.77/26'))).toEqual({ netmask: '192.168.10.64/255.255.255.192', cidr: '192.168.10.64/26', wildcard: null });
    expect(mysqlHosts(info('10.1.2.3/24'))?.wildcard).toBe('10.1.2.%');
    expect(mysqlHosts(info('10.1.2.3/16'))?.wildcard).toBe('10.1.%');
    expect(mysqlHosts(info('10.1.2.3/8'))?.wildcard).toBe('10.%');
    expect(mysqlHosts(info('10.1.2.3/32'))?.wildcard).toBe('10.1.2.3');
    expect(mysqlHosts(info('2001:db8::/32'))).toBeNull();
  });

  it('AWS 서브넷: /16~/28만, 5개 예약', () => {
    expect([awsUsable(info('10.0.0.0/24')), awsUsable(info('10.0.0.0/28')), awsUsable(info('10.0.0.0/16'))]).toEqual([251n, 11n, 65_531n]);
    expect([awsUsable(info('10.0.0.0/29')), awsUsable(info('10.0.0.0/15')), awsUsable(info('2001:db8::/64'))]).toEqual([null, null, null]);
  });
});

describe('범위 ↔ CIDR', () => {
  it('10.0.0.5 ~ 10.0.0.20 → 최소 CIDR 5개 (주소 16개)', () => {
    const c = rangeToCidrs({ v: 4, start: v4('10.0.0.5'), end: v4('10.0.0.20') }).map((x) => cidrText(4, x));
    expect(c).toEqual(['10.0.0.5/32', '10.0.0.6/31', '10.0.0.8/29', '10.0.0.16/30', '10.0.0.20/32']);
  });

  it('경계: 전체 IPv4는 /0 하나, 한 주소는 /32, 정렬된 블록은 그대로', () => {
    expect(rangeToCidrs({ v: 4, start: 0n, end: 0xffffffffn })).toEqual([{ network: 0n, prefix: 0 }]);
    expect(rangeToCidrs({ v: 4, start: 7n, end: 7n })).toEqual([{ network: 7n, prefix: 32 }]);
    expect(rangeToCidrs({ v: 4, start: v4('172.16.0.0'), end: v4('172.31.255.255') }).map((x) => cidrText(4, x))).toEqual(['172.16.0.0/12']);
    expect(rangeToCidrs({ v: 6, start: v6('2001:db8::'), end: v6('2001:db8::ff') }).map((x) => cidrText(6, x))).toEqual(['2001:db8::/120']);
    // 결과 블록을 이어 붙이면 원래 범위와 같다
    const s = v4('10.3.7.9');
    const e = v4('10.9.200.1');
    const blocks = rangeToCidrs({ v: 4, start: s, end: e });
    let cur = s;
    for (const b of blocks) {
      expect(b.network).toBe(cur);
      cur += 1n << BigInt(32 - b.prefix);
    }
    expect(cur - 1n).toBe(e);
    expect(blocks.length).toBeLessThanOrEqual(62);
  });

  it('한 줄 해석: 범위·CIDR·넷마스크·공백 범위·뒤집힌 범위', () => {
    expect(parseRangeLine('10.0.0.5 - 10.0.0.20')).toEqual({ v: 4, start: v4('10.0.0.5'), end: v4('10.0.0.20') });
    expect(parseRangeLine('10.0.0.20~10.0.0.5')).toEqual({ v: 4, start: v4('10.0.0.5'), end: v4('10.0.0.20') });
    expect(parseRangeLine('10.0.0.5 10.0.0.20')).toEqual({ v: 4, start: v4('10.0.0.5'), end: v4('10.0.0.20') });
    expect(parseRangeLine('10.0.0.77 255.255.255.0')).toEqual({ v: 4, start: v4('10.0.0.0'), end: v4('10.0.0.255') });
    expect(parseRangeLine('2001:db8::1 - 2001:db8::9')).toMatchObject({ v: 6, start: v6('2001:db8::1') });
    expect(parseRangeLine('10.0.0.1 - ::1').error).toContain('버전');
    expect(parseRangeLine('10.0.0.1 - 10.0.0.300').error).toBeDefined();
  });

  it('여러 대역 합치기: 맞닿거나 겹치면 합치고, 주석·쉼표·오류 줄을 처리한다', () => {
    const s = summarize('10.0.0.0/25\n10.0.0.128/25  # 뒤쪽 절반\n\n192.168.0.0/24, 192.168.0.128 - 192.168.1.255\n2001:db8::/33\n2001:db8:8000::/33\n이상한줄');
    expect(s.cidrs).toEqual(['10.0.0.0/24', '192.168.0.0/23', '2001:db8::/32']);
    expect(s.total[4]).toBe(256n + 512n);
    expect(s.errors).toHaveLength(1);
    expect(s.errors[0]).toMatchObject({ line: 7, text: '이상한줄' });
    expect(s.inputCount).toBe(7);
    // 떨어진 범위는 따로 남는다
    expect(mergeRanges([{ v: 4, start: 1n, end: 2n }, { v: 4, start: 4n, end: 5n }])).toHaveLength(2);
  });

  it('포함 확인', () => {
    const s = summarize('10.0.0.0/24\n10.0.0.0/8');
    expect(containing(s.ranges, 4, v4('10.0.0.7'))).toHaveLength(1);
    expect(containing(s.ranges, 4, v4('11.0.0.1'))).toHaveLength(0);
    expect(containing(s.ranges, 6, 1n)).toHaveLength(0);
  });
});

describe('서브넷 나누기', () => {
  it('192.168.0.0/24 → /26 4개', () => {
    const r = splitSubnet(4, v4('192.168.0.0'), 24, 26);
    expect(r.count).toBe(4n);
    expect(r.size).toBe(64n);
    expect(r.rows.map((x) => `${formatIPv4(x.network)}/${formatIPv4(x.firstHost)}-${formatIPv4(x.lastHost)}/${formatIPv4(x.last)}`)).toEqual([
      '192.168.0.0/192.168.0.1-192.168.0.62/192.168.0.63',
      '192.168.0.64/192.168.0.65-192.168.0.126/192.168.0.127',
      '192.168.0.128/192.168.0.129-192.168.0.190/192.168.0.191',
      '192.168.0.192/192.168.0.193-192.168.0.254/192.168.0.255',
    ]);
  });

  it('많으면 앞에서 limit개만, 잘못된 접두 길이는 빈 결과', () => {
    const r = splitSubnet(4, v4('10.0.0.0'), 8, 24);
    expect([r.count, r.rows.length]).toEqual([65_536n, 256]);
    expect(formatIPv4(r.rows[255].network)).toBe('10.0.255.0');
    expect(splitSubnet(4, 0n, 24, 23).count).toBe(0n);
    expect(splitSubnet(6, v6('2001:db8::'), 32, 48).count).toBe(65_536n);
  });

  it('개수·호스트 수 → 접두 길이', () => {
    expect([1, 2, 4, 5, 8, 9].map((n) => prefixForCount(4, 24, n))).toEqual([24, 25, 26, 27, 27, 28]);
    expect(prefixForCount(4, 30, 8)).toBeNull();
    // 호스트 62대 → 64개(/26), 63대 → 65개 필요 → /25, 1대 → /30
    expect([62, 63, 1, 254, 255].map((h) => prefixForHosts(4, h))).toEqual([26, 25, 30, 24, 23]);
    expect([prefixForHosts(6, 1), prefixForHosts(6, 256), prefixForHosts(4, 0)]).toEqual([128, 120, null]);
  });
});
