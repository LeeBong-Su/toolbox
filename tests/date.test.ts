import { describe, expect, it } from 'vitest';
import { addDateTime, addMonths, daysBetween, diffYMD, dDayLabel, formatHMS, internationalAge, nextBirthday, parseHMS, parseYMD, zodiacOf, formatYMD, weekdayKo, type DateTime } from '@/lib/date';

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

describe('날짜·시각 더하기 (초·분·시간 포함)', () => {
  const dt = (s: string): DateTime => {
    const [d, t] = s.split(' ');
    return { ...parseYMD(d)!, ...parseHMS(t)! };
  };
  const show = (v: DateTime) => `${formatYMD(v)} ${formatHMS(v)}`;

  it('초·분·시간은 자정·연말을 넘기면 날짜가 바뀐다', () => {
    expect(show(addDateTime(dt('2026-12-31 23:59:30'), 45, 'second'))).toBe('2027-01-01 00:00:15');
    expect(show(addDateTime(dt('2026-12-07 10:00:00'), 90, 'minute'))).toBe('2026-12-07 11:30:00');
    expect(show(addDateTime(dt('2026-03-01 00:30:00'), -1, 'hour'))).toBe('2026-02-28 23:30:00');
    expect(show(addDateTime(dt('2028-02-28 12:00:00'), 24, 'hour'))).toBe('2028-02-29 12:00:00');
    expect(show(addDateTime(dt('2026-12-07 00:00:00'), 100_000, 'second'))).toBe('2026-12-08 03:46:40');
  });

  it('일·주·개월·년은 시각을 유지한다', () => {
    expect(show(addDateTime(dt('2026-12-07 15:20:10'), 100, 'day'))).toBe('2027-03-17 15:20:10');
    expect(show(addDateTime(dt('2026-12-07 15:20:10'), -2, 'week'))).toBe('2026-11-23 15:20:10');
    expect(show(addDateTime(dt('2026-01-31 08:00:00'), 1, 'month'))).toBe('2026-02-28 08:00:00');
    expect(show(addDateTime(dt('2028-02-29 08:00:00'), 1, 'year'))).toBe('2029-02-28 08:00:00');
  });

  it('시각 파싱: 초 생략 허용, 범위 밖은 null', () => {
    expect(parseHMS('09:05')).toEqual({ hh: 9, mi: 5, ss: 0 });
    expect(parseHMS('23:59:59')).toEqual({ hh: 23, mi: 59, ss: 59 });
    expect(parseHMS('24:00')).toBeNull();
    expect(parseHMS('12:60')).toBeNull();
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
