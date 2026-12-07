import { getHolidayPreset } from '@hyunbinseo/holidays-kr';
import { describe, expect, it } from 'vitest';
import { formatYmd, leapMonthOf, lunarMonthDays, lunarToSolar, solarToLunar, yearlySolarDates } from '@/lib/lunar';

describe('공휴일 데이터와 교차 확인 (2018~2027 설날·추석)', () => {
  it('음력 1/1, 8/15 → 공휴일 데이터의 설날·추석과 같다', async () => {
    for (let y = 2018; y <= 2027; y++) {
      const p = (await getHolidayPreset(String(y) as Parameters<typeof getHolidayPreset>[0])) as Record<string, string[]>;
      const find = (name: string) => Object.keys(p).find((d) => p[d].includes(name));
      expect(formatYmd(lunarToSolar({ year: y, month: 1, day: 1, leap: false })), `${y} 설날`).toBe(find('설날'));
      expect(formatYmd(lunarToSolar({ year: y, month: 8, day: 15, leap: false })), `${y} 추석`).toBe(find('추석'));
    }
  });
});

describe('양력 → 음력', () => {
  it('간지와 띠', () => {
    const l = solarToLunar({ year: 2026, month: 2, day: 17 });
    expect([l.year, l.month, l.day, l.leap]).toEqual([2026, 1, 1, false]);
    expect(l.gapja).toEqual({ year: '병오년', month: '경인월', day: '임술일' });
    expect(l.ddi).toBe('말');
  });
  it('설 전이면 띠는 전해 기준', () => {
    expect(solarToLunar({ year: 2026, month: 2, day: 16 }).ddi).toBe('뱀');
  });
  it('윤달 (2025년 윤6월)', () => {
    expect(solarToLunar({ year: 2025, month: 7, day: 25 })).toMatchObject({ year: 2025, month: 6, day: 1, leap: true });
  });
  it('없는 날짜·범위 밖', () => {
    expect(() => solarToLunar({ year: 2026, month: 2, day: 30 })).toThrow(/30일이 없어요/);
    expect(() => solarToLunar({ year: 2051, month: 1, day: 1 })).toThrow(/사이만/);
  });
});

describe('음력 → 양력', () => {
  it('윤달 구분', () => {
    expect(lunarToSolar({ year: 2025, month: 6, day: 1, leap: false })).toEqual({ year: 2025, month: 6, day: 25 });
    expect(lunarToSolar({ year: 2025, month: 6, day: 1, leap: true })).toEqual({ year: 2025, month: 7, day: 25 });
    expect(leapMonthOf(2025)).toBe(6);
    expect(leapMonthOf(2026)).toBe(0);
  });
  it('없는 윤달, 없는 30일은 이유를 알려 준다', () => {
    expect(() => lunarToSolar({ year: 2026, month: 6, day: 1, leap: true })).toThrow(/윤달이 없어요/);
    // 2026년 음력 1월은 큰달(30일), 2월은 작은달(29일): 2/1 = 양력 3/19, 3/1 = 4/17
    expect(lunarMonthDays(2026, 1)).toBe(30);
    expect(lunarMonthDays(2026, 2)).toBe(29);
    expect(() => lunarToSolar({ year: 2026, month: 2, day: 30, leap: false })).toThrow(/29일까지만/);
    expect(lunarToSolar({ year: 2026, month: 1, day: 30, leap: false })).toEqual({ year: 2026, month: 3, day: 18 });
  });
});

describe('해마다 양력 날짜', () => {
  it('음력 2/30: 29일까지인 해(2026)는 29일로, 30일이 있는 해(2027)는 그대로', () => {
    const rows = yearlySolarDates(2, 30, false, 2026, 2);
    expect(rows.map((r) => [formatYmd(r.solar), r.note])).toEqual([['2026-04-16', '30일이 없어 29일(그믐)로'], ['2027-04-06', undefined]]);
  });
  it('윤6월 기념일은 윤달 없는 해에 평달로', () => {
    const rows = yearlySolarDates(6, 1, true, 2025, 2);
    expect(rows.map((r) => [formatYmd(r.solar), r.note])).toEqual([['2025-07-25', undefined], [formatYmd(lunarToSolar({ year: 2026, month: 6, day: 1, leap: false })), '윤6월이 없어 평달로']]);
  });
  it('지원 범위 끝에서 멈춘다', () => {
    expect(yearlySolarDates(1, 1, false, 2048, 10).map((r) => r.lunarYear)).toEqual([2048, 2049, 2050]);
  });
});
