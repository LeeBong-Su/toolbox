import { describe, expect, it } from 'vitest';
import { TABLE_ROWS } from '@/data/incomeTaxTable2026';
import { calcSalary, childDeduction, withholdingTax } from '@/lib/salary';

describe('간이세액표 (소득세법 시행령 별표 2, 2026. 2. 27. 개정)', () => {
  it('표에서 그대로 찾는다 (구간 경계 포함)', () => {
    expect(withholdingTax(3_000_000, 1)).toBe(74_350); // 3,000~3,020천원 행
    expect(withholdingTax(3_019_999, 1)).toBe(74_350);
    expect(withholdingTax(3_500_000, 4)).toBe(49_340);
    expect(withholdingTax(769_999, 1)).toBe(0);
    expect(withholdingTax(9_999_999, 1)).toBe(1_503_990);
  });
  it('표 데이터 자체: 646행, 빈 구간 없음', () => {
    expect(TABLE_ROWS.length).toBe(646);
    expect(TABLE_ROWS.every((r, i) => i === 0 || TABLE_ROWS[i - 1][1] === r[0])).toBe(true);
    expect([TABLE_ROWS[0][0], TABLE_ROWS[TABLE_ROWS.length - 1][1]]).toEqual([770, 10000]);
  });
  it('국세청 예시: 월 350만원·가족 4명(8~20세 자녀 2명) → 2026년 자녀 공제 45,830원', () => {
    expect(withholdingTax(3_500_000, 4, 2)).toBe(49_340 - 45_830);
    expect(withholdingTax(3_500_000, 4, 2, 80)).toBe(2_800); // 3,510 × 80% = 2,808 → 10원 미만 절사
  });
  it('자녀 공제: 1명 20,830 / 2명 45,830 / 3명부터 1명당 33,330 더, 음수면 0', () => {
    expect([1, 2, 3, 4].map(childDeduction)).toEqual([20_830, 45_830, 79_160, 112_490]);
    expect(withholdingTax(2_000_000, 3, 2)).toBe(0);
  });
  it('1,000만원 초과는 별표의 산식', () => {
    expect(withholdingTax(10_000_000, 1)).toBe(1_507_400);
    expect(withholdingTax(12_000_000, 1)).toBe(1_507_400 + 686_000 + 25_000);
    expect(withholdingTax(20_000_000, 2)).toBe(1_431_570 + 1_397_000 + 2_234_400);
    expect(withholdingTax(50_000_000, 1)).toBe(1_507_400 + 13_394_600 + 2_100_000);
  });
  it('가족 12명은 11명 − (10명 − 11명) × 1', () => {
    expect(withholdingTax(3_500_000, 12)).toBe(10_640 - (14_010 - 10_640));
  });
});

describe('실수령액 (2026년 요율)', () => {
  it('월 300만원(비과세 없음)·1인: 4대보험 근로자 부담분', () => {
    const r = calcSalary({ annual: 36_000_000, nonTaxable: 0, family: 1, children: 0 });
    expect([r.pension, r.health, r.care, r.employment]).toEqual([142_500, 107_850, 14_170, 27_000]);
    expect([r.incomeTax, r.localTax]).toEqual([74_350, 7_430]);
    expect(r.monthlyNet).toBe(3_000_000 - (142_500 + 107_850 + 14_170 + 27_000 + 74_350 + 7_430));
  });
  it('식대 20만원 비과세는 보험료·세금 기준에서 빠진다', () => {
    const r = calcSalary({ annual: 42_000_000, nonTaxable: 200_000, family: 1, children: 0 });
    expect(r.monthlyGross).toBe(3_500_000);
    expect(r.monthlyTaxable).toBe(3_300_000);
    expect(r.incomeTax).toBe(withholdingTax(3_300_000, 1));
  });
  it('국민연금은 기준소득월액 상한(659만원)에서 멈춘다', () => {
    const r = calcSalary({ annual: 120_000_000, nonTaxable: 0, family: 1, children: 0 });
    expect(r.pension).toBe(313_020); // 6,590,000 × 4.75%
  });
  it('퇴직금 포함 연봉은 13으로 나눈다', () => {
    expect(calcSalary({ annual: 39_000_000, includesSeverance: true, nonTaxable: 0, family: 1, children: 0 }).monthlyGross).toBe(3_000_000);
  });
});
