// 날짜 계산기: 기간 계산 / 날짜 더하기·빼기 / D-day
import { useEffect, useMemo, useState } from 'react';
import Segmented from '@/components/ui/Segmented';
import { addDays, addMonths, addYears, dDayLabel, daysBetween, diffYMD, formatYMD, parseYMD, today, weekdayKo, type YMD } from '@/lib/date';

type Mode = 'diff' | 'add' | 'dday';
type Unit = 'day' | 'week' | 'month' | 'year';

const fmt = (v: YMD) => `${formatYMD(v)} (${weekdayKo(v)})`;
const num = (n: number) => n.toLocaleString('ko-KR');

export default function DateCalculator() {
  const [mode, setMode] = useState<Mode>('diff');
  const [todayStr, setTodayStr] = useState('');

  // 기간 계산
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [includeStart, setIncludeStart] = useState(false);

  // 더하기·빼기
  const [base, setBase] = useState('');
  const [amount, setAmount] = useState('100');
  const [unit, setUnit] = useState<Unit>('day');
  const [sign, setSign] = useState<1 | -1>(1);
  const [countBaseAsDay1, setCountBaseAsDay1] = useState(false);

  // D-day
  const [target, setTarget] = useState('');

  useEffect(() => {
    const t = formatYMD(today());
    setTodayStr(t);
    setStart(t);
    setBase(t);
    const y = today().y;
    setEnd(`${y}-12-31`);
    setTarget(`${y}-12-25`);
  }, []);

  const diff = useMemo(() => {
    const a = parseYMD(start), b = parseYMD(end);
    if (!a || !b) return null;
    const days = daysBetween(a, b);
    const total = days + (includeStart ? Math.sign(days || 1) : 0);
    return { a, b, total, ymd: diffYMD(a, b) };
  }, [start, end, includeStart]);

  const added = useMemo(() => {
    const b = parseYMD(base);
    const n = Number(amount);
    if (!b || !Number.isInteger(n)) return null;
    const k = n * sign;
    switch (unit) {
      case 'day': return addDays(b, countBaseAsDay1 ? k - sign : k);
      case 'week': return addDays(b, k * 7);
      case 'month': return addMonths(b, k);
      case 'year': return addYears(b, k);
    }
  }, [base, amount, unit, sign, countBaseAsDay1]);

  const dday = useMemo(() => {
    const t = parseYMD(target), now = parseYMD(todayStr);
    if (!t || !now) return null;
    return { t, label: dDayLabel(now, t), days: daysBetween(now, t) };
  }, [target, todayStr]);

  return (
    <div className="stack">
      <Segmented<Mode>
        value={mode}
        onChange={setMode}
        options={[
          { value: 'diff', label: '기간 계산' },
          { value: 'add', label: '날짜 더하기·빼기' },
          { value: 'dday', label: 'D-day' },
        ]}
      />

      {mode === 'diff' && (
        <section className="card stack">
          <div className="row">
            <label className="field grow">시작일<input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label className="field grow">종료일<input className="input" type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          </div>
          <label className="check"><input type="checkbox" checked={includeStart} onChange={(e) => setIncludeStart(e.target.checked)} /> 시작일도 1일로 세기 (예: 사귄 날짜, 근속 일수)</label>
          {diff && (
            <>
              <div className="big-result">
                {num(Math.abs(diff.total))}일{diff.total < 0 && <small>(종료일이 더 빨라요)</small>}
              </div>
              <div className="stat-grid">
                <div className="stat"><div className="label">년·개월·일</div><div className="value" style={{ fontSize: 17 }}>{diff.ymd.years}년 {diff.ymd.months}개월 {diff.ymd.days}일</div></div>
                <div className="stat"><div className="label">주</div><div className="value" style={{ fontSize: 17 }}>{Math.floor(Math.abs(diff.total) / 7)}주 {Math.abs(diff.total) % 7}일</div></div>
                <div className="stat"><div className="label">시간</div><div className="value" style={{ fontSize: 17 }}>{num(Math.abs(diff.total) * 24)}시간</div></div>
              </div>
              <p className="muted small" style={{ margin: 0 }}>{fmt(diff.a)} → {fmt(diff.b)}</p>
            </>
          )}
        </section>
      )}

      {mode === 'add' && (
        <section className="card stack">
          <div className="row">
            <label className="field grow">기준일<input className="input" type="date" value={base} onChange={(e) => setBase(e.target.value)} /></label>
            <label className="field" style={{ width: 120 }}>숫자<input className="input" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <label className="field">단위
              <select className="select" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
                <option value="day">일</option><option value="week">주</option><option value="month">개월</option><option value="year">년</option>
              </select>
            </label>
            <Segmented<'1' | '-1'> value={String(sign) as '1' | '-1'} onChange={(v) => setSign(Number(v) as 1 | -1)} options={[{ value: '1', label: '후' }, { value: '-1', label: '전' }]} />
          </div>
          {unit === 'day' && (
            <label className="check"><input type="checkbox" checked={countBaseAsDay1} onChange={(e) => setCountBaseAsDay1(e.target.checked)} /> 기준일을 1일째로 세기 (100일 기념일 계산 방식)</label>
          )}
          <div className="row">
            {[100, 200, 365, 1000].map((n) => (
              <button key={n} type="button" className="btn btn-sm" onClick={() => { setAmount(String(n)); setUnit('day'); setSign(1); }}>+{n}일</button>
            ))}
          </div>
          {added && <div className="big-result">{fmt(added)}</div>}
        </section>
      )}

      {mode === 'dday' && (
        <section className="card stack">
          <label className="field">목표일<input className="input" type="date" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
          {dday && (
            <>
              <div className="big-result">{dday.label}<small>{fmt(dday.t)}</small></div>
              <p className="muted small" style={{ margin: 0 }}>오늘({todayStr})부터 {dday.days >= 0 ? `${num(dday.days)}일 남았어요` : `${num(-dday.days)}일 지났어요`}</p>
            </>
          )}
        </section>
      )}
    </div>
  );
}
