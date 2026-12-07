// 영업일 계산기: 기간 내 영업일 수 / n 영업일 후 날짜
import { useEffect, useState } from 'react';
import Segmented from '@/components/ui/Segmented';
import { formatYMD, parseYMD, today, weekdayKo, WEEKDAY_KO } from '@/lib/date';
import { HOLIDAY_YEAR_MAX, HOLIDAY_YEAR_MIN, loadHolidays } from '@/lib/holidays';
import { addWorkdays, countWorkdays, type DayInfo, type WorkdayCount, type WorkdayOptions } from '@/lib/workdays';

type Mode = 'count' | 'add';

function HolidayList({ items }: { items: DayInfo[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
      {items.map((h) => (
        <li key={h.date}>
          {h.date} ({WEEKDAY_KO[h.weekday]}) {h.holidayNames.join(', ')}
        </li>
      ))}
    </ul>
  );
}

export default function WorkdayCalculator() {
  const [mode, setMode] = useState<Mode>('count');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [n, setN] = useState('10');
  const [opt, setOpt] = useState<Required<WorkdayOptions>>({
    includeStart: true,
    includeEnd: true,
    excludeSaturday: true,
    excludeSunday: true,
    excludeHolidays: true,
  });
  const [countRes, setCountRes] = useState<WorkdayCount | null>(null);
  const [addRes, setAddRes] = useState<{ date: string; skipped: DayInfo[] } | null>(null);
  const [missing, setMissing] = useState<number[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = today();
    setStart(formatYMD(t));
    setEnd(formatYMD({ y: t.y, m: t.m, d: new Date(Date.UTC(t.y, t.m, 0)).getUTCDate() })); // 이번 달 말일
  }, []);

  // 입력이 바뀔 때마다 다시 계산 (공휴일 데이터는 연도별로 비동기 로딩)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setError('');
      const a = parseYMD(start);
      if (!a) return;
      try {
        if (mode === 'count') {
          const b = parseYMD(end);
          if (!b) return;
          const { holidays, missing } = await loadHolidays(a.y, b.y);
          if (cancelled) return;
          setMissing(missing);
          setCountRes(countWorkdays(a, b, holidays, opt));
        } else {
          const k = Number(n);
          if (!Number.isInteger(k)) return setError('영업일 수는 정수로 입력해 주세요');
          if (Math.abs(k) > 3000) return setError('3,000 영업일까지만 계산할 수 있어요');
          // 넉넉하게 앞뒤 연도까지 불러온다 (1년 ≈ 250영업일)
          const span = Math.ceil(Math.abs(k) / 240) + 1;
          const { holidays, missing } = await loadHolidays(k >= 0 ? a.y : a.y - span, k >= 0 ? a.y + span : a.y);
          if (cancelled) return;
          setMissing(missing);
          const r = addWorkdays(a, k, holidays, opt);
          setAddRes({ date: `${formatYMD(r.date)} (${weekdayKo(r.date)})`, skipped: r.skipped });
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, start, end, n, opt]);

  const toggle = (k: keyof WorkdayOptions) => setOpt((o) => ({ ...o, [k]: !o[k] }));

  return (
    <div className="stack">
      <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: 'count', label: '기간 영업일 수' }, { value: 'add', label: 'n 영업일 후 날짜' }]} />

      <section className="card stack">
        <div className="row">
          <label className="field grow">{mode === 'count' ? '시작일' : '기준일'}<input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          {mode === 'count' ? (
            <label className="field grow">종료일<input className="input" type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          ) : (
            <label className="field grow">영업일 수 (음수면 이전)<input className="input" type="number" value={n} onChange={(e) => setN(e.target.value)} /></label>
          )}
        </div>
        <div className="row" style={{ gap: 16 }}>
          <label className="check"><input type="checkbox" checked={opt.excludeSaturday} onChange={() => toggle('excludeSaturday')} /> 토요일 제외</label>
          <label className="check"><input type="checkbox" checked={opt.excludeSunday} onChange={() => toggle('excludeSunday')} /> 일요일 제외</label>
          <label className="check"><input type="checkbox" checked={opt.excludeHolidays} onChange={() => toggle('excludeHolidays')} /> 공휴일 제외</label>
          {mode === 'count' && (
            <>
              <label className="check"><input type="checkbox" checked={opt.includeStart} onChange={() => toggle('includeStart')} /> 시작일 포함</label>
              <label className="check"><input type="checkbox" checked={opt.includeEnd} onChange={() => toggle('includeEnd')} /> 종료일 포함</label>
            </>
          )}
        </div>

        {error && <div className="alert error">{error}</div>}
        {missing.length > 0 && opt.excludeHolidays && (
          <div className="alert info">{missing.join(', ')}년은 공휴일 데이터가 없어서 주말만 뺐어요 (지원 범위 {HOLIDAY_YEAR_MIN}~{HOLIDAY_YEAR_MAX}년)</div>
        )}

        {!error && mode === 'count' && countRes && (
          <>
            <div className="big-result">영업일 {countRes.workdays.toLocaleString('ko-KR')}일</div>
            <div className="stat-grid">
              <div className="stat"><div className="label">전체 기간</div><div className="value">{countRes.totalDays}일</div></div>
              <div className="stat"><div className="label">주말</div><div className="value">{countRes.weekendDays}일</div></div>
              <div className="stat"><div className="label">평일 공휴일</div><div className="value">{countRes.holidaysOnWeekdays.length}일</div></div>
            </div>
            <HolidayList items={countRes.holidaysOnWeekdays} />
          </>
        )}

        {!error && mode === 'add' && addRes && (
          <>
            <div className="big-result">{addRes.date}</div>
            {addRes.skipped.length > 0 && <p className="muted small" style={{ margin: 0 }}>건너뛴 공휴일</p>}
            <HolidayList items={addRes.skipped} />
          </>
        )}
      </section>
    </div>
  );
}
