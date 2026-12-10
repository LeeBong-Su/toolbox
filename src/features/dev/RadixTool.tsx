// 진법 변환기: 2·8·10·16·N진수, 비트 폭(2의 보수), DB 정수형, SQL 변환식
import { useEffect, useMemo, useRef, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import {
  DETECTED_LABEL,
  WIDTHS,
  groupDigits,
  mysqlFit,
  parseNumber,
  pgFit,
  setBits,
  sqlConversions,
  toBase,
  widthInfo,
} from '@/lib/radix';

const STORE_KEY = 'toolbox:radix';
const BASES = [
  { value: 'auto', label: '자동' },
  { value: '2', label: '2진' },
  { value: '8', label: '8진' },
  { value: '10', label: '10진' },
  { value: '16', label: '16진' },
  { value: 'custom', label: '직접' },
] as const;
type BaseChoice = (typeof BASES)[number]['value'];
const DB_LABEL = { mysql: 'MySQL·MariaDB', postgresql: 'PostgreSQL', oracle: 'Oracle' } as const;
/** 표·칩을 너무 많이 그리지 않게 */
const BITS_MAX = 128;

const clampBase = (n: number) => Math.min(36, Math.max(2, Math.floor(n) || 2));

export default function RadixTool() {
  const [input, setInput] = useState('0xFF');
  const [choice, setChoice] = useState<BaseChoice>('auto');
  const [inBase, setInBase] = useState(36);
  const [outBase, setOutBase] = useState(36);
  const [upper, setUpper] = useState(true);
  const [group, setGroup] = useState(true);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
      if (typeof s?.input === 'string') setInput(s.input);
      if (BASES.some((b) => b.value === s?.choice)) setChoice(s.choice);
      if (Number.isInteger(s?.inBase)) setInBase(clampBase(s.inBase));
      if (Number.isInteger(s?.outBase)) setOutBase(clampBase(s.outBase));
      if (typeof s?.upper === 'boolean') setUpper(s.upper);
      if (typeof s?.group === 'boolean') setGroup(s.group);
    } catch {
      /* 기본값 */
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ input, choice, inBase, outBase, upper, group }));
    } catch {
      /* 사생활 보호 모드 등 */
    }
  }, [input, choice, inBase, outBase, upper, group]);

  const base = choice === 'auto' ? 'auto' : choice === 'custom' ? inBase : Number(choice);
  const parsed = useMemo(() => parseNumber(input, base), [input, base]);
  const ok = 'value' in parsed ? parsed : null;
  const v = ok?.value ?? 0n;

  const rows = ok
    ? [
        { label: '2진수', base: 2, size: 4, sep: ' ', prefix: '0b' },
        { label: '8진수', base: 8, size: 3, sep: ' ', prefix: '0o' },
        { label: '10진수', base: 10, size: 3, sep: ',', prefix: '' },
        { label: '16진수', base: 16, size: 4, sep: ' ', prefix: '0x' },
        { label: `${outBase}진수`, base: outBase, size: 0, sep: '', prefix: '' },
      ].map((r) => {
        const raw = toBase(v, r.base, upper);
        const copy = r.prefix ? (raw.startsWith('-') ? `-${r.prefix}${raw.slice(1)}` : r.prefix + raw) : raw;
        return { ...r, raw, copy, shown: group && r.size ? groupDigits(raw, r.size, r.sep) : raw };
      })
    : [];
  const bitLen = ok ? (v < 0n ? -v : v).toString(2).length : 0;
  const bits = ok ? setBits(v) : null;
  const sql = useMemo(() => (ok ? sqlConversions(ok) : []), [ok]);
  const fit = ok ? mysqlFit(v) : null;

  return (
    <div className="stack">
      <section className="card stack">
        <label className="field">
          변환할 수
          <input className="input mono rd-input" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} autoComplete="off" placeholder="예: 255, 0xFF, 0b1010, X'0FFF', -1" aria-label="변환할 수" />
        </label>
        <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <Segmented<BaseChoice> value={choice} options={BASES.map((b) => ({ value: b.value, label: b.label }))} onChange={setChoice} />
          {choice === 'custom' && (
            <label className="row" style={{ gap: 6, alignItems: 'center' }}>
              <input className="input" type="number" min={2} max={36} value={inBase} onChange={(e) => setInBase(clampBase(Number(e.target.value)))} style={{ width: 72 }} aria-label="입력 진법 (2~36)" />
              진수
            </label>
          )}
        </div>
        {!ok ? (
          <div className="alert error">{'error' in parsed ? parsed.error : ''}</div>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>
            {ok.detected === 'chosen' ? `${ok.base}진수로 읽었어요` : `${DETECTED_LABEL[ok.detected]}로 읽었어요`} · {bitLen}비트{v < 0n ? ' (부호 빼고)' : ''}
            {ok.leadingZero && <> · 0으로 시작하는 수를 C·Java·chmod는 8진수로 읽어요. 8진수면 0o를 붙이거나 '8진'을 고르세요</>}
          </p>
        )}
      </section>

      {ok && (
        <>
          <section className="card stack">
            <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
              <label className="check"><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} /> 대문자로</label>
              <label className="check"><input type="checkbox" checked={group} onChange={(e) => setGroup(e.target.checked)} /> 자릿수 묶어 보기</label>
              <label className="row" style={{ gap: 6, alignItems: 'center' }}>
                직접 진법
                <input className="input" type="number" min={2} max={36} value={outBase} onChange={(e) => setOutBase(clampBase(Number(e.target.value)))} style={{ width: 72 }} aria-label="출력 진법 (2~36)" />
              </label>
            </div>
            <dl className="kv rd-out">
              {rows.map((r) => (
                <div key={r.label} style={{ display: 'contents' }}>
                  <dt>{r.label}</dt>
                  <dd>{r.shown}</dd>
                  <dd>
                    <CopyButton text={r.copy} label={r.prefix ? `${r.prefix} 붙여 복사` : '복사'} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="card stack">
            <h2 style={{ margin: 0 }}>비트 폭과 2의 보수</h2>
            <div className="rd-table-wrap">
              <table className="table rd-widths">
                <thead>
                  <tr>
                    <th>폭</th>
                    <th>16진수 (2의 보수)</th>
                    <th>부호 없는 값</th>
                    <th>부호 있는 값</th>
                  </tr>
                </thead>
                <tbody>
                  {WIDTHS.map((b) => {
                    const w = widthInfo(v, b);
                    return (
                      <tr key={b}>
                        <th scope="row">{b}비트</th>
                        {w.pattern === null ? (
                          <td colSpan={3} className="muted">안 들어가요</td>
                        ) : (
                          <>
                            <td className="mono">{toBase(w.pattern, 16, upper).padStart(b / 4, '0')}</td>
                            <td className={`mono${w.fitsUnsigned ? '' : ' muted'}`}>{w.asUnsigned!.toString()}</td>
                            <td className={`mono${w.fitsSigned ? '' : ' muted'}`}>{w.asSigned!.toString()}</td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <dl className="kv kv-2">
              <dt>MySQL 정수형</dt>
              <dd>{fit?.signed || fit?.unsigned ? [fit.signed, fit.unsigned].filter(Boolean).join(' 또는 ') : v < 0n ? 'BIGINT보다 작아서 DECIMAL이 필요해요' : 'BIGINT UNSIGNED보다 커서 DECIMAL이 필요해요'}</dd>
              <dt>PostgreSQL 정수형</dt>
              <dd>{pgFit(v)}</dd>
            </dl>
            {bits && bits.length > 0 && bits[bits.length - 1] < BITS_MAX && (
              <div>
                <div className="small muted" style={{ marginBottom: 4 }}>켜진 비트 {bits.length}개 (플래그·비트마스크 값 풀기)</div>
                <div className="rd-bits">
                  {bits.map((i) => (
                    <span key={i} className="badge">
                      비트 {i}{i < 31 ? ` = ${(1 << i).toLocaleString('ko-KR')}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="card stack">
            <h2 style={{ margin: 0 }}>SQL로 바꾸기</h2>
            {sql.map((g) => (
              <div key={g.db} className="rd-sql">
                <h3>{DB_LABEL[g.db]}</h3>
                {g.unavailable ? (
                  <p className="small muted" style={{ margin: 0 }}>{g.unavailable}</p>
                ) : (
                  <ul>
                    {g.lines.map((l) => (
                      <li key={l.sql}>
                        <code>{l.sql}</code>
                        <span className="muted">→</span>
                        <code className="rd-result">{l.result}</code>
                        {l.note && <span className="small muted">{l.note}</span>}
                        <CopyButton text={l.sql} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            <p className="small muted" style={{ margin: 0 }}>결과는 MariaDB 11.4, PostgreSQL 17, Oracle 23 Free에서 실제로 실행해 본 것과 같은 규칙으로 계산해요.</p>
          </section>
        </>
      )}
    </div>
  );
}
