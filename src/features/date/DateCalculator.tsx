// 날짜 계산기: 기간 계산 / 날짜 더하기·빼기 / D-day
import { useEffect, useMemo, useState } from 'react';
import Segmented from '@/components/ui/Segmented';
import {
  ADD_UNIT_LABEL,
  addDateTime,
  dDayLabel,
  daysBetween,
  diffYMD,
  formatHMS,
  formatYMD,
  parseHMS,
  parseYMD,
  today,
  weekdayKo,
  type AddUnit,
  type YMD,
} from '@/lib/date';

type Mode = 'diff' | 'add' | 'dday';

/** 지금 시각 'HH:MM:SS' (브라우저 기준) */
const nowHMS = () => {
  const t = new Date();
  return formatHMS({ hh: t.getHours(), mi: t.getMinutes(), ss: t.getSeconds() });
};

/** 빠른 입력 버튼: [숫자, 단위] */
const QUICK: [number, AddUnit][] = [
  [30, 'minute'],
  [1, 'hour'],
  [24, 'hour'],
  [100, 'day'],
  [200, 'day'],
  [365, 'day'],
  [1000, 'day'],
];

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
  const [baseTime, setBaseTime] = useState('00:00:00');
  const [amount, setAmount] = useState('100');
  const [unit, setUnit] = useState<AddUnit>('day');
  const [sign, setSign] = useState<1 | -1>(1);
  const [countBaseAsDay1, setCountBaseAsDay1] = useState(false);

  // D-day
  const [target, setTarget] = useState('');

  useEffect(() => {
    const t = formatYMD(today());
    setTodayStr(t);
    setStart(t);
    setBase(t);
    setBaseTime(nowHMS());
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
    const d = parseYMD(base);
    const t = parseHMS(baseTime || '00:00:00');
    const n = Number(amount);
    if (!d || !t || !Number.isInteger(n)) return null;
    let k = n * sign;
    if (unit === 'day' && countBaseAsDay1) k -= sign; // 기준일을 1일째로 세면 하루 덜 더한다
    const r = addDateTime({ ...d, ...t }, k, unit);
    // JS Date 범위(약 ±27만 년)를 넘으면 NaN이 된다
    return Number.isFinite(r.y) && r.y >= 1 && r.y <= 275_000 ? r : null;
  }, [base, baseTime, amount, unit, sign, countBaseAsDay1]);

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
            <label className="field grow">기준 시각<input className="input" type="time" step={1} value={baseTime} onChange={(e) => setBaseTime(e.target.value)} /></label>
            <button type="button" className="btn" style={{ marginBottom: 1 }} onClick={() => { setBase(formatYMD(today())); setBaseTime(nowHMS()); }}>지금</button>
          </div>
          <div className="row">
            <label className="field" style={{ width: 140 }}>숫자<input className="input" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <label className="field">단위
              <select className="select" value={unit} onChange={(e) => setUnit(e.target.value as AddUnit)}>
                {(Object.keys(ADD_UNIT_LABEL) as AddUnit[]).map((u) => (
                  <option key={u} value={u}>{ADD_UNIT_LABEL[u]}</option>
                ))}
              </select>
            </label>
            <Segmented<'1' | '-1'> value={String(sign) as '1' | '-1'} onChange={(v) => setSign(Number(v) as 1 | -1)} options={[{ value: '1', label: '후 (+)' }, { value: '-1', label: '전 (−)' }]} />
          </div>
          {unit === 'day' && (
            <label className="check"><input type="checkbox" checked={countBaseAsDay1} onChange={(e) => setCountBaseAsDay1(e.target.checked)} /> 기준일을 1일째로 세기 (100일 기념일 계산 방식)</label>
          )}
          <div className="row">
            {QUICK.map(([n, u]) => (
              <button key={`${n}${u}`} type="button" className="btn btn-sm" onClick={() => { setAmount(String(n)); setUnit(u); setSign(1); }}>+{n}{ADD_UNIT_LABEL[u]}</button>
            ))}
          </div>
          {added ? (
            <div className="big-result">
              {fmt(added)} {formatHMS(added)}
            </div>
          ) : (
            amount.trim() && <div className="alert error">정수를 입력해 주세요 (계산 가능한 범위를 넘었을 수도 있어요)</div>
          )}
          <p className="muted small" style={{ margin: 0 }}>
            초·분·시간은 자정을 넘기면 날짜도 바뀌어요. 일·주·개월·년은 시각은 그대로 두고 날짜만 옮기고, 개월·년은 말일을 맞춰요 (1/31 + 1개월 = 2/28).
          </p>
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
