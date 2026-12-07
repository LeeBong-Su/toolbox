// 한국 공휴일 데이터 로더.
// 데이터 출처: @hyunbinseo/holidays-kr (우주항공청 월력요항, 대체공휴일 포함)
// 연도별 데이터를 필요할 때만 동적으로 불러온다.
import { getHolidayPreset } from '@hyunbinseo/holidays-kr';
import type { HolidayMap } from './workdays';

/** 데이터가 있는 연도 범위 (패키지 업데이트 시 같이 확인) */
export const HOLIDAY_YEAR_MIN = 2018;
export const HOLIDAY_YEAR_MAX = 2027;

const cache = new Map<number, HolidayMap>();

/** fromYear~toYear 공휴일을 합쳐서 반환. 데이터가 없는 연도는 missing에 담는다 */
export async function loadHolidays(fromYear: number, toYear: number): Promise<{ holidays: HolidayMap; missing: number[] }> {
  const holidays: HolidayMap = {};
  const missing: number[] = [];
  for (let y = Math.min(fromYear, toYear); y <= Math.max(fromYear, toYear); y++) {
    if (!cache.has(y)) {
      try {
        const preset = await getHolidayPreset(String(y) as Parameters<typeof getHolidayPreset>[0]);
        cache.set(y, preset as HolidayMap);
      } catch {
        missing.push(y);
        continue;
      }
    }
    Object.assign(holidays, cache.get(y));
  }
  return { holidays, missing };
}
