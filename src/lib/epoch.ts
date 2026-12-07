// Epoch(Unix time) 변환 로직. UI와 분리해서 tests/epoch.test.ts로 검증한다.

export type EpochUnit = 's' | 'ms' | 'us' | 'ns';

export const UNIT_LABEL: Record<EpochUnit, string> = {
  s: '초 (10자리)',
  ms: '밀리초 (13자리)',
  us: '마이크로초 (16자리)',
  ns: '나노초 (19자리)',
};

/** JS Date가 표현할 수 있는 최대 범위 (±8.64e15 ms) */
const MAX_MS = 8.64e15;

/**
 * 숫자 크기로 단위를 추정한다. epochconverter와 같은 기준:
 * 10자리 이하 → 초, 13자리 → 밀리초, 16자리 → 마이크로초, 19자리 → 나노초
 */
export function detectUnit(intPart: bigint): EpochUnit {
  const abs = intPart < 0n ? -intPart : intPart;
  if (abs < 100_000_000_000n) return 's'; // < 1e11
  if (abs < 100_000_000_000_000n) return 'ms'; // < 1e14
  if (abs < 100_000_000_000_000_000n) return 'us'; // < 1e17
  return 'ns';
}

export interface ParsedEpoch {
  /** 밀리초 단위 epoch (Date 생성용) */
  ms: number;
  unit: EpochUnit;
}

/** 문자열 epoch를 파싱한다. 단위를 생략하면 자동 인식. 잘못된 입력이면 null */
export function parseEpoch(input: string, unit?: EpochUnit): ParsedEpoch | null {
  const s = input.trim().replace(/[,_\s]/g, '');
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const sign = m[1] === '-' ? -1 : 1;
  const intPart = BigInt(m[2]) * BigInt(sign);
  const frac = m[3] ? Number(`0.${m[3]}`) * sign : 0;
  const u = unit ?? detectUnit(intPart);
  // 큰 수(ns)도 정밀도를 잃지 않게 bigint로 먼저 밀리초 정수부를 만든다
  let ms: number;
  if (u === 's') ms = Number(intPart * 1000n) + frac * 1000;
  else if (u === 'ms') ms = Number(intPart) + frac;
  else if (u === 'us') ms = Number(intPart / 1000n) + Number(intPart % 1000n) / 1000;
  else ms = Number(intPart / 1_000_000n) + Number(intPart % 1_000_000n) / 1_000_000;
  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_MS) return null;
  return { ms, unit: u };
}

/** 특정 타임존에서의 벽시계 시각 구성요소 */
export interface WallTime {
  year: number;
  month: number; // 1~12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      era: 'short',
    });
    fmtCache.set(timeZone, f);
  }
  return f;
}

/** epoch(ms)를 해당 타임존의 벽시계 시각으로 */
export function toWallTime(ms: number, timeZone: string): WallTime {
  const parts = partsFormatter(timeZone).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  let year = get('year');
  // 기원전(BC) 처리: 1 BC = 0년, 2 BC = -1년
  if (parts.find((p) => p.type === 'era')?.value === 'BC') year = 1 - year;
  return { year, month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

/** 해당 시점에서 타임존의 UTC 오프셋 (분). KST면 +540 */
export function tzOffsetMinutes(ms: number, timeZone: string): number {
  const w = toWallTime(ms, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  const truncated = Math.floor(ms / 1000) * 1000;
  return Math.round((asUtc - truncated) / 60000);
}

/** 타임존의 벽시계 시각 → epoch(ms). DST 경계도 2회 보정으로 처리 */
export function wallTimeToEpoch(w: WallTime, timeZone: string): number {
  const guess = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  let ms = guess - tzOffsetMinutes(guess, timeZone) * 60000;
  const off2 = tzOffsetMinutes(ms, timeZone);
  ms = guess - off2 * 60000;
  return ms;
}

const pad = (n: number, len = 2) => String(Math.abs(n)).padStart(len, '0');
const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

/** 'YYYY-MM-DD HH:mm:ss (요일)' 형식 */
export function formatWallTime(ms: number, timeZone: string): string {
  const w = toWallTime(ms, timeZone);
  const wd = new Date(Date.UTC(w.year, w.month - 1, w.day)).getUTCDay();
  const y = w.year < 0 ? `-${pad(w.year, 4)}` : pad(w.year, 4);
  return `${y}-${pad(w.month)}-${pad(w.day)} ${pad(w.hour)}:${pad(w.minute)}:${pad(w.second)} (${WEEKDAY_KO[wd]})`;
}

/** '+09:00' 형식 오프셋 문자열 */
export function formatOffset(minutes: number): string {
  const sign = minutes >= 0 ? '+' : '-';
  return `${sign}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
}

/** '3일 전', '2시간 후' 같은 상대 시간 */
export function relativeFromNow(ms: number, now = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat('ko', { numeric: 'auto' });
  const diffSec = (ms - now) / 1000;
  // [단위, 1단위의 초, 이 단위를 쓰기 시작하는 최소 초]. 60일 미만은 '39일 후'처럼 일 단위로 보여준다
  const units: [Intl.RelativeTimeFormatUnit, number, number][] = [
    ['year', 31_536_000, 31_536_000],
    ['month', 2_592_000, 5_184_000],
    ['day', 86_400, 86_400],
    ['hour', 3_600, 3_600],
    ['minute', 60, 60],
    ['second', 1, 0],
  ];
  for (const [unit, sec, min] of units) {
    if (Math.abs(diffSec) >= min) return rtf.format(Math.round(diffSec / sec), unit);
  }
  return '';
}

/** 초를 'n년 n일 n시간 n분 n초'로 (1년 = 365일 기준) */
export function secondsToDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) return '';
  const neg = totalSeconds < 0;
  let s = Math.floor(Math.abs(totalSeconds));
  const y = Math.floor(s / 31_536_000); s -= y * 31_536_000;
  const d = Math.floor(s / 86_400); s -= d * 86_400;
  const h = Math.floor(s / 3_600); s -= h * 3_600;
  const m = Math.floor(s / 60); s -= m * 60;
  const out = [y && `${y}년`, d && `${d}일`, h && `${h}시간`, m && `${m}분`, `${s}초`].filter(Boolean).join(' ');
  return neg ? `-${out}` : out;
}

/** 해당 타임존 기준 일/월/년의 시작·끝 epoch(초) */
export function periodBounds(w: Pick<WallTime, 'year' | 'month' | 'day'>, timeZone: string) {
  const at = (y: number, mo: number, d: number) => wallTimeToEpoch({ year: y, month: mo, day: d, hour: 0, minute: 0, second: 0 }, timeZone) / 1000;
  const { year, month, day } = w;
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1));
  const nextMonth = new Date(Date.UTC(year, month, 1));
  return {
    day: [at(year, month, day), at(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate()) - 1],
    month: [at(year, month, 1), at(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth() + 1, 1) - 1],
    year: [at(year, 1, 1), at(year + 1, 1, 1) - 1],
  } as const;
}

/** 자주 쓰는 타임존 목록 (선택 상자용) */
export const COMMON_TIMEZONES = [
  'Asia/Seoul',
  'UTC',
  'Asia/Tokyo',
  'Asia/Shanghai',
  'Asia/Singapore',
  'Asia/Kolkata',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Australia/Sydney',
];
