// 음력 ↔ 양력 변환 (korean-lunar-calendar: 한국천문연구원 데이터 기준)
// 라이브러리는 없는 날짜(그달에 없는 30일 등)도 받아서 다음 달로 넘겨 버리므로, 변환 후 되돌려 보는 방식으로 검증한다.
import KoreanLunarCalendar from 'korean-lunar-calendar';

export const SOLAR_MIN = { year: 1000, month: 2, day: 13 };
export const SOLAR_MAX = { year: 2050, month: 12, day: 31 };
export const LUNAR_MIN = { year: 1000, month: 1, day: 1 };
export const LUNAR_MAX = { year: 2050, month: 11, day: 18 };

export interface Ymd {
  year: number;
  month: number;
  day: number;
}
export interface LunarDate extends Ymd {
  leap: boolean;
}

export interface LunarInfo extends LunarDate {
  /** 간지: 년·월·일 (한글, 한자) */
  gapja: { year: string; month: string; day: string };
  gapjaHanja: { year: string; month: string; day: string };
  /** 띠 (음력 설 기준) */
  ddi: string;
}

const ZODIAC: Record<string, string> = { 자: '쥐', 축: '소', 인: '호랑이', 묘: '토끼', 진: '용', 사: '뱀', 오: '말', 미: '양', 신: '원숭이', 유: '닭', 술: '개', 해: '돼지' };

const calc = () => new KoreanLunarCalendar();

const sameYmd = (a: Ymd, b: Ymd) => a.year === b.year && a.month === b.month && a.day === b.day;

export function solarToLunar(s: Ymd): LunarInfo {
  const dt = new Date(Date.UTC(s.year, s.month - 1, s.day));
  if (s.month < 1 || s.month > 12 || dt.getUTCMonth() !== s.month - 1) throw new Error(`${s.year}년 ${s.month}월에는 ${s.day}일이 없어요`);
  const c = calc();
  if (!c.setSolarDate(s.year, s.month, s.day)) throw new Error(`양력은 ${fmt(SOLAR_MIN)} ~ ${fmt(SOLAR_MAX)} 사이만 변환할 수 있어요`);
  // 양력 쪽도 없는 날짜(2월 30일)를 받아 주므로 되돌려 확인
  const l = c.getLunarCalendar();
  const back = calc();
  back.setLunarDate(l.year, l.month, l.day, !!l.intercalation);
  if (!sameYmd(back.getSolarCalendar(), s)) throw new Error(`${s.year}년 ${s.month}월에는 ${s.day}일이 없어요`);
  const g = c.getKoreanGapja();
  const h = c.getChineseGapja();
  return {
    year: l.year,
    month: l.month,
    day: l.day,
    leap: !!l.intercalation,
    gapja: { year: g.year, month: g.month, day: g.day },
    gapjaHanja: { year: h.year, month: h.month, day: h.day },
    ddi: ZODIAC[g.year.charAt(1)] ?? '',
  };
}

/** 그해 윤달 (없으면 0) */
export function leapMonthOf(year: number): number {
  for (let m = 1; m <= 12; m++) if (lunarExists({ year, month: m, day: 1, leap: true })) return m;
  return 0;
}

function lunarExists(l: LunarDate): boolean {
  const c = calc();
  if (!c.setLunarDate(l.year, l.month, l.day, l.leap)) return false;
  const s = c.getSolarCalendar();
  const back = calc();
  back.setSolarDate(s.year, s.month, s.day);
  const r = back.getLunarCalendar();
  return sameYmd(r, l) && !!r.intercalation === l.leap;
}

/** 음력 달의 날 수 (29: 작은달, 30: 큰달) */
export function lunarMonthDays(year: number, month: number, leap = false): 29 | 30 {
  return lunarExists({ year, month, day: 30, leap }) ? 30 : 29;
}

export function lunarToSolar(l: LunarDate): Ymd {
  if (l.month < 1 || l.month > 12 || l.day < 1 || l.day > 30) throw new Error('음력 월은 1~12, 일은 1~30이어야 해요');
  if (l.leap && leapMonthOf(l.year) !== l.month) {
    const lm = leapMonthOf(l.year);
    throw new Error(`음력 ${l.year}년에는 윤${l.month}월이 없어요${lm ? ` (그해 윤달은 윤${lm}월)` : ' (그해엔 윤달이 없어요)'}`);
  }
  if (!lunarExists(l)) {
    const c = calc();
    if (!c.setLunarDate(l.year, l.month, 1, l.leap)) throw new Error(`음력은 ${fmt(LUNAR_MIN)} ~ ${fmt(LUNAR_MAX)} 사이만 변환할 수 있어요`);
    throw new Error(`음력 ${l.year}년 ${l.leap ? '윤' : ''}${l.month}월은 29일까지만 있어요`);
  }
  const c = calc();
  c.setLunarDate(l.year, l.month, l.day, l.leap);
  const s = c.getSolarCalendar();
  return { year: s.year, month: s.month, day: s.day };
}

export interface YearlyDate {
  lunarYear: number;
  solar: Ymd;
  /** 그해에 맞는 날이 없어 바꾼 경우 */
  note?: string;
}

/**
 * 음력 기념일(생일·제사)의 해마다 양력 날짜.
 * - 30일인데 그해 그달이 29일까지면 29일로 (관례상 그믐에 지냄)
 * - 윤달 기념일인데 그해 윤달이 없으면 평달로
 */
export function yearlySolarDates(month: number, day: number, leap: boolean, fromYear: number, count: number): YearlyDate[] {
  const out: YearlyDate[] = [];
  for (let y = fromYear; y < fromYear + count; y++) {
    const useLeap = leap && leapMonthOf(y) === month;
    let d = day;
    const notes: string[] = [];
    if (leap && !useLeap) notes.push(`윤${month}월이 없어 평달로`);
    if (d === 30 && lunarMonthDays(y, month, useLeap) === 29) {
      d = 29;
      notes.push('30일이 없어 29일(그믐)로');
    }
    try {
      out.push({ lunarYear: y, solar: lunarToSolar({ year: y, month, day: d, leap: useLeap }), note: notes.join(', ') || undefined });
    } catch {
      break; // 지원 범위를 넘어가면 멈춤
    }
  }
  return out;
}

const fmt = (d: Ymd) => `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
export const formatYmd = fmt;
