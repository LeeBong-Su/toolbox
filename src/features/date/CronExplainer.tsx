// cron 표현식 해석: 풀이, 다음 실행 시각
import { useEffect, useMemo, useState } from 'react';
import { CRON_PRESETS, analyzeCron, nextRuns } from '@/lib/cron';
import { COMMON_TIMEZONES, formatWallTime, relativeFromNow } from '@/lib/epoch';

const COUNT = 10;

export default function CronExplainer() {
  const [expr, setExpr] = useState('0 9 * * 1-5');
  const [tz, setTz] = useState('Asia/Seoul');
  const [now, setNow] = useState<number | null>(null);

  // 현재 시각은 클라이언트에서만 (SSR 불일치 방지). 1분마다 갱신
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const result = useMemo(() => {
    try {
      return { a: analyzeCron(expr) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [expr]);
  const a = 'a' in result ? result.a : null;
  const runs = useMemo(() => (a && now !== null ? nextRuns(a.expanded, COUNT, { from: new Date(now), timezone: tz }) : []), [a, now, tz]);

  return (
    <div className="stack">
      <section className="card stack">
        <label className="field">
          cron 표현식
          <input className="input mono" style={{ fontSize: 20 }} value={expr} onChange={(e) => setExpr(e.target.value)} spellCheck={false} placeholder="분 시 일 월 요일" />
        </label>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {CRON_PRESETS.map((p) => (
            <button key={p.expr} type="button" className="btn btn-sm" onClick={() => setExpr(p.expr)} title={p.expr}>{p.label}</button>
          ))}
        </div>
        {'error' in result && <div className="alert error">{result.error}</div>}
        {a && (
          <>
            {a.description && <p className="big-result" style={{ margin: 0 }}>{a.description}</p>}
            <div className="cron-fields">
              {a.fields.map((f) => (
                <div key={f.name} className="stat">
                  <div className="label">{f.name}</div>
                  <div className="value mono">{f.value}</div>
                  <div className="small muted">{f.meaning}</div>
                </div>
              ))}
            </div>
            {a.domOrDow && (
              <div className="alert info">
                일과 요일이 둘 다 지정돼 있어요. 표준 cron(리눅스 crontab)은 <b>둘 중 하나만 맞아도</b> 실행해요. 예를 들어 <code>0 9 1 * 1</code>은 '1일이면서 월요일'이 아니라 '1일 또는 월요일'이에요.
              </div>
            )}
            {a.hasSeconds && <div className="alert info">필드가 6개라 맨 앞을 초로 봤어요 (Spring·Quartz 방식). 리눅스 crontab은 초 필드가 없어요.</div>}
          </>
        )}
      </section>

      {a && (
        <section className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0 }}>다음 실행 시각</h2>
            <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              기준 타임존
              <select className="input" style={{ width: 'auto' }} value={tz} onChange={(e) => setTz(e.target.value)}>
                {COMMON_TIMEZONES.map((z) => <option key={z} value={z}>{z}</option>)}
              </select>
            </label>
          </div>
          <p className="small muted" style={{ margin: 0 }}>서버의 타임존에 맞춰 고르세요. 같은 표현식이라도 서버가 UTC면 한국 시각으로 9시간 늦게 돌아요.</p>
          {now !== null && runs.length === 0 && <div className="alert error">이 표현식은 실행될 날이 오지 않아요 (예: 2월 30일·31일)</div>}
          {runs.length > 0 && (
            <ol className="mono small" style={{ margin: 0, paddingLeft: 24, lineHeight: 1.9 }}>
              {runs.map((d) => (
                <li key={d.getTime()}>
                  {formatWallTime(d.getTime(), tz)}
                  {tz !== 'Asia/Seoul' && <span className="muted"> · KST {formatWallTime(d.getTime(), 'Asia/Seoul').slice(5, 16)}</span>}
                  <span className="muted"> · {now !== null && relativeFromNow(d.getTime(), now)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
