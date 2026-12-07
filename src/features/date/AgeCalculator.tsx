// 만 나이 계산기
import { useEffect, useMemo, useState } from 'react';
import { compareYMD, daysBetween, formatYMD, internationalAge, nextBirthday, parseYMD, today, weekdayKo, yearAge, zodiacOf } from '@/lib/date';

export default function AgeCalculator() {
  const [birth, setBirth] = useState('');
  const [on, setOn] = useState('');

  useEffect(() => setOn(formatYMD(today())), []);

  const r = useMemo(() => {
    const b = parseYMD(birth), o = parseYMD(on);
    if (!b || !o) return null;
    if (compareYMD(b, o) > 0) return { error: '생년월일이 기준일보다 늦어요' } as const;
    const nb = nextBirthday(b, o);
    return {
      age: internationalAge(b, o),
      yearAge: yearAge(b, o),
      nb,
      toNext: daysBetween(o, nb),
      lived: daysBetween(b, o) + 1,
      zodiac: zodiacOf(b.y),
      bornWeekday: weekdayKo(b),
    } as const;
  }, [birth, on]);

  return (
    <div className="stack">
      <section className="card stack">
        <div className="row">
          <label className="field grow">생년월일<input className="input" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} max="9999-12-31" /></label>
          <label className="field grow">기준일<input className="input" type="date" value={on} onChange={(e) => setOn(e.target.value)} /></label>
        </div>
        {!birth && <p className="muted small" style={{ margin: 0 }}>생년월일을 입력하면 바로 계산돼요</p>}
        {r && 'error' in r && <div className="alert error">{r.error}</div>}
        {r && !('error' in r) && (
          <>
            <div className="big-result">만 {r.age}세</div>
            <div className="stat-grid">
              <div className="stat"><div className="label">연 나이</div><div className="value">{r.yearAge}세</div></div>
              <div className="stat"><div className="label">세는 나이 (참고)</div><div className="value">{r.yearAge + 1}세</div></div>
              <div className="stat"><div className="label">다음 생일까지</div><div className="value">{r.toNext === 0 ? '오늘! 🎂' : `${r.toNext}일`}</div></div>
              <div className="stat"><div className="label">태어난 지</div><div className="value">{r.lived.toLocaleString('ko-KR')}일째</div></div>
              <div className="stat"><div className="label">띠</div><div className="value">{r.zodiac}띠</div></div>
              <div className="stat"><div className="label">태어난 요일</div><div className="value">{r.bornWeekday}요일</div></div>
            </div>
            <p className="muted small" style={{ margin: 0 }}>다음 생일: {formatYMD(r.nb)} ({weekdayKo(r.nb)})</p>
          </>
        )}
      </section>
    </div>
  );
}
