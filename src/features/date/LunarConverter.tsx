// 음력 ↔ 양력 변환, 음력 기념일의 해마다 양력 날짜
import { useEffect, useMemo, useState } from 'react';
import Segmented from '@/components/ui/Segmented';
import { formatYmd, leapMonthOf, lunarMonthDays, lunarToSolar, solarToLunar, yearlySolarDates, type LunarInfo, type Ymd } from '@/lib/lunar';

type Result<T> = (T & { error?: undefined }) | { error: string };

type Mode = 'solar' | 'lunar';
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
const weekday = (d: Ymd) => WEEKDAY[new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay()];
const dayNo = (d: Ymd) => Math.floor(Date.UTC(d.year, d.month - 1, d.day) / 86_400_000);

export default function LunarConverter() {
  const [mode, setMode] = useState<Mode>('lunar');
  const [solar, setSolar] = useState('');
  const [ly, setLy] = useState('');
  const [lm, setLm] = useState('1');
  const [ld, setLd] = useState('1');
  const [leap, setLeap] = useState(false);
  const [today, setToday] = useState<Ymd | null>(null);

  // 오늘 날짜(KST)는 클라이언트에서만
  useEffect(() => {
    const k = new Date(Date.now() + 9 * 3600_000);
    const t = { year: k.getUTCFullYear(), month: k.getUTCMonth() + 1, day: k.getUTCDate() };
    setToday(t);
    setSolar(formatYmd(t));
    setLy(String(t.year));
  }, []);

  const solarResult = useMemo((): Result<{ info: LunarInfo; date: Ymd }> | null => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(solar);
    if (!m) return null;
    try {
      return { info: solarToLunar({ year: +m[1], month: +m[2], day: +m[3] }), date: { year: +m[1], month: +m[2], day: +m[3] } };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [solar]);

  const lunarInput = { year: Number(ly), month: Number(lm), day: Number(ld), leap };
  const lunarValid = Number.isInteger(lunarInput.year) && lunarInput.year >= 1000 && lunarInput.year <= 2050;
  const leapOfYear = lunarValid ? leapMonthOf(lunarInput.year) : 0;
  const lunarResult = useMemo((): Result<{ solar: Ymd; info: LunarInfo }> | null => {
    if (!lunarValid || !ld || !lm) return null;
    try {
      const s = lunarToSolar(lunarInput);
      return { solar: s, info: solarToLunar(s) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [ly, lm, ld, leap]);
  const monthDays = lunarValid && (!leap || leapOfYear === lunarInput.month) ? lunarMonthDays(lunarInput.year, lunarInput.month, leap) : null;

  // 기념일 표는 음력 → 양력 모드에서만. 올해부터 10년
  const yearly = useMemo(() => {
    if (mode !== 'lunar' || !today || !lunarResult || lunarResult.error !== undefined) return [];
    return yearlySolarDates(lunarInput.month, lunarInput.day, leap, today.year, 10);
  }, [mode, today, lunarResult, lm, ld, leap]);

  return (
    <div className="stack">
      <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: 'lunar', label: '음력 → 양력' }, { value: 'solar', label: '양력 → 음력' }]} />

      {mode === 'solar' ? (
        <section className="card stack">
          <label className="field" style={{ maxWidth: 240 }}>
            양력 날짜
            <input type="date" className="input" value={solar} min="1000-02-13" max="2050-12-31" onChange={(e) => setSolar(e.target.value)} />
          </label>
          {solarResult?.error !== undefined && <div className="alert error">{solarResult.error}</div>}
          {solarResult && solarResult.error === undefined && (
            <>
              <p className="big-result" style={{ margin: 0 }}>
                음력 {solarResult.info.year}년 {solarResult.info.leap ? '윤' : ''}{solarResult.info.month}월 {solarResult.info.day}일
              </p>
              <dl className="kv kv-2">
                <dt>양력</dt>
                <dd>{solar} ({weekday(solarResult.date)})</dd>
                <dt>간지</dt>
                <dd>{solarResult.info.gapja.year} {solarResult.info.gapja.month} {solarResult.info.gapja.day} <span className="muted">({solarResult.info.gapjaHanja.year} {solarResult.info.gapjaHanja.month} {solarResult.info.gapjaHanja.day})</span></dd>
                <dt>띠</dt>
                <dd>{solarResult.info.ddi}띠 <span className="muted small">(음력 설 기준)</span></dd>
              </dl>
            </>
          )}
        </section>
      ) : (
        <section className="card stack">
          <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label className="field" style={{ width: 110 }}>
              음력 연도
              <input className="input" inputMode="numeric" value={ly} onChange={(e) => setLy(e.target.value.replace(/\D/g, ''))} />
            </label>
            <label className="field" style={{ width: 90 }}>
              월
              <select className="input" value={lm} onChange={(e) => setLm(e.target.value)}>
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}월</option>)}
              </select>
            </label>
            <label className="field" style={{ width: 90 }}>
              일
              <select className="input" value={ld} onChange={(e) => setLd(e.target.value)}>
                {Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>{i + 1}일</option>)}
              </select>
            </label>
            <label className="check" style={{ paddingBottom: 10 }}>
              <input type="checkbox" checked={leap} onChange={(e) => setLeap(e.target.checked)} /> 윤달
            </label>
          </div>
          {lunarValid && (
            <p className="small muted" style={{ margin: 0 }}>
              음력 {lunarInput.year}년은 {leapOfYear ? `윤${leapOfYear}월이 있어요` : '윤달이 없어요'}
              {monthDays && ` · ${leap ? '윤' : ''}${lunarInput.month}월은 ${monthDays === 30 ? '큰달(30일)' : '작은달(29일)'}`}
            </p>
          )}
          {!lunarValid && ly && <div className="alert error">음력은 1000년 ~ 2050년 사이만 변환할 수 있어요</div>}
          {lunarResult?.error !== undefined && <div className="alert error">{lunarResult.error}</div>}
          {lunarResult && lunarResult.error === undefined && (
            <>
              <p className="big-result" style={{ margin: 0 }}>
                양력 {formatYmd(lunarResult.solar)} ({weekday(lunarResult.solar)})
              </p>
              <dl className="kv kv-2">
                <dt>간지</dt>
                <dd>{lunarResult.info.gapja.year} {lunarResult.info.gapja.month} {lunarResult.info.gapja.day}</dd>
                {today && (
                  <>
                    <dt>오늘부터</dt>
                    <dd>{(() => { const n = dayNo(lunarResult.solar) - dayNo(today); return n === 0 ? '오늘이에요' : n > 0 ? `${n}일 남았어요` : `${-n}일 지났어요`; })()}</dd>
                  </>
                )}
              </dl>
            </>
          )}
        </section>
      )}

      {yearly.length > 0 && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>
            해마다 음력 {leap ? '윤' : ''}{lm}월 {ld}일은 양력으로
          </h2>
          <p className="small muted" style={{ margin: 0 }}>음력 생일·제삿날을 달력에 옮길 때 쓰세요.</p>
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr><th>음력 연도</th><th>양력</th><th>요일</th><th>참고</th></tr>
              </thead>
              <tbody>
                {yearly.map((r) => {
                  const past = today ? dayNo(r.solar) < dayNo(today) : false;
                  return (
                    <tr key={r.lunarYear} style={past ? { opacity: 0.5 } : undefined}>
                      <td>{r.lunarYear}</td>
                      <td className="mono">{formatYmd(r.solar)}</td>
                      <td>{weekday(r.solar)}</td>
                      <td className="small muted">{r.note ?? ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
