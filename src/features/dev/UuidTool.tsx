// UUID·ULID 만들기(v4·v7·v1·v6·v5·v3) + 분석(버전, 들어 있는 시각, DB별 표기)
import { Fragment, useEffect, useMemo, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import { downloadBlob } from '@/lib/download';
import { JOIN_LABEL, KIND_INFO, MAX_COUNT, NAMESPACES, formatUuid, generate, joinList, parseUuid, type JoinMode, type UuidInfo, type UuidKind } from '@/lib/uuid';

const KINDS: UuidKind[] = ['v4', 'v7', 'ulid', 'v1', 'v6', 'v5', 'v3', 'nil', 'max'];
const PREF_KEY = 'toolbox:uuid';
type Result<T> = (T & { error?: undefined }) | { error: string };

const fmtTime = (ms: number, tz: string) =>
  new Intl.DateTimeFormat('ko-KR', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, hour12: false }).format(ms);

export default function UuidTool() {
  const [kind, setKind] = useState<UuidKind>('v4');
  const [count, setCount] = useState(5);
  const [upper, setUpper] = useState(false);
  const [hyphens, setHyphens] = useState(true);
  const [braces, setBraces] = useState(false);
  const [join, setJoin] = useState<JoinMode>('lines');
  const [ns, setNs] = useState<string>(NAMESPACES.DNS);
  const [names, setNames] = useState('example.com');
  const [list, setList] = useState<string[]>([]);
  const [genError, setGenError] = useState('');
  const [query, setQuery] = useState('');
  const nameBased = kind === 'v5' || kind === 'v3';

  // 저장한 설정 불러오기 (SSR 값 불일치를 피하려고 effect에서)
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}');
      if (p.kind in KIND_INFO) setKind(p.kind);
      if (typeof p.count === 'number') setCount(p.count);
      if (p.join in JOIN_LABEL) setJoin(p.join);
      setUpper(!!p.upper);
      setHyphens(p.hyphens !== false);
      setBraces(!!p.braces);
    } catch {
      /* 저장값이 깨졌으면 기본값 */
    }
  }, []);
  useEffect(() => {
    localStorage.setItem(PREF_KEY, JSON.stringify({ kind, count, join, upper, hyphens, braces }));
  }, [kind, count, join, upper, hyphens, braces]);

  const run = () => {
    try {
      setList(generate(kind, { count, namespace: ns, names: names.split('\n').map((s) => s.trim()).filter(Boolean) }));
      setGenError('');
    } catch (e) {
      setList([]);
      setGenError((e as Error).message);
    }
  };
  // 종류·개수·이름이 바뀌면 바로 새로 만든다 (시각이 들어가므로 effect에서)
  useEffect(run, [kind, count, ns, names]);

  const output = joinList(list.map((u) => formatUuid(u, { upper, hyphens, braces })), join);

  const info = useMemo((): Result<UuidInfo> | null => {
    if (!query.trim()) return null;
    try {
      return parseUuid(query);
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [query]);

  return (
    <div className="stack">
      <section className="card stack">
        <h2 style={{ margin: 0 }}>만들기</h2>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }} role="radiogroup" aria-label="종류">
          {KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={`btn btn-sm${kind === k ? ' btn-primary' : ''}`} onClick={() => setKind(k)}>{KIND_INFO[k].label}</button>
          ))}
        </div>
        <p className="small muted" style={{ margin: 0 }}>{KIND_INFO[kind].desc}</p>

        {nameBased ? (
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <label className="field">
              네임스페이스
              <select className="input" value={Object.values(NAMESPACES).includes(ns as never) ? ns : ''} onChange={(e) => e.target.value && setNs(e.target.value)}>
                {Object.entries(NAMESPACES).map(([k, v]) => <option key={k} value={v}>{k}</option>)}
                <option value="">직접 입력</option>
              </select>
              <input className="input mono" value={ns} onChange={(e) => setNs(e.target.value)} aria-label="네임스페이스 UUID" />
            </label>
            <label className="field grow">
              이름 (한 줄에 하나)
              <textarea className="input mono" rows={4} value={names} onChange={(e) => setNames(e.target.value)} />
            </label>
          </div>
        ) : (
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label className="field">
              개수 (최대 {MAX_COUNT})
              <input className="input" type="number" min={1} max={MAX_COUNT} value={count} onChange={(e) => setCount(Math.min(MAX_COUNT, Math.max(1, Number(e.target.value) || 1)))} style={{ width: 120 }} />
            </label>
            <button type="button" className="btn btn-primary" onClick={run}>다시 만들기</button>
          </div>
        )}

        <div className="row" style={{ alignItems: 'center', gap: 14 }}>
          <label className="check"><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} disabled={kind === 'ulid'} /> 대문자</label>
          <label className="check"><input type="checkbox" checked={hyphens} onChange={(e) => setHyphens(e.target.checked)} disabled={kind === 'ulid'} /> 하이픈</label>
          <label className="check"><input type="checkbox" checked={braces} onChange={(e) => setBraces(e.target.checked)} disabled={kind === 'ulid'} /> {'{중괄호}'}</label>
          <label className="check">
            묶기
            <select className="input" value={join} onChange={(e) => setJoin(e.target.value as JoinMode)} style={{ width: 'auto' }}>
              {(Object.keys(JOIN_LABEL) as JoinMode[]).map((j) => <option key={j} value={j}>{JOIN_LABEL[j]}</option>)}
            </select>
          </label>
        </div>

        {genError ? (
          <div className="alert error">{genError}</div>
        ) : (
          <>
            <textarea className="input mono" readOnly rows={Math.min(12, Math.max(3, output.split('\n').length))} value={output} aria-label="만든 UUID" />
            <div className="row" style={{ alignItems: 'center' }}>
              <span className="grow small muted">{list.length.toLocaleString()}개</span>
              {list.length > 0 && <button type="button" className="btn btn-sm" onClick={() => setQuery(list[0])}>첫 번째 값 분석</button>}
              <CopyButton text={output} label="복사" />
              <button type="button" className="btn btn-sm" onClick={() => downloadBlob(new Blob([output], { type: 'text/plain;charset=utf-8' }), `uuid-${kind}.txt`)}>.txt 저장</button>
            </div>
          </>
        )}
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>분석</h2>
        <input className="input mono" placeholder="UUID, 하이픈 없는 32자리, 0x…, ULID, Base64 붙여 넣기" value={query} onChange={(e) => setQuery(e.target.value)} />
        {info?.error !== undefined && info && <div className="alert error">{info.error}</div>}
        {info && info.error === undefined && (
          <>
            <div className="row" style={{ gap: 6 }}>
              <span className="badge ok">{info.versionLabel}</span>
              {info.version !== null && <span className="badge">{info.variant}</span>}
              {info.inputForm !== 'UUID' && <span className="badge">{info.inputForm}로 입력</span>}
            </div>
            <dl className="kv kv-2">
              {info.timeMs !== undefined && (
                <>
                  <dt>들어 있는 시각 (KST)</dt>
                  <dd>{fmtTime(info.timeMs, 'Asia/Seoul')}{info.subMs100ns ? <span className="muted"> +{(info.subMs100ns / 10).toFixed(1)}µs</span> : null}</dd>
                  <dt>UTC</dt>
                  <dd>{new Date(info.timeMs).toISOString()}</dd>
                  <dt>Unix ms</dt>
                  <dd>{info.timeMs}</dd>
                  {(info.timeMs < Date.UTC(1990, 0, 1) || info.timeMs > Date.now() + 10 * 365 * 86400_000) && (
                    <>
                      <dt />
                      <dd className="small muted" style={{ fontFamily: 'inherit' }}>시각이 너무 옛날이거나 먼 미래예요. 직접 만든 예시 값이거나 다른 형식일 수 있어요.</dd>
                    </>
                  )}
                </>
              )}
              {info.clockSeq !== undefined && (
                <>
                  <dt>clock_seq</dt>
                  <dd>{info.clockSeq}</dd>
                  <dt>node</dt>
                  <dd>{info.node} <span className="muted small">{info.nodeRandom ? '(무작위 값)' : '(MAC 주소일 수 있어요)'}</span></dd>
                </>
              )}
            </dl>
            <dl className="kv">
              {info.forms.map((f) => (
                <Fragment key={f.label}>
                  <dt>{f.label}{f.note && <div className="small muted" style={{ fontWeight: 400 }}>{f.note}</div>}</dt>
                  <dd>{f.value}</dd>
                  <CopyButton text={f.value} />
                </Fragment>
              ))}
            </dl>
          </>
        )}
      </section>
    </div>
  );
}
