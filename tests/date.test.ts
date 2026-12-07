import { describe, expect, it } from 'vitest';
import { addMonths, daysBetween, diffYMD, dDayLabel, internationalAge, nextBirthday, parseYMD, zodiacOf, formatYMD, weekdayKo } from '@/lib/date';

const d = (s: string) => parseYMD(s)!;

describe('날짜 파싱', () => {
  it('없는 날짜는 null', () => {
    expect(parseYMD('2026-02-29')).toBeNull();
    expect(parseYMD('2028-02-29')).not.toBeNull();
    expect(parseYMD('2026-13-01')).toBeNull();
  });
  it('요일', () => {
    expect(weekdayKo(d('2026-12-07'))).toBe('월');
  });
});

describe('날짜 차이', () => {
  it('일수', () => {
    expect(daysBetween(d('2026-01-01'), d('2026-12-31'))).toBe(364);
    expect(daysBetween(d('2026-12-31'), d('2026-01-01'))).toBe(-364);
  });
  it('n년 n개월 n일', () => {
    expect(diffYMD(d('2024-02-29'), d('2026-12-07'))).toEqual({ years: 2, months: 9, days: 8, sign: 1 });
    expect(diffYMD(d('2026-01-31'), d('2026-03-01'))).toEqual({ years: 0, months: 1, days: 1, sign: 1 });
    expect(diffYMD(d('2026-12-07'), d('2026-01-01')).sign).toBe(-1);
  });
  it('말일 보정 월 더하기', () => {
    expect(formatYMD(addMonths(d('2026-01-31'), 1))).toBe('2026-02-28');
    expect(formatYMD(addMonths(d('2028-01-31'), 1))).toBe('2028-02-29');
    expect(formatYMD(addMonths(d('2026-03-31'), -1))).toBe('2026-02-28');
  });
  it('D-day', () => {
    expect(dDayLabel(d('2026-12-07'), d('2026-12-25'))).toBe('D-18');
    expect(dDayLabel(d('2026-12-07'), d('2026-12-07'))).toBe('D-day');
    expect(dDayLabel(d('2026-12-07'), d('2026-12-01'))).toBe('D+6');
  });
});

describe('만 나이', () => {
  it('생일 전후', () => {
    expect(internationalAge(d('1990-12-08'), d('2026-12-07'))).toBe(35);
    expect(internationalAge(d('1990-12-07'), d('2026-12-07'))).toBe(36);
  });
  it('2월 29일생은 평년 3월 1일에 나이가 는다', () => {
    expect(internationalAge(d('2000-02-29'), d('2026-02-28'))).toBe(25);
    expect(internationalAge(d('2000-02-29'), d('2026-03-01'))).toBe(26);
    expect(formatYMD(nextBirthday(d('2000-02-29'), d('2026-01-10')))).toBe('2026-02-28');
  });
  it('띠', () => {
    expect(zodiacOf(2020)).toBe('쥐');
    expect(zodiacOf(2026)).toBe('말');
    expect(zodiacOf(1990)).toBe('말');
  });
});
