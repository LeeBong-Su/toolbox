import { describe, expect, it } from 'vitest';
import { commonWorkHours, convertWallTime, diffLabel, hourGrid, searchTimezones } from '@/lib/timezone';

const at = (y: number, mo: number, d: number, h: number, mi = 0) => ({ year: y, month: mo, day: d, hour: h, minute: mi, second: 0 });
const hm = (z: { wall: { month: number; day: number; hour: number; minute: number } }) => `${z.wall.month}/${z.wall.day} ${z.wall.hour}:${String(z.wall.minute).padStart(2, '0')}`;

describe('시각 변환', () => {
  it('서울 → UTC·도쿄·인도(30분 단위)', () => {
    const { zones } = convertWallTime(at(2026, 12, 7, 9), 'Asia/Seoul', ['UTC', 'Asia/Tokyo', 'Asia/Kolkata']);
    expect(zones.map(hm)).toEqual(['12/7 0:00', '12/7 9:00', '12/7 5:30']);
    expect(zones.map((z) => z.offset)).toEqual([0, 540, 330]);
  });
  it('뉴욕 서머타임 시작(2026-03-08) 전후로 시차가 14 → 13시간', () => {
    const before = convertWallTime(at(2026, 3, 1, 9), 'Asia/Seoul', ['America/New_York']).zones[0];
    const after = convertWallTime(at(2026, 3, 9, 9), 'Asia/Seoul', ['America/New_York']).zones[0];
    expect([hm(before), before.dayShift, before.dst]).toEqual(['2/28 19:00', -1, false]);
    expect([hm(after), after.dayShift, after.dst]).toEqual(['3/8 20:00', -1, true]);
    expect(diffLabel(before.offset, 540)).toBe('-14시간');
    expect(diffLabel(after.offset, 540)).toBe('-13시간');
  });
  it('기준이 다른 타임존이어도 된다 (뉴욕 18시 → 서울 다음 날)', () => {
    const z = convertWallTime(at(2026, 7, 1, 18), 'America/New_York', ['Asia/Seoul']).zones[0];
    expect([hm(z), z.dayShift]).toEqual(['7/2 7:00', 1]);
  });
  it('시차 표기', () => {
    expect(diffLabel(330, 540)).toBe('-3시간 30분');
    expect(diffLabel(540, 540)).toBe('시차 없음');
    expect(diffLabel(780, 540)).toBe('+4시간');
  });
});

describe('회의 시간 표', () => {
  it('서울·런던(겨울): 공통 근무 시간은 서울 18시 전까지 없음', () => {
    const g = hourGrid({ year: 2026, month: 12, day: 7 }, 'Asia/Seoul', ['Asia/Seoul', 'Europe/London']);
    expect(g[17].map((c) => c.hour)).toEqual([17, 8]);
    expect(commonWorkHours(g)).toEqual([]);
  });
  it('서울·싱가포르(1시간 느림)는 서울 기준 10~17시가 겹친다', () => {
    const g = hourGrid({ year: 2026, month: 12, day: 7 }, 'Asia/Seoul', ['Asia/Seoul', 'Asia/Singapore']);
    expect(commonWorkHours(g)).toEqual([10, 11, 12, 13, 14, 15, 16, 17]);
  });
});

describe('검색', () => {
  it('한국어 도시명과 IANA 이름', () => {
    const list = ['Asia/Seoul', 'America/New_York', 'America/Los_Angeles', 'Europe/London'];
    expect(searchTimezones('뉴욕', list)).toEqual(['America/New_York']);
    expect(searchTimezones('new york', list)).toEqual(['America/New_York']);
    expect(searchTimezones('샌프란', list)).toEqual(['America/Los_Angeles']);
    expect(searchTimezones('', list)).toEqual([]);
  });
});
