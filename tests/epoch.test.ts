import { describe, expect, it } from 'vitest';
import { detectUnit, parseEpoch, formatWallTime, wallTimeToEpoch, tzOffsetMinutes, secondsToDuration, periodBounds } from '@/lib/epoch';

describe('epoch 단위 자동 인식', () => {
  it('자릿수로 단위를 고른다', () => {
    expect(detectUnit(1800000000n)).toBe('s');
    expect(detectUnit(1800000000123n)).toBe('ms');
    expect(detectUnit(1800000000123456n)).toBe('us');
    expect(detectUnit(1800000000123456789n)).toBe('ns');
  });

  it('모든 단위가 같은 시각을 가리킨다', () => {
    const want = 1800000000 * 1000;
    expect(parseEpoch('1800000000')?.ms).toBe(want);
    expect(parseEpoch('1800000000000')?.ms).toBe(want);
    expect(parseEpoch('1800000000000000')?.ms).toBe(want);
    expect(parseEpoch('1800000000000000000')?.ms).toBe(want);
  });

  it('음수·소수·구분자·잘못된 입력', () => {
    expect(parseEpoch('-86400')?.ms).toBe(-86400000);
    expect(parseEpoch('1.5')?.ms).toBe(1500);
    expect(parseEpoch('1,800,000,000')?.ms).toBe(1800000000000);
    expect(parseEpoch('abc')).toBeNull();
    expect(parseEpoch('')).toBeNull();
  });
});

describe('타임존 변환', () => {
  it('1800000000 = 2027-01-15 08:00:00 UTC = 17:00:00 KST', () => {
    expect(formatWallTime(1800000000000, 'UTC')).toBe('2027-01-15 08:00:00 (금)');
    expect(formatWallTime(1800000000000, 'Asia/Seoul')).toBe('2027-01-15 17:00:00 (금)');
  });

  it('KST 벽시계 → epoch', () => {
    const ms = wallTimeToEpoch({ year: 2027, month: 1, day: 15, hour: 17, minute: 0, second: 0 }, 'Asia/Seoul');
    expect(ms).toBe(1800000000000);
    expect(tzOffsetMinutes(ms, 'Asia/Seoul')).toBe(540);
  });

  it('서머타임이 있는 뉴욕도 맞게 계산', () => {
    // 2026-07-01 12:00 EDT(UTC-4) = 16:00 UTC
    const ms = wallTimeToEpoch({ year: 2026, month: 7, day: 1, hour: 12, minute: 0, second: 0 }, 'America/New_York');
    expect(new Date(ms).toISOString()).toBe('2026-07-01T16:00:00.000Z');
  });

  it('KST 기준 일/월/년 경계', () => {
    const b = periodBounds({ year: 2026, month: 12, day: 7 }, 'Asia/Seoul');
    expect(new Date(b.day[0] * 1000).toISOString()).toBe('2026-12-06T15:00:00.000Z');
    expect(b.day[1] - b.day[0]).toBe(86399);
    expect(new Date(b.year[0] * 1000).toISOString()).toBe('2025-12-31T15:00:00.000Z');
  });
});

describe('초 → 기간', () => {
  it('일/시간/분/초로 나눈다', () => {
    expect(secondsToDuration(90061)).toBe('1일 1시간 1분 1초');
    expect(secondsToDuration(59)).toBe('59초');
  });
});
