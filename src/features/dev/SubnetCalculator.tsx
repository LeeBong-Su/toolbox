// IP 대역·서브넷 계산기: 서브넷 계산 / 범위 ↔ CIDR(합치기·포함 확인) / 서브넷 나누기 + 넷마스크 표
// 입력값은 서버로 보내지 않고 브라우저에서만 계산한다.
import { useMemo, useState, type ReactNode } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import {
  BITS,
  awsUsable,
  binaryOf,
  containing,
  expandIPv6,
  formatIp,
  groupDigits,
  mysqlHosts,
  netmaskOf,
  parseBlock,
  parseIp,
  powerOfTwo,
  prefixForCount,
  prefixForHosts,
  reverseDns,
  splitSubnet,
  subnetInfo,
  summarize,
  wildcardOf,
  type IpVersion,
  type SubnetInfo,
} from '@/lib/ip';

type Tab = 'calc' | 'range' | 'split';
type SplitMode = 'prefix' | 'count' | 'hosts';
const SPLIT_LIMIT = 256;
const EXAMPLES = ['192.168.10.77/26', '10.0.0.0/8', '172.16.5.4 255.255.240.0', '10.20.30.40 0.0.0.255', '100.64.1.1/10', '2001:db8:abcd:12::1/64'];

/** 주소 수: IPv6처럼 크면 2의 거듭제곱도 같이 */
function count(n: bigint) {
  const p = powerOfTwo(n);
  return p !== null && p >= 20 ? `${groupDigits(n)} (2^${p})` : groupDigits(n);
}

/** 2진 표기에서 네트워크 비트를 강조 */
function Binary({ v, n, prefix }: { v: IpVersion; n: bigint; prefix: number }) {
  const s = binaryOf(v, n);
  // 구분자(. :)를 건너뛰며 prefix번째 비트 위치를 찾는다
  let bits = 0;
  let cut = s.length;
  for (let k = 0; k < s.length; k++) {
    if (s[k] === '.' || s[k] === ':') continue;
    if (bits === prefix) { cut = k; break; }
    bits++;
  }
  return (
    <span className="mono ip-bin">
      <span className="net">{s.slice(0, cut)}</span>
      <span>{s.slice(cut)}</span>
    </span>
  );
}

function Row({ k, v, copy }: { k: string; v: ReactNode; copy?: string }) {
  // 복사할 글자를 따로 안 주면 보이는 글자가 문자열일 때 그걸 복사한다
  const text = copy ?? (typeof v === 'string' ? v : '');
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
      <div>{text ? <CopyButton text={text} /> : null}</div>
    </>
  );
}

function SpecialNote({ info }: { info: SubnetInfo }) {
  const { within, overlaps } = info.special;
  if (within) {
    return (
      <span>
        {within.name} <span className="muted">({within.cidr}, {within.rfc})</span>
        {within.global === false && <span className="badge" style={{ marginLeft: 6 }}>인터넷 라우팅 안 됨</span>}
      </span>
    );
  }
  if (overlaps.length) return <span>특수 용도 대역 일부와 겹쳐요: {overlaps.map((x) => `${x.cidr} ${x.name}`).join(', ')}</span>;
  return <span>특수 용도가 아닌 일반 주소</span>;
}

