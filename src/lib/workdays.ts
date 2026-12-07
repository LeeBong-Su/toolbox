// 영업일 계산 (순수 함수). 공휴일 목록은 holidays.ts에서 받아서 넘긴다.
import { addDays, compareYMD, formatYMD, weekday, type YMD } from './date';

/** 'YYYY-MM-DD' → 공휴일 이름들 */
export type HolidayMap = Record<string, string[]>;

export interface WorkdayOptions {
  /** 시작일을 포함할지 (기본 true) */
  includeStart?: boolean;
  /** 종료일을 포함할지 (기본 true) */
  includeEnd?: boolean;
  /** 토요일을 휴일로 칠지 (기본 true) */
  excludeSaturday?: boolean;
  /** 일요일을 휴일로 칠지 (기본 true) */
  excludeSunday?: boolean;
  /** 공휴일을 휴일로 칠지 (기본 true) */
  excludeHolidays?: boolean;
}

export interface DayInfo {
  date: string;
  weekday: number;
  holidayNames: string[];
  isWorkday: boolean;
}

export function classifyDay(v: YMD, holidays: HolidayMap, o: WorkdayOptions = {}): DayInfo {
  const { excludeSaturday = true, excludeSunday = true, excludeHolidays = true } = o;
  const key = formatYMD(v);
  const wd = weekday(v);
  const names = holidays[key] ?? [];
  let off = false;
  if (excludeSaturday && wd === 6) off = true;
  if (excludeSunday && wd === 0) off = true;
  if (excludeHolidays && names.length > 0) off = true;
  return { date: key, weekday: wd, holidayNames: names, isWorkday: !off };
}

export interface WorkdayCount {
  totalDays: number;
  workdays: number;
  weekendDays: number;
  /** 평일에 걸린 공휴일 (주말과 겹친 공휴일은 weekendDays에 포함) */
  holidaysOnWeekdays: DayInfo[];
}

/** start ~ end 사이 영업일 수 */
export function countWorkdays(start: YMD, end: YMD, holidays: HolidayMap, o: WorkdayOptions = {}): WorkdayCount {
  const { includeStart = true, includeEnd = true } = o;
  let [a, b] = compareYMD(start, end) <= 0 ? [start, end] : [end, start];
  if (!includeStart) a = addDays(a, 1);
  if (!includeEnd) b = addDays(b, -1);
  const res: WorkdayCount = { totalDays: 0, workdays: 0, weekendDays: 0, holidaysOnWeekdays: [] };
  for (let cur = a; compareYMD(cur, b) <= 0; cur = addDays(cur, 1)) {
    const info = classifyDay(cur, holidays, o);
    res.totalDays++;
    const isWeekend = (info.weekday === 6 && o.excludeSaturday !== false) || (info.weekday === 0 && o.excludeSunday !== false);
    if (info.isWorkday) res.workdays++;
    else if (isWeekend) res.weekendDays++;
    else res.holidaysOnWeekdays.push(info);
  }
  return res;
}

/**
 * start에서 n 영업일 뒤(음수면 앞)의 날짜.
 * 시작일은 세지 않는다 (예: 금요일 + 1영업일 = 다음 월요일)
 */
export function addWorkdays(start: YMD, n: number, holidays: HolidayMap, o: WorkdayOptions = {}): { date: YMD; skipped: DayInfo[] } {
  const step = n >= 0 ? 1 : -1;
  let left = Math.abs(n);
  let cur = start;
  const skipped: DayInfo[] = [];
  let guard = 0;
  while (left > 0) {
    cur = addDays(cur, step);
    const info = classifyDay(cur, holidays, o);
    if (info.isWorkday) left--;
    else if (info.holidayNames.length) skipped.push(info);
    if (++guard > 100_000) throw new Error('범위가 너무 커요');
  }
  return { date: cur, skipped };
}
