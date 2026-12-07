// 타임존 변환: 기준 시각을 여러 도시로, 회의 시간 표
import { useEffect, useMemo, useState } from 'react';
import { formatOffset, toWallTime } from '@/lib/epoch';
import { TZ_CITY_KO, commonWorkHours, convertWallTime, diffLabel, hourGrid, searchTimezones, tzLabel } from '@/lib/timezone';

const STORE = 'toolbox:timezones';
const DEFAULT_ZONES = ['Asia/Seoul', 'UTC', 'America/New_York', 'Europe/London'];
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
const pad = (n: number) => String(n).padStart(2, '0');

export default function TimezoneConverter() {
  const [zones, setZones] = useState<string[]>(DEFAULT_ZONES);
  const [baseTz, setBaseTz] = useState('Asia/Seoul');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [query, setQuery] = useState('');

  // 저장된 도시 목록과 현재 시각은 클라이언트에서만
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      if (Array.isArray(saved) && saved.length) setZones(saved);
    } catch {
      /* 무시 */
    }
    setNow('Asia/Seoul');
  }, []);
  useEffect(() => localStorage.setItem(STORE, JSON.stringify(zones)), [zones]);

  function setNow(tz = baseTz) {
    const w = toWallTime(Date.now(), tz);
    setDate(`${w.year}-${pad(w.month)}-${pad(w.day)}`);
    setTime(`${pad(w.hour)}:${pad(w.minute)}`);
  }

  const parsed = useMemo(() => {
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const t = /^(\d{2}):(\d{2})/.exec(time);
    if (!d || !t) return null;
    return { year: +d[1], month: +d[2], day: +d[3], hour: +t[1], minute: +t[2], second: 0 };
  }, [date, time]);

  const conv = useMemo(() => (parsed ? convertWallTime(parsed, baseTz, zones) : null), [parsed, baseTz, zones]);
  const baseOffset = conv ? conv.zones.find((z) => z.tz === baseTz)?.offset ?? convertWallTime(parsed!, baseTz, [baseTz]).zones[0].offset : 0;
  const grid = useMemo(() => (parsed ? hourGrid(parsed, baseTz, zones) : []), [parsed, baseTz, zones]);
  const common = commonWorkHours(grid);
  const suggestions = useMemo(() => searchTimezones(query).filter((z) => !zones.includes(z)), [query, zones]);

  const add = (tz: string) => {
    setZones((z) => (z.includes(tz) ? z : [...z, tz]));
    setQuery('');
  };
  const remove = (tz: string) => setZones((z) => z.filter((x) => x !== tz));
  const move = (i: number, d: -1 | 1) =>
    setZones((z) => {
      const n = [...z];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });

  return (
    <div className="stack">
      <section className="card stack">
        <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <label className="field">
            날짜
            <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            시각
            <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <label className="field grow">
            기준 타임존
            <select className="input" value={baseTz} onChange={(e) => setBaseTz(e.target.value)}>
              {Array.from(new Set([baseTz, ...zones, ...Object.keys(TZ_CITY_KO)])).map((z) => <option key={z} value={z}>{tzLabel(z)}</option>)}
            </select>
          </label>
          <button type="button" className="btn" onClick={() => setNow()}>지금</button>
        </div>
      </section>

      {conv && (
        <section className="tz-cards">
          {conv.zones.map((z, i) => (
            <div key={z.tz} className={`card tz-card${z.tz === baseTz ? ' base' : ''}`}>
              <div className="tz-card-head">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{TZ_CITY_KO[z.tz] ?? z.tz.split('/').pop()!.replace(/_/g, ' ')}</div>
                  <div className="small muted">{z.tz}</div>
                </div>
                <div className="tz-card-actions">
                  <button type="button" className="btn btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="위로">↑</button>
                  <button type="button" className="btn btn-sm" disabled={i === zones.length - 1} onClick={() => move(i, 1)} aria-label="아래로">↓</button>
                  <button type="button" className="btn btn-sm" onClick={() => remove(z.tz)} aria-label="빼기">✕</button>
                </div>
              </div>
              <div className="tz-time mono">{pad(z.wall.hour)}:{pad(z.wall.minute)}</div>
              <div className="small">
                {z.wall.month}월 {z.wall.day}일 ({WEEKDAY[new Date(Date.UTC(z.wall.year, z.wall.month - 1, z.wall.day)).getUTCDay()]})
                {z.dayShift !== 0 && <span className={`badge ${z.dayShift > 0 ? 'ok' : 'warn'}`} style={{ marginLeft: 6 }}>{z.dayShift > 0 ? '다음 날' : '전날'}</span>}
              </div>
              <div className="small muted">
                UTC{formatOffset(z.offset)} · {z.tz === baseTz ? '기준' : diffLabel(z.offset, baseOffset)}
                {z.dst && ' · 서머타임'}
              </div>
            </div>
          ))}
          <div className="card stack tz-card" style={{ position: 'relative' }}>
            <label className="field">
              도시 추가
              <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="뉴욕, 파리, Berlin…" onKeyDown={(e) => e.key === 'Enter' && suggestions[0] && add(suggestions[0])} />
            </label>
            {suggestions.length > 0 && (
              <ul className="tz-suggest">
                {suggestions.map((s) => (
                  <li key={s}><button type="button" onClick={() => add(s)}>{tzLabel(s)}</button></li>
                ))}
              </ul>
            )}
            {query && suggestions.length === 0 && <p className="small muted" style={{ margin: 0 }}>찾는 타임존이 없어요</p>}
          </div>
        </section>
      )}

      {grid.length > 0 && zones.length > 0 && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>회의 시간 맞추기</h2>
          <p className="small muted" style={{ margin: 0 }}>
            칸을 누르면 그 시각으로 바뀌어요. <span className="tz-legend work">근무 09~18시</span> <span className="tz-legend night">밤 22~07시</span>
            {common.length > 0 ? ` · 모두 근무 시간인 때: 기준 ${common.map((h) => `${h}시`).join(', ')}` : ' · 모두 근무 시간인 때가 없어요'}
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table className="tz-grid mono">
              <tbody>
                {zones.map((tz, zi) => (
                  <tr key={tz}>
                    <th>{TZ_CITY_KO[tz] ?? tz.split('/').pop()!.replace(/_/g, ' ')}</th>
                    {grid.map((row, h) => {
                      const c = row[zi];
                      const selected = parsed?.hour === h;
                      return (
                        <td
                          key={h}
                          className={[c.work ? 'work' : '', c.night ? 'night' : '', selected ? 'sel' : '', common.includes(h) ? 'common' : ''].join(' ')}
                          onClick={() => setTime(`${pad(h)}:00`)}
                          title={`${c.dayShift > 0 ? '다음 날 ' : c.dayShift < 0 ? '전날 ' : ''}${pad(c.hour)}:${pad(c.minute)}`}
                        >
                          {c.minute ? `${c.hour}:${pad(c.minute)}` : c.hour}
                          {c.dayShift !== 0 && <sup>{c.dayShift > 0 ? '+1' : '-1'}</sup>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
