import { describe, expect, it } from 'vitest';
import { getHolidayPreset } from '@hyunbinseo/holidays-kr';
import { parseYMD, formatYMD } from '@/lib/date';
import { addWorkdays, countWorkdays, type HolidayMap } from '@/lib/workdays';

const d = (s: string) => parseYMD(s)!;

describe('영업일', async () => {
  const holidays = (await getHolidayPreset('2026')) as HolidayMap;

  it('2026년 5월: 노동절(금)·어린이날(화)·부처님 오신 날 대체공휴일(월) 제외', () => {
    const r = countWorkdays(d('2026-05-01'), d('2026-05-31'), holidays);
    expect(r.totalDays).toBe(31);
    expect(r.weekendDays).toBe(10);
    expect(r.holidaysOnWeekdays.map((x) => x.date)).toEqual(['2026-05-01', '2026-05-05', '2026-05-25']);
    expect(r.workdays).toBe(18);
  });

  it('공휴일 제외를 끄면 주말만 뺀다', () => {
    const r = countWorkdays(d('2026-05-01'), d('2026-05-31'), holidays, { excludeHolidays: false });
    expect(r.workdays).toBe(21);
  });

  it('n 영업일 뒤: 금요일 + 1 = 월요일, 연휴는 건너뜀', () => {
    expect(formatYMD(addWorkdays(d('2026-12-04'), 1, holidays).date)).toBe('2026-12-07');
    // 2026-12-24(목) + 1영업일 → 25일 성탄절(금) 건너뛰고 28일(월)
    expect(formatYMD(addWorkdays(d('2026-12-24'), 1, holidays).date)).toBe('2026-12-28');
    expect(formatYMD(addWorkdays(d('2026-12-28'), -1, holidays).date)).toBe('2026-12-24');
  });
});
