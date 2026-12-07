import { describe, expect, it } from 'vitest';
import { analyzeCron, nextRuns } from '@/lib/cron';

const KST = { timezone: 'Asia/Seoul', from: new Date('2026-12-07T06:00:00Z') }; // 2026-12-07(월) 15:00 KST
const iso = (ds: Date[]) => ds.map((d) => d.toISOString());

describe('cron 해석', () => {
  it('필드 풀이와 한국어 설명', () => {
    const a = analyzeCron('0 9 * * 1-5');
    expect(a.fields.map((f) => `${f.name}=${f.meaning}`)).toEqual(['분=0분', '시=9시', '일=매일', '월=매월', '요일=월요일~금요일']);
    expect(a.description).toBe('09:00, 월요일부터 금요일까지');
    expect(a.domOrDow).toBe(false);
  });
  it('간격·마지막·n번째·이름', () => {
    expect(analyzeCron('*/15 * * * *').fields[0].meaning).toBe('15분마다');
    expect(analyzeCron('0 18 L * *').fields[2].meaning).toBe('말일');
    expect(analyzeCron('0 10 * * 2#1').fields[4].meaning).toBe('첫째 화요일');
    expect(analyzeCron('0 0 * JAN,JUL MON').fields.slice(3).map((f) => f.meaning)).toEqual(['1월, 7월', '월요일']);
  });
  it('초가 있는 6필드와 매크로', () => {
    expect(analyzeCron('30 0 9 * * *').hasSeconds).toBe(true);
    expect(analyzeCron('@daily').expanded).toBe('0 0 * * *');
  });
  it('일과 요일이 둘 다 있으면 OR 경고', () => {
    expect(analyzeCron('0 9 1 * 1').domOrDow).toBe(true);
    expect(analyzeCron('0 9 ? * 1').domOrDow).toBe(false);
  });
  it('오류', () => {
    expect(() => analyzeCron('61 * * * *')).toThrow(/분 필드/);
    expect(() => analyzeCron('* * *')).toThrow(/필드가 3개/);
    expect(() => analyzeCron('')).toThrow();
  });
});

describe('다음 실행 시각 (KST)', () => {
  it('평일 09:00: 월요일 15시 기준이면 화·수·목', () => {
    expect(iso(nextRuns('0 9 * * 1-5', 3, KST))).toEqual(['2026-12-08T00:00:00.000Z', '2026-12-09T00:00:00.000Z', '2026-12-10T00:00:00.000Z']);
  });
  it('말일, 둘째 금요일', () => {
    expect(iso(nextRuns('0 9 L * *', 3, KST))).toEqual(['2026-12-31T00:00:00.000Z', '2027-01-31T00:00:00.000Z', '2027-02-28T00:00:00.000Z']);
    expect(iso(nextRuns('0 9 * * 5#2', 2, KST))).toEqual(['2026-12-11T00:00:00.000Z', '2027-01-08T00:00:00.000Z']);
  });
  it('일·요일 OR: 1일 또는 월요일', () => {
    expect(iso(nextRuns('0 9 1 * 1', 4, KST))).toEqual(['2026-12-14T00:00:00.000Z', '2026-12-21T00:00:00.000Z', '2026-12-28T00:00:00.000Z', '2027-01-01T00:00:00.000Z']);
  });
  it('UTC 기준이면 시각이 9시간 다르다', () => {
    expect(iso(nextRuns('0 9 * * *', 1, { ...KST, timezone: 'UTC' }))).toEqual(['2026-12-07T09:00:00.000Z']);
  });
  it('오지 않는 날짜는 빈 배열', () => {
    expect(nextRuns('0 9 31 2 *', 3, KST)).toEqual([]);
  });
});
