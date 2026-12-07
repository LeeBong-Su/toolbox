// Epoch 변환기: 현재 시각, epoch → 날짜, 날짜 → epoch, 기간 경계, 초 → 기간
import { useEffect, useMemo, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import {
  COMMON_TIMEZONES,
  UNIT_LABEL,
  formatOffset,
  formatWallTime,
  parseEpoch,
  periodBounds,
  relativeFromNow,
  secondsToDuration,
  toWallTime,
  tzOffsetMinutes,
  wallTimeToEpoch,
  type EpochUnit,
} from '@/lib/epoch';

const pad = (n: number) => String(n).padStart(2, '0');

function Row({ label, value, copy = true }: { label: string; value: string; copy?: boolean }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
      {copy ? <CopyButton text={value} /> : <span />}
    </>
  );
}

export default function EpochConverter() {
  // 현재 시각은 서버 렌더와 달라지므로 마운트 후에 채운다 (hydration 불일치 방지)
  const [now, setNow] = useState<number | null>(null);
  const [localTz, setLocalTz] = useState('Asia/Seoul');
  const [epochInput, setEpochInput] = useState('');
  const [unit, setUnit] = useState<'auto' | EpochUnit>('auto');
  const [dateStr, setDateStr] = useState('');
  const [timeStr, setTimeStr] = useState('00:00:00');
  const [tz, setTz] = useState('Asia/Seoul');
  const [secInput, setSecInput] = useState('86400');

  useEffect(() => {
    const t = Date.now();
    setNow(t);
    setLocalTz(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    // ?ts=1800000000 으로 들어오면 그 값으로 시작 (링크 공유용)
    const shared = new URLSearchParams(location.search).get('ts');
    setEpochInput(shared ?? String(Math.floor(t / 1000)));
    const w = toWallTime(t, 'Asia/Seoul');
    setDateStr(`${w.year}-${pad(w.month)}-${pad(w.day)}`);
    setTimeStr(`${pad(w.hour)}:${pad(w.minute)}:${pad(w.second)}`);
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const parsed = useMemo(
    () => (epochInput.trim() ? parseEpoch(epochInput, unit === 'auto' ? undefined : unit) : null),
    [epochInput, unit],
  );

  const toEpoch = useMemo(() => {
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    const tm = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(timeStr);
    if (!dm || !tm) return null;
    const w = { year: +dm[1], month: +dm[2], day: +dm[3], hour: +tm[1], minute: +tm[2], second: tm[3] ? +tm[3] : 0 };
    const zone = tz === 'local' ? localTz : tz;
    const ms = wallTimeToEpoch(w, zone);
    return { ms, zone, offset: tzOffsetMinutes(ms, zone), bounds: periodBounds(w, zone) };
  }, [dateStr, timeStr, tz, localTz]);

  const shareUrl = parsed && typeof location !== 'undefined' ? `${location.origin}${location.pathname}?ts=${epochInput.trim()}` : '';

  return (
    <div className="stack">
      {/* 현재 시각 */}
      <section className="card">
        <h2>지금 Unix 시간</h2>
        <div className="row" style={{ alignItems: 'center' }}>
          <div className="big-result mono">{now === null ? '—' : Math.floor(now / 1000)}</div>
          <CopyButton text={now === null ? '' : String(Math.floor(now / 1000))} />
          <button type="button" className="btn btn-sm" onClick={() => now && setEpochInput(String(Math.floor(now / 1000)))}>
            아래에 넣기
          </button>
        </div>
        <p className="muted small" style={{ margin: '6px 0 0' }}>
          {now === null ? '' : `${formatWallTime(now, 'Asia/Seoul')} KST · 밀리초 ${now}`}
        </p>
      </section>

      {/* epoch → 날짜 */}
      <section className="card stack">
        <h2>Epoch → 날짜</h2>
        <div className="row">
          <label className="field grow">
            타임스탬프
            <input className="input mono" value={epochInput} onChange={(e) => setEpochInput(e.target.value)} placeholder="1800000000" inputMode="numeric" />
          </label>
          <label className="field">
            단위
            <select className="select" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}>
              <option value="auto">자동 인식</option>
              {(Object.keys(UNIT_LABEL) as EpochUnit[]).map((u) => (
                <option key={u} value={u}>{UNIT_LABEL[u]}</option>
              ))}
            </select>
          </label>
        </div>
        {epochInput.trim() && !parsed && <div className="alert error">숫자로 된 타임스탬프를 입력해 주세요 (범위: 약 ±27만 년)</div>}
        {parsed && (
          <dl className="kv">
            <Row label="인식한 단위" value={UNIT_LABEL[parsed.unit]} copy={false} />
            <Row label="UTC" value={formatWallTime(parsed.ms, 'UTC')} />
            <Row label="한국 시간 (KST)" value={formatWallTime(parsed.ms, 'Asia/Seoul')} />
            {localTz !== 'Asia/Seoul' && <Row label={`내 브라우저 (${localTz})`} value={formatWallTime(parsed.ms, localTz)} />}
            <Row label="ISO 8601" value={new Date(parsed.ms).toISOString()} />
            <Row label="RFC 2822" value={new Date(parsed.ms).toUTCString()} />
            <Row label="지금 기준" value={relativeFromNow(parsed.ms, now ?? Date.now())} copy={false} />
            <Row label="공유 링크" value={shareUrl} />
          </dl>
        )}
      </section>

      {/* 날짜 → epoch */}
      <section className="card stack">
        <h2>날짜 → Epoch</h2>
        <div className="row">
          <label className="field grow">
            날짜
            <input className="input" type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} />
          </label>
          <label className="field grow">
            시각
            <input className="input" type="time" step={1} value={timeStr} onChange={(e) => setTimeStr(e.target.value)} />
          </label>
          <label className="field grow">
            타임존
            <select className="select" value={tz} onChange={(e) => setTz(e.target.value)}>
              <option value="local">내 브라우저 ({localTz})</option>
              {COMMON_TIMEZONES.map((z) => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>
          </label>
        </div>
        {toEpoch && (
          <>
            <dl className="kv">
              <Row label="초" value={String(Math.floor(toEpoch.ms / 1000))} />
              <Row label="밀리초" value={String(toEpoch.ms)} />
              <Row label="UTC 오프셋" value={`${toEpoch.zone} (UTC${formatOffset(toEpoch.offset)})`} copy={false} />
              <Row label="ISO 8601" value={new Date(toEpoch.ms).toISOString()} />
            </dl>
            <h3 className="small muted" style={{ margin: '8px 0 0' }}>
              이 날짜의 시작·끝 ({toEpoch.zone} 기준, 초)
            </h3>
            <dl className="kv">
              <Row label="하루" value={`${toEpoch.bounds.day[0]} ~ ${toEpoch.bounds.day[1]}`} />
              <Row label="한 달" value={`${toEpoch.bounds.month[0]} ~ ${toEpoch.bounds.month[1]}`} />
              <Row label="한 해" value={`${toEpoch.bounds.year[0]} ~ ${toEpoch.bounds.year[1]}`} />
            </dl>
          </>
        )}
      </section>

      {/* 초 → 기간 */}
      <section className="card stack">
        <h2>초 → 기간</h2>
        <div className="row" style={{ alignItems: 'center' }}>
          <input className="input mono" style={{ maxWidth: 240 }} value={secInput} onChange={(e) => setSecInput(e.target.value)} inputMode="numeric" aria-label="초" />
          <span className="big-result" style={{ fontSize: 20 }}>{secInput.trim() ? secondsToDuration(Number(secInput.replace(/,/g, ''))) || '숫자를 입력해 주세요' : ''}</span>
        </div>
        <p className="muted small" style={{ margin: 0 }}>1시간 = 3,600초 · 1일 = 86,400초 · 1주 = 604,800초 · 1년(365일) = 31,536,000초</p>
      </section>
    </div>
  );
}
