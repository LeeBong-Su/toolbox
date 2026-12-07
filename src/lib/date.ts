// 달력 날짜(연-월-일) 계산 로직.
// 시각·서머타임 영향을 없애려고 내부적으로 전부 UTC 자정 기준으로 계산한다.

export interface YMD {
  y: number;
  m: number; // 1~12
  d: number;
}

const DAY_MS = 86_400_000;
export const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
export const ZODIAC_KO = ['쥐', '소', '호랑이', '토끼', '용', '뱀', '말', '양', '원숭이', '닭', '개', '돼지'];

export const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** 'YYYY-MM-DD' → YMD. 존재하지 않는 날짜(2월 30일 등)면 null */
export function parseYMD(s: string): YMD | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s.trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return { y, m: mo, d };
}

export const pad2 = (n: number) => String(n).padStart(2, '0');
export const formatYMD = (v: YMD) => `${String(v.y).padStart(4, '0')}-${pad2(v.m)}-${pad2(v.d)}`;

export const toUTC = (v: YMD) => Date.UTC(v.y, v.m - 1, v.d);
export function fromUTC(ms: number): YMD {
  const dt = new Date(ms);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

/** 브라우저(로컬) 기준 오늘 */
export function today(now = new Date()): YMD {
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

export const weekday = (v: YMD) => new Date(toUTC(v)).getUTCDay();
export const weekdayKo = (v: YMD) => WEEKDAY_KO[weekday(v)];
export const compareYMD = (a: YMD, b: YMD) => toUTC(a) - toUTC(b);

/** b - a 일수 (같은 날이면 0) */
export const daysBetween = (a: YMD, b: YMD) => Math.round((toUTC(b) - toUTC(a)) / DAY_MS);

export const addDays = (v: YMD, n: number) => fromUTC(toUTC(v) + n * DAY_MS);

/** 월 더하기. 말일 보정: 1/31 + 1개월 = 2/28(윤년이면 29) */
export function addMonths(v: YMD, n: number): YMD {
  const total = v.y * 12 + (v.m - 1) + n;
  const y = Math.floor(total / 12);
  const m = (total % 12 + 12) % 12 + 1;
  return { y, m, d: Math.min(v.d, daysInMonth(y, m)) };
}

export const addYears = (v: YMD, n: number) => addMonths(v, n * 12);

/**
 * a → b 기간을 'n년 n개월 n일'로. a + years + months + days = b 가 되도록 계산한다.
 * a > b면 부호를 뒤집어 sign = -1
 */
export function diffYMD(a: YMD, b: YMD): { years: number; months: number; days: number; sign: 1 | -1 } {
  let sign: 1 | -1 = 1;
  if (compareYMD(a, b) > 0) {
    [a, b] = [b, a];
    sign = -1;
  }
  let months = (b.y - a.y) * 12 + (b.m - a.m);
  if (compareYMD(addMonths(a, months), b) > 0) months -= 1;
  const days = daysBetween(addMonths(a, months), b);
  return { years: Math.floor(months / 12), months: months % 12, days, sign };
}

/** D-day 표기: 목표일이 미래면 D-n, 오늘이면 D-day, 지났으면 D+n */
export function dDayLabel(from: YMD, target: YMD): string {
  const n = daysBetween(from, target);
  if (n === 0) return 'D-day';
  return n > 0 ? `D-${n}` : `D+${-n}`;
}

/**
 * 만 나이 (2023-06-28 시행 '만 나이 통일법' 기준 법적 나이).
 * 생일이 지나야 한 살 늘어난다. 2/29생은 평년에 3/1부터 늘어난다.
 */
export function internationalAge(birth: YMD, on: YMD): number {
  let age = on.y - birth.y;
  if (on.m < birth.m || (on.m === birth.m && on.d < birth.d)) age -= 1;
  return age;
}

/** 연 나이 (병역법·청소년보호법 등에서 쓰는 '현재 연도 - 출생 연도') */
export const yearAge = (birth: YMD, on: YMD) => on.y - birth.y;

/** 다음 생일 (오늘이 생일이면 오늘). 2/29생은 평년엔 2/28로 표시 */
export function nextBirthday(birth: YMD, on: YMD): YMD {
  const make = (y: number): YMD => ({ y, m: birth.m, d: Math.min(birth.d, daysInMonth(y, birth.m)) });
  const thisYear = make(on.y);
  return compareYMD(thisYear, on) >= 0 ? thisYear : make(on.y + 1);
}

/** 띠 (양력 연도 기준. 엄밀히는 음력 설/입춘 기준이라 1~2월생은 다를 수 있음) */
export const zodiacOf = (year: number) => ZODIAC_KO[(((year - 4) % 12) + 12) % 12];

// ── 날짜 + 시각 ───────────────────────────────────
// 벽시계 시각(서머타임 없음) 기준으로 계산한다. 한국 시간처럼 오프셋이 고정된 지역 기준.

export interface HMS {
  hh: number;
  mi: number;
  ss: number;
}

export type DateTime = YMD & HMS;

export type AddUnit = 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

export const ADD_UNIT_LABEL: Record<AddUnit, string> = {
  second: '초',
  minute: '분',
  hour: '시간',
  day: '일',
  week: '주',
  month: '개월',
  year: '년',
};

/** 'HH:MM' 또는 'HH:MM:SS' → HMS. 잘못된 값이면 null */
export function parseHMS(s: string): HMS | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (!m) return null;
  const hh = Number(m[1]), mi = Number(m[2]), ss = m[3] ? Number(m[3]) : 0;
  if (hh > 23 || mi > 59 || ss > 59) return null;
  return { hh, mi, ss };
}

export const formatHMS = (t: HMS) => `${pad2(t.hh)}:${pad2(t.mi)}:${pad2(t.ss)}`;

const dtToUTC = (v: DateTime) => Date.UTC(v.y, v.m - 1, v.d, v.hh, v.mi, v.ss);
function dtFromUTC(ms: number): DateTime {
  const t = new Date(ms);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), hh: t.getUTCHours(), mi: t.getUTCMinutes(), ss: t.getUTCSeconds() };
}

/**
 * 날짜·시각에 n 단위를 더한다 (음수면 뺀다).
 * 초·분·시간은 그만큼 시간을 흘려 보내고(자정을 넘으면 날짜도 바뀜),
 * 일·주는 시각을 그대로 두고 날짜만, 개월·년은 말일 보정(1/31 + 1개월 = 2/28)을 한다.
 */
export function addDateTime(v: DateTime, n: number, unit: AddUnit): DateTime {
  const time = { hh: v.hh, mi: v.mi, ss: v.ss };
  switch (unit) {
    case 'second': return dtFromUTC(dtToUTC(v) + n * 1000);
    case 'minute': return dtFromUTC(dtToUTC(v) + n * 60_000);
    case 'hour': return dtFromUTC(dtToUTC(v) + n * 3_600_000);
    case 'day': return { ...addDays(v, n), ...time };
    case 'week': return { ...addDays(v, n * 7), ...time };
    case 'month': return { ...addMonths(v, n), ...time };
    case 'year': return { ...addYears(v, n), ...time };
  }
}
