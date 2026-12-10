// 정규식 테스터
import { useEffect, useMemo, useRef, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import { FLAG_LABEL, REGEX_DIALECTS, REGEX_EXAMPLES, REGEX_FLAGS, normFlags, parseLiteral, segments, toSqlRegex, type RegexDialect, type RunResult } from '@/lib/regex';
import type { RegexJob, RegexReply } from '@/workers/regex.worker';

/** 이 시간 안에 끝나지 않으면 워커를 끝내고 '시간 초과'로 알린다 */
const TIMEOUT_MS = 2000;
/** 하이라이트로 보여 줄 최대 글자 수 */
const VIEW_MAX = 200_000;
/** 매치 표에 보여 줄 최대 행 수 */
const TABLE_MAX = 200;
const STORE_KEY = 'toolbox:regex';

const fmt = (n: number) => n.toLocaleString('ko-KR');

type View = { kind: 'idle' } | { kind: 'busy' } | { kind: 'timeout' } | { kind: 'broken' } | { kind: 'done'; result: RunResult | { error: string }; ms: number };

export default function RegexTester() {
  const [pattern, setPattern] = useState('');
  const [flags, setFlags] = useState('g');
  const [text, setText] = useState('');
  const [replaceOn, setReplaceOn] = useState(false);
  const [replacement, setReplacement] = useState('');
  const [dialect, setDialect] = useState<RegexDialect>('mysql');
  const [column, setColumn] = useState('col');
  const [view, setView] = useState<View>({ kind: 'idle' });

  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  const pending = useRef<number | null>(null);
  const ready = useRef(false);
  const killTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // DB 선택은 기억해 둔다
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
      if (saved?.dialect && REGEX_DIALECTS.some((d) => d.value === saved.dialect)) setDialect(saved.dialect);
      if (typeof saved?.column === 'string') setColumn(saved.column);
    } catch {
      /* 무시 */
    }
  }, []);
  const remember = (d: RegexDialect, c: string) => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ dialect: d, column: c }));
    } catch {
      /* 무시 */
    }
  };

  const clearKill = () => {
    if (killTimer.current) clearTimeout(killTimer.current);
    killTimer.current = null;
  };
  const killWorker = () => {
    worker.current?.terminate();
    worker.current = null;
    ready.current = false;
    clearKill();
  };
  // 시간 제한은 워커가 준비된 뒤부터 잰다 (첫 실행 때 워커 파일을 내려받는 시간은 빼려고)
  const startKill = (id: number) => {
    clearKill();
    killTimer.current = setTimeout(() => {
      if (pending.current !== id) return;
      killWorker();
      pending.current = null;
      setView({ kind: 'timeout' });
    }, TIMEOUT_MS);
  };
  const getWorker = () => {
    if (!worker.current) {
      const w = new Worker(new URL('../../workers/regex.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<RegexReply>) => {
        if ('ready' in e.data) {
          ready.current = true;
          if (pending.current !== null) startKill(pending.current);
          return;
        }
        if (e.data.id !== seq.current) return; // 지난 요청의 답
        pending.current = null;
        clearKill();
        setView({ kind: 'done', result: e.data.result, ms: e.data.ms });
      };
      w.onerror = () => {
        killWorker();
        pending.current = null;
        setView({ kind: 'broken' });
      };
      worker.current = w;
    }
    return worker.current;
  };
  // 화면이 뜨면 워커를 미리 띄워 둔다
  useEffect(() => {
    getWorker();
    return () => killWorker();
  }, []);

  // 입력이 바뀌면 잠깐 기다렸다가 워커에서 실행. 앞 요청이 아직 돌고 있으면(느린 패턴) 워커를 새로 띄운다
  useEffect(() => {
    if (!pattern) {
      setView({ kind: 'idle' });
      return;
    }
    const id = ++seq.current;
    const t = setTimeout(() => {
      if (pending.current !== null && ready.current) killWorker(); // 앞 요청이 아직 도는 중(느린 패턴)
      clearKill();
      pending.current = id;
      setView((v) => (v.kind === 'done' ? v : { kind: 'busy' }));
      getWorker().postMessage({ id, pattern, flags, text, replacement: replaceOn ? replacement : null } satisfies RegexJob);
      if (ready.current) startKill(id);
    }, 120);
    return () => clearTimeout(t);
  }, [pattern, flags, text, replaceOn, replacement]);

  const onPattern = (v: string) => {
    // '/abc/gi'를 붙여 넣으면 패턴과 플래그로 나눈다
    const lit = v.startsWith('/') ? parseLiteral(v) : null;
    if (lit) {
      setPattern(lit.pattern);
      setFlags(normFlags(lit.flags));
    } else setPattern(v);
  };
  const toggleFlag = (f: string) => setFlags((cur) => normFlags(cur.includes(f) ? cur.replace(f, '') : cur + f));
  const loadExample = (label: string) => {
    const e = REGEX_EXAMPLES.find((x) => x.label === label);
    if (!e) return;
    setPattern(e.pattern);
    setFlags(e.flags);
    setText(e.text);
    setReplaceOn(e.replace !== undefined);
    setReplacement(e.replace ?? '');
  };

  const result = view.kind === 'done' && !('error' in view.result) ? (view.result as RunResult) : null;
  const error = view.kind === 'done' && 'error' in view.result ? view.result.error : null;
  const segs = useMemo(() => (result ? segments(text.slice(0, VIEW_MAX), result.matches.filter((m) => m.end <= VIEW_MAX)) : null), [result, text]);
  const sql = useMemo(() => (pattern && !error ? toSqlRegex(pattern, flags, dialect, column) : null), [pattern, flags, dialect, column, error]);
  const groupHeads = result ? Array.from({ length: result.groupCount }, (_, i) => (result.groupNames[i + 1] ? `${i + 1} · ${result.groupNames[i + 1]}` : `${i + 1}`)) : [];

  return (
    <div className="stack">
      <section className="card stack">
        <label className="field">
          정규식
          <div className="rx-pattern">
            <span className="rx-slash">/</span>
            <input className="input mono" value={pattern} onChange={(e) => onPattern(e.target.value)} spellCheck={false} autoComplete="off" placeholder="\d{3}-\d{4}  또는 /패턴/gi 를 그대로 붙여 넣기" aria-label="정규식 패턴" />
            <span className="rx-slash">/{flags}</span>
          </div>
        </label>
        <div className="rx-flags" role="group" aria-label="플래그">
          {REGEX_FLAGS.map((f) => (
            <label key={f} className="check" title={FLAG_LABEL[f]}>
              <input type="checkbox" checked={flags.includes(f)} onChange={() => toggleFlag(f)} /> <code>{f}</code> {FLAG_LABEL[f]}
            </label>
          ))}
        </div>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <select className="input" style={{ width: 'auto' }} value="" onChange={(e) => loadExample(e.target.value)} aria-label="자주 쓰는 패턴">
            <option value="">자주 쓰는 패턴 넣기…</option>
            {REGEX_EXAMPLES.map((e) => (
              <option key={e.label} value={e.label}>{e.label}</option>
            ))}
          </select>
          {(pattern || text) && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setPattern(''); setText(''); setReplacement(''); setReplaceOn(false); }}>지우기</button>
          )}
        </div>
        <label className="field">
          테스트할 글
          <textarea className="input mono" style={{ minHeight: 160, fontWeight: 400 }} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder="정규식으로 찾아볼 글을 붙여 넣으세요" />
        </label>
      </section>

      {pattern && (
        <section className="card stack">
          <div className="rx-status">
            {view.kind === 'busy' && <span className="muted">찾는 중…</span>}
            {view.kind === 'timeout' && (
              <div className="alert error">
                {fmt(TIMEOUT_MS / 1000)}초 안에 끝나지 않아 멈췄어요. (a+)+처럼 수량자가 겹친 패턴은 맞지 않는 글에서 경우의 수가 폭발할 수 있어요(백트래킹). 패턴을 줄이거나 글을 나눠 보세요.
              </div>
            )}
            {view.kind === 'broken' && <div className="alert error">정규식 실행기를 불러오지 못했어요. 새로고침해 보세요.</div>}
            {error && <div className="alert error">정규식 오류: {error}</div>}
            {result && (
              <span>
                매치 <b>{fmt(result.total)}{result.capped ? '+' : ''}</b>개 · 그룹 {fmt(result.groupCount)}개{' '}
                <span className="muted small">· {view.kind === 'done' && view.ms < 1 ? '1ms 미만' : `${fmt(Math.round(view.kind === 'done' ? view.ms : 0))}ms`}</span>
                {!flags.includes('g') && result.total > 0 && <span className="muted small"> · g가 꺼져 있어 첫 매치만 찾았어요</span>}
              </span>
            )}
          </div>

          {result && segs && text && (
            <div className="rx-view mono" aria-label="찾은 위치">
              {segs.map((s, i) =>
                s.match === undefined ? (
                  <span key={i}>{s.text}</span>
                ) : (
                  <mark key={i} className={s.match % 2 ? 'rx-m1' : 'rx-m0'} title={`${s.match + 1}번째 매치`}>
                    {s.text || '\u200b'}
                  </mark>
                ),
              )}
            </div>
          )}
          {result && text.length > VIEW_MAX && <p className="muted small" style={{ margin: 0 }}>글이 길어서 앞의 {fmt(VIEW_MAX)}자만 색칠했어요. 매치 수는 전체로 셌어요.</p>}

          {result && result.matches.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table className="table rx-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>줄:칸</th>
                    <th>매치</th>
                    {groupHeads.map((h) => (
                      <th key={h}>그룹 {h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.matches.slice(0, TABLE_MAX).map((m, i) => (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      <td className="mono">{m.line}:{m.col}</td>
                      <td><code className="rx-cell">{m.text === '' ? <span className="muted">(빈 문자열)</span> : m.text}</code></td>
                      {m.groups.map((g, k) => (
                        <td key={k}><code className="rx-cell">{g === undefined ? <span className="muted">—</span> : g}</code></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.matches.length > TABLE_MAX && <p className="muted small" style={{ margin: '6px 0 0' }}>표에는 앞의 {fmt(TABLE_MAX)}개만 보여요.</p>}
            </div>
          )}
        </section>
      )}

      <section className="card stack">
        <label className="check"><input type="checkbox" checked={replaceOn} onChange={(e) => setReplaceOn(e.target.checked)} /> 치환해 보기</label>
        {replaceOn && (
          <>
            <label className="field">
              바꿀 문자열
              <input className="input mono" value={replacement} onChange={(e) => setReplacement(e.target.value)} spellCheck={false} placeholder="$1, $<이름>, $& 를 쓸 수 있어요 (비우면 지우기)" />
            </label>
            {result?.replaced !== null && result?.replaced !== undefined && (
              <>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="small muted">치환 결과{!flags.includes('g') && ' (g가 꺼져 있어 첫 매치만 바꿨어요)'}</span>
                  <CopyButton text={result.replaced} />
                </div>
                <textarea className="input mono" style={{ minHeight: 120, fontWeight: 400 }} readOnly value={result.replaced} aria-label="치환 결과" />
              </>
            )}
          </>
        )}
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>SQL 조건으로 옮기기</h2>
        <div className="row" style={{ gap: 12, alignItems: 'flex-end' }}>
          <label className="field">
            DB
            <select className="input" value={dialect} onChange={(e) => { const d = e.target.value as RegexDialect; setDialect(d); remember(d, column); }}>
              {REGEX_DIALECTS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            컬럼 이름
            <input className="input mono" value={column} onChange={(e) => { setColumn(e.target.value); remember(dialect, e.target.value); }} spellCheck={false} style={{ width: 180 }} />
          </label>
        </div>
        {sql ? (
          <>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <code className="rx-sql">{sql.sql}</code>
              <CopyButton text={sql.sql} />
            </div>
            {sql.notes.length > 0 && (
              <ul className="rx-notes">
                {sql.notes.map((n) => (
                  <li key={n.text} className={n.level}>{n.text}</li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>정규식을 넣으면 고른 DB의 WHERE 조건으로 바꿔 보여 줘요.</p>
        )}
      </section>
    </div>
  );
}