function CalcTab() {
  const [text, setText] = useState('192.168.10.77/26');
  const [probe, setProbe] = useState('');
  const parsed = useMemo(() => parseBlock(text), [text]);
  const info = parsed.error === undefined ? subnetInfo(parsed.v, parsed.addr, parsed.prefix) : null;
  const setPrefix = (p: number) => {
    if (parsed.error !== undefined) return;
    setText(`${formatIp(parsed.v, parsed.addr)}/${p}`);
  };
  const probeResult = useMemo(() => {
    if (!info || !probe.trim()) return null;
    const ip = parseIp(probe);
    if (ip.error !== undefined) return { error: ip.error };
    if (ip.v !== info.v) return { error: `IPv${info.v} 대역에는 IPv${ip.v} 주소가 들어갈 수 없어요` };
    return { inside: info.network <= ip.n && ip.n <= info.last };
  }, [probe, info?.network, info?.last, info?.v]);

  const v = info?.v ?? 4;
  const cidr = info ? `${formatIp(info.v, info.network)}/${info.prefix}` : '';
  const my = info ? mysqlHosts(info) : null;
  const aws = info ? awsUsable(info) : null;

  return (
    <div className="stack">
      <label className="field">
        IP 주소 / CIDR
        <input className="input mono" value={text} onChange={(e) => setText(e.target.value)} placeholder="192.168.0.0/24, 10.0.0.1 255.255.255.0, 2001:db8::/48" spellCheck={false} autoComplete="off" />
        <span className="muted small" style={{ fontWeight: 400 }}>CIDR(/24), 넷마스크(255.255.255.0), 와일드카드 마스크(0.0.0.255), 주소만(/32·/128로 봐요) 모두 돼요</span>
      </label>
      <div className="row" style={{ gap: 6 }}>
        {EXAMPLES.map((x) => <button key={x} type="button" className="btn btn-sm mono" onClick={() => setText(x)}>{x}</button>)}
      </div>
      {parsed.error !== undefined && <div className="alert error">{parsed.error}</div>}
      {info && (
        <>
          <label className="field">
            접두 길이 /{info.prefix}
            <input type="range" min={0} max={BITS[v]} value={info.prefix} onChange={(e) => setPrefix(Number(e.target.value))} />
          </label>
          <div className="stat-grid wide">
            <div className="stat"><div className="label">대역 (CIDR)</div><div className="value mono" style={{ fontSize: 19 }}>{cidr}</div></div>
            <div className="stat"><div className="label">전체 주소</div><div className="value" style={{ fontSize: 19 }}>{count(info.total)}개</div></div>
            <div className="stat"><div className="label">{v === 4 ? '장비에 줄 수 있는 주소' : '주소 (브로드캐스트 없음)'}</div><div className="value" style={{ fontSize: 19 }}>{count(info.usable)}개</div></div>
          </div>
          {parsed.error === undefined && parsed.via === 'wildcard' && <div className="alert info small">마스크를 와일드카드 마스크(넷마스크를 뒤집은 값)로 읽었어요: {text.trim().split(/[\s/]+/)[1]}</div>}
          {info.offset !== 0n && info.prefix < BITS[v] && (
            <div className="alert info small">입력한 주소는 네트워크 주소가 아니라 이 대역의 {groupDigits(info.offset)}번째 주소(0부터)예요. 대역을 적을 때는 네트워크 주소로 써요: {cidr}</div>
          )}
          <dl className="kv">
            <Row k="네트워크 주소" v={formatIp(v, info.network)} />
            {v === 4 && <Row k="브로드캐스트 주소" v={formatIp(v, info.last)} />}
            {v === 6 && <Row k="마지막 주소" v={formatIp(v, info.last)} />}
            <Row k={v === 4 ? '사용 가능한 범위' : '주소 범위'} v={`${formatIp(v, info.firstHost)} ~ ${formatIp(v, info.lastHost)}`} />
            {v === 4 && <Row k="넷마스크" v={netmaskOf(info.prefix)} />}
            {v === 4 && <Row k="와일드카드 마스크" v={wildcardOf(info.prefix)} />}
            {v === 6 && <Row k="전체 표기" v={expandIPv6(info.addr)} />}
            {info.ipClass && <Row k="옛 클래스" v={`${info.ipClass} 클래스`} copy="" />}
            <Row k="종류" v={<SpecialNote info={info} />} copy="" />
            <Row k="2진 (입력 IP, 네트워크 비트 강조)" v={<Binary v={v} n={info.addr} prefix={info.prefix} />} copy={binaryOf(v, info.addr)} />
            <Row k="정수 (입력 IP)" v={info.addr.toString()} />
            <Row k="16진 (입력 IP)" v={`0x${info.addr.toString(16).padStart(BITS[v] / 4, '0')}`} />
            <Row k="역방향 DNS 이름 (입력 IP)" v={reverseDns(v, info.addr)} />
          </dl>
          {(my || aws !== null) && (
            <div className="stack" style={{ gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>다른 곳에 쓸 때</h3>
              <dl className="kv">
                {my && <Row k="MySQL·MariaDB 넷마스크" v={`'user'@'${my.netmask}'`} copy={my.netmask} />}
                {my && <Row k="MySQL CIDR" v={`'user'@'${my.cidr}'`} copy={my.cidr} />}
                {my?.wildcard && <Row k="MySQL·MariaDB % 패턴" v={`'user'@'${my.wildcard}'`} copy={my.wildcard} />}
                {aws !== null && <Row k="AWS 서브넷 사용 가능" v={`${groupDigits(aws)}개 (앞 4개·마지막 1개 예약)`} copy="" />}
              </dl>
              {my && (
                <p className="small muted" style={{ margin: 0 }}>
                  넷마스크 표기는 '접속 IP & 넷마스크 = 적은 IP'로 비교해서 네트워크 주소로 적어야 해요. CIDR 표기는 MySQL 8.4 문서에 있고, MariaDB 문서에는 넷마스크 표기만 있어요. % 패턴은 글자로 비교해서 /8·/16·/24처럼 점 단위로 끊길 때만 같은 범위가 돼요.
                </p>
              )}
              {v === 4 && aws === null && <p className="small muted" style={{ margin: 0 }}>AWS VPC 서브넷은 /16~/28만 만들 수 있어요.</p>}
            </div>
          )}
          <label className="field">
            이 대역에 들어가는지 볼 IP
            <input className="input mono" value={probe} onChange={(e) => setProbe(e.target.value)} placeholder={formatIp(v, info.firstHost)} spellCheck={false} />
          </label>
          {probeResult && (probeResult.error !== undefined ? <div className="alert error small">{probeResult.error}</div> : <div className={`alert small ${probeResult.inside ? 'ok' : 'info'}`}>{probeResult.inside ? `대역 안에 있어요 (${probe.trim()} ∈ ${cidr})` : `대역 밖이에요 (${probe.trim()} ∉ ${cidr})`}</div>)}
        </>
      )}
    </div>
  );
}

function RangeTab() {
  const [text, setText] = useState('10.0.0.5 - 10.0.0.20\n192.168.0.0/25\n192.168.0.128/25');
  const [probe, setProbe] = useState('');
  const s = useMemo(() => summarize(text), [text]);
  const hits = useMemo(() => {
    if (!probe.trim()) return null;
    const ip = parseIp(probe);
    if (ip.error !== undefined) return { error: ip.error };
    return { list: containing(s.ranges, ip.v, ip.n) };
  }, [probe, s]);
  const list = s.cidrs.join('\n');
  return (
    <div className="stack">
      <label className="field">
        대역·범위 (한 줄에 하나, 쉼표도 돼요)
        <textarea className="input mono" style={{ minHeight: 140 }} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        <span className="muted small" style={{ fontWeight: 400 }}>'시작 - 끝'(- 또는 ~), CIDR, 'IP 넷마스크', IP 하나. # 뒤는 주석이에요. 겹치거나 맞닿은 대역은 합쳐요</span>
      </label>
      {s.errors.map((e) => <div key={`${e.line}-${e.text}`} className="alert error small">{e.line}번째 줄 '{e.text}': {e.error}</div>)}
      {s.cidrs.length > 0 && (
        <>
          <div className="row" style={{ alignItems: 'center' }}>
            <b>최소 CIDR {s.cidrs.length}개</b>
            <span className="small muted">
              입력 {s.inputCount}개 → 범위 {s.ranges.length}개
              {s.total[4] > 0n && ` · IPv4 주소 ${count(s.total[4])}개`}
              {s.total[6] > 0n && ` · IPv6 주소 ${count(s.total[6])}개`}
            </span>
            <CopyButton text={list} label="목록 복사" />
          </div>
          <pre className="mono card" style={{ margin: 0, padding: 12, whiteSpace: 'pre-wrap' }}>{list}</pre>
          <div style={{ overflowX: 'auto' }}>
            <table className="table ip-table">
              <thead><tr><th>시작</th><th>끝</th><th>주소 수</th></tr></thead>
              <tbody>
                {s.ranges.map((r) => (
                  <tr key={`${r.v}-${r.start}`}><td className="mono">{formatIp(r.v, r.start)}</td><td className="mono">{formatIp(r.v, r.end)}</td><td>{count(r.end - r.start + 1n)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <label className="field">
        이 목록에 들어 있는지 볼 IP
        <input className="input mono" value={probe} onChange={(e) => setProbe(e.target.value)} placeholder="10.0.0.7" spellCheck={false} />
      </label>
      {hits && (hits.error !== undefined ? <div className="alert error small">{hits.error}</div> : <div className={`alert small ${hits.list.length ? 'ok' : 'info'}`}>{hits.list.length ? `들어 있어요: ${hits.list.map((r) => `${formatIp(r.v, r.start)} ~ ${formatIp(r.v, r.end)}`).join(', ')}` : '목록의 어느 대역에도 없어요'}</div>)}
    </div>
  );
}

function SplitTab() {
  const [text, setText] = useState('192.168.0.0/24');
  const [mode, setMode] = useState<SplitMode>('prefix');
  const [value, setValue] = useState('26');
  const parsed = useMemo(() => parseBlock(text), [text]);
  const n = Number(value);
  const plan = useMemo(() => {
    if (parsed.error !== undefined) return { error: parsed.error };
    const v = parsed.v;
    const np = mode === 'prefix' ? (Number.isInteger(n) && /^\d+$/.test(value.trim()) ? n : null) : mode === 'count' ? prefixForCount(v, parsed.prefix, n) : prefixForHosts(v, n);
    if (np === null || np > BITS[v]) return { error: mode === 'count' ? '이 대역으로는 그만큼 나눌 수 없어요' : mode === 'hosts' ? '호스트 수를 1 이상으로 넣어 주세요' : `접두 길이는 ${parsed.prefix}~${BITS[v]} 사이로 넣어 주세요` };
    if (np < parsed.prefix) return { error: mode === 'hosts' ? `호스트 ${groupDigits(BigInt(n))}대를 넣으려면 서브넷이 원래 대역(/${parsed.prefix})보다 커야 해요 (필요한 크기: /${np})` : `새 접두 길이는 원래 대역(/${parsed.prefix})과 같거나 길어야 해요 (지금 값: /${np})` };
    return { v, np, ...splitSubnet(v, parsed.addr, parsed.prefix, np, SPLIT_LIMIT) };
  }, [parsed, mode, value]);
  const csv = plan.error === undefined ? plan.rows.map((r) => `${formatIp(plan.v, r.network)}/${plan.np}`).join('\n') : '';
  return (
    <div className="stack">
      <label className="field">
        나눌 대역
        <input className="input mono" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      </label>
      <div className="row">
        <div className="field">
          나누는 기준
          <Segmented<SplitMode> value={mode} onChange={(m) => { setMode(m); setValue(m === 'prefix' ? '26' : m === 'count' ? '4' : '50'); }} options={[{ value: 'prefix', label: '새 접두 길이' }, { value: 'count', label: '서브넷 개수' }, { value: 'hosts', label: '서브넷당 호스트 수' }]} />
        </div>
        <label className="field">
          {mode === 'prefix' ? '접두 길이 (/n)' : mode === 'count' ? '최소 몇 개로' : '장비 몇 대씩'}
          <input className="input" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ''))} style={{ width: 140 }} />
        </label>
      </div>
      {plan.error !== undefined ? (
        <div className="alert error">{plan.error}</div>
      ) : (
        <>
          <div className="row" style={{ alignItems: 'center' }}>
            <b>/{plan.np} 서브넷 {count(plan.count)}개</b>
            <span className="small muted">서브넷마다 주소 {count(plan.size)}개{plan.v === 4 && plan.np <= 30 ? ` (장비 ${groupDigits(plan.size - 2n)}대)` : ''}{plan.count > BigInt(SPLIT_LIMIT) ? ` · 앞의 ${SPLIT_LIMIT}개만 보여요` : ''}</span>
            <CopyButton text={csv} label="목록 복사" />
          </div>
          {mode === 'hosts' && plan.v === 4 && <p className="small muted" style={{ margin: 0 }}>IPv4는 서브넷마다 네트워크·브로드캐스트 주소 2개를 더해서 계산해요.</p>}
          <div style={{ overflowX: 'auto' }}>
            <table className="table ip-table">
              <thead><tr><th>#</th><th>서브넷</th><th>{plan.v === 4 ? '사용 가능한 범위' : '주소 범위'}</th>{plan.v === 4 && <th>브로드캐스트</th>}</tr></thead>
              <tbody>
                {plan.rows.map((r, k) => (
                  <tr key={k}>
                    <td>{k + 1}</td>
                    <td className="mono">{formatIp(plan.v, r.network)}/{plan.np}</td>
                    <td className="mono">{formatIp(plan.v, r.firstHost)} ~ {formatIp(plan.v, r.lastHost)}</td>
                    {plan.v === 4 && <td className="mono">{formatIp(plan.v, r.last)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/** IPv4 넷마스크 표 (/0 ~ /32) */
function MaskTable() {
  const rows = Array.from({ length: 33 }, (_, p) => {
    const total = 1n << BigInt(32 - p);
    return { p, total, usable: p <= 30 ? total - 2n : total };
  });
  return (
    <details className="card">
      <summary><b>IPv4 넷마스크 표 (/0 ~ /32)</b></summary>
      <div style={{ overflowX: 'auto', marginTop: 12 }}>
        <table className="table ip-table">
          <thead><tr><th>CIDR</th><th>넷마스크</th><th>와일드카드</th><th>전체 주소</th><th>장비에 줄 수 있는 주소</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.p}><td className="mono">/{r.p}</td><td className="mono">{netmaskOf(r.p)}</td><td className="mono">{wildcardOf(r.p)}</td><td>{groupDigits(r.total)}</td><td>{groupDigits(r.usable)}{r.p === 31 ? ' (점대점, RFC 3021)' : ''}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export default function SubnetCalculator() {
  const [tab, setTab] = useState<Tab>('calc');
  return (
    <div className="stack">
      <section className="card stack">
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'calc', label: '서브넷 계산' }, { value: 'range', label: '범위 ↔ CIDR' }, { value: 'split', label: '서브넷 나누기' }]} />
        {tab === 'calc' && <CalcTab />}
        {tab === 'range' && <RangeTab />}
        {tab === 'split' && <SplitTab />}
      </section>
      <MaskTable />
    </div>
  );
}
