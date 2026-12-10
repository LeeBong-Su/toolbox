// 퇴직금·퇴직소득세 (src/lib/severance.ts)
// 기대값의 출처:
//   - 고용노동부 퇴직금 계산기(moel.go.kr/retirementpayCal.do)를 2026-12-10에 직접 실행한 결과
//   - 국세청 '퇴직소득세 계산방법 및 계산사례'(근속 20년, 퇴직급여 1억원 → 산출세액 1,120천원)
//   - 나머지는 소득세법 제48조·제55조 표대로 손으로 계산한 과정을 주석에 남긴다
import { describe, expect, it } from 'vitest';
import { CONVERTED_PAY_DEDUCTION, SERVICE_YEAR_DEDUCTION, TAX_BRACKETS } from '@/data/severance2026';
import { formatYMD, type YMD } from '@/lib/date';
import { anniversary, avgWagePeriods, basicRateTax, calcSeverance, convertedPayDeduction, retirementTax, serviceDays, serviceYearDeduction, taxServiceYears, wagesFromMonthly } from '@/lib/severance';

const d = (y: number, m: number, dd: number): YMD => ({ y, m, d: dd });
const rows = (retire: YMD) => avgWagePeriods(retire).map((p) => `${formatYMD(p.from)}~${formatYMD(p.to)}:${p.days}`);

describe('평균임금 기간 (고용노동부 계산기 실행 결과와 같게)', () => {
  it('예제: 퇴직일 2017-09-16 → 6.16~9.15, 92일', () => {
    expect(rows(d(2017, 9, 16))).toEqual(['2017-06-16~2017-06-30:15', '2017-07-01~2017-07-31:31', '2017-08-01~2017-08-31:31', '2017-09-01~2017-09-15:15']);
  });
  it('퇴직일이 1일이면 앞의 세 달 전체', () => {
    expect(rows(d(2026, 12, 1))).toEqual(['2026-09-01~2026-09-30:30', '2026-10-01~2026-10-31:31', '2026-11-01~2026-11-30:30']);
    expect(rows(d(2026, 3, 1))).toEqual(['2025-12-01~2025-12-31:31', '2026-01-01~2026-01-31:31', '2026-02-01~2026-02-28:28']);
  });
  it('3개월 전 달에 같은 날이 없으면: 그 달 말일부터, 2월이면 3월 1일부터', () => {
    expect(rows(d(2026, 12, 31))).toEqual(['2026-09-30~2026-09-30:1', '2026-10-01~2026-10-31:31', '2026-11-01~2026-11-30:30', '2026-12-01~2026-12-30:30']);
    expect(rows(d(2026, 7, 31))).toEqual(['2026-04-30~2026-04-30:1', '2026-05-01~2026-05-31:31', '2026-06-01~2026-06-30:30', '2026-07-01~2026-07-30:30']);
    expect(rows(d(2026, 5, 31))).toEqual(['2026-03-01~2026-03-31:31', '2026-04-01~2026-04-30:30', '2026-05-01~2026-05-30:30']);
    expect(rows(d(2026, 5, 30))).toEqual(['2026-03-01~2026-03-31:31', '2026-04-01~2026-04-30:30', '2026-05-01~2026-05-29:29']);
    expect(rows(d(2026, 5, 29))).toEqual(['2026-03-01~2026-03-31:31', '2026-04-01~2026-04-30:30', '2026-05-01~2026-05-28:28']);
    // 윤년이면 2월 29일이 있다
    expect(rows(d(2028, 5, 29))).toEqual(['2028-02-29~2028-02-29:1', '2028-03-01~2028-03-31:31', '2028-04-01~2028-04-30:30', '2028-05-01~2028-05-28:28']);
  });
  it('해를 넘는 기간', () => {
    expect(rows(d(2027, 1, 15))).toEqual(['2026-10-15~2026-10-31:17', '2026-11-01~2026-11-30:30', '2026-12-01~2026-12-31:31', '2027-01-01~2027-01-14:14']);
  });
});

describe('퇴직금', () => {
  const example = { start: d(2014, 10, 2), retire: d(2017, 9, 16), annualBonus: 4_000_000, annualLeavePay: 300_000, ordinaryDaily: 0 };

  it('고용노동부 예제: 재직 1,080일, 1일 평균임금 88,641.31원, 퇴직금 7,868,434원', () => {
    const wages = wagesFromMonthly(avgWagePeriods(example.retire), 2_000_000, 360_000);
    expect(wages).toEqual([{ base: 1_000_000, other: 180_000 }, { base: 2_000_000, other: 360_000 }, { base: 2_000_000, other: 360_000 }, { base: 1_000_000, other: 180_000 }]);
    const r = calcSeverance({ ...example, wages });
    expect(r).toMatchObject({ eligible: true, serviceDays: 1080, totalDays: 92, wageSum: 7_080_000, bonusAdd: 1_000_000, leaveAdd: 75_000, averageDaily: 88_641.31, usedOrdinary: false, pay: 7_868_434 });
  });

  it('통상임금이 더 크면 통상임금으로 (근로기준법 제2조제2항): 100,000원 → 8,876,712원', () => {
    const wages = wagesFromMonthly(avgWagePeriods(example.retire), 2_000_000, 360_000);
    const r = calcSeverance({ ...example, wages, ordinaryDaily: 100_000 });
    expect(r).toMatchObject({ usedOrdinary: true, dailyUsed: 100_000, pay: 8_876_712 });
    // 통상임금이 더 작으면 평균임금 그대로
    expect(calcSeverance({ ...example, wages, ordinaryDaily: 50_000 }).pay).toBe(7_868_434);
  });

  it('1년 미만이면 0원, 1년이 되는 퇴직일 (2월 29일 입사는 평년이면 3월 1일)', () => {
    const wages = [{ base: 3_000_000, other: 0 }];
    expect(calcSeverance({ ...example, start: d(2025, 12, 11), retire: d(2026, 12, 11), wages }).eligible).toBe(true);
    const short = calcSeverance({ ...example, start: d(2025, 12, 12), retire: d(2026, 12, 11), wages });
    expect(short).toMatchObject({ eligible: false, pay: 0 });
    expect(formatYMD(short.oneYearRetire)).toBe('2026-12-12');
    expect(formatYMD(anniversary(d(2024, 2, 29), 1))).toBe('2025-03-01');
    expect(formatYMD(anniversary(d(2024, 2, 29), 4))).toBe('2028-02-29');
    expect(serviceDays(d(2024, 2, 29), d(2025, 3, 1))).toBe(366);
  });

  it('빈 칸·음수는 0으로, 기간 수보다 짧은 임금 목록', () => {
    const r = calcSeverance({ start: d(2020, 1, 1), retire: d(2026, 12, 1), wages: [{ base: 3_000_000, other: -5 }], annualBonus: NaN, annualLeavePay: -1, ordinaryDaily: 0 });
    expect(r.wageSum).toBe(3_000_000);
    expect(r.averageDaily).toBe(32_967.04); // 3,000,000 ÷ 91 = 32,967.032… → 전 단위 올림
  });
});

describe('퇴직소득세 표', () => {
  it('근속연수공제 구간이 이어진다', () => {
    for (let k = 1; k < SERVICE_YEAR_DEDUCTION.length; k++) {
      const p = SERVICE_YEAR_DEDUCTION[k - 1];
      const c = SERVICE_YEAR_DEDUCTION[k];
      expect(c.from).toBe(p.upTo);
      expect(p.base + p.perYear * (p.upTo - p.from)).toBe(c.base);
    }
    expect([1, 5, 6, 10, 11, 20, 21, 30].map(serviceYearDeduction)).toEqual([1_000_000, 5_000_000, 7_000_000, 15_000_000, 17_500_000, 40_000_000, 43_000_000, 70_000_000]);
  });

  it('환산급여공제·기본세율 구간이 이어진다 (10억 초과 구간 3억8,406만원은 국세청 누진공제 6,594만원과도 맞다)', () => {
    for (const t of [CONVERTED_PAY_DEDUCTION, TAX_BRACKETS]) {
      for (let k = 1; k < t.length; k++) {
        expect(t[k].from).toBe(t[k - 1].upTo);
        expect(Math.round(t[k - 1].base + (t[k - 1].upTo - t[k - 1].from) * t[k - 1].rate)).toBe(t[k].base);
      }
    }
    expect(basicRateTax(2_000_000_000)).toBe(2_000_000_000 * 0.45 - 65_940_000);
    expect(convertedPayDeduction(5_000_000)).toBe(5_000_000);
  });

  it('세법 근속연수: 1년 미만 끝수는 1년', () => {
    expect(taxServiceYears(d(2004, 1, 1), d(2024, 1, 1))).toBe(20); // 국세청 사례: 2004.1.1. 입사, 2023.12.31. 퇴사
    expect(taxServiceYears(d(2004, 1, 1), d(2024, 1, 2))).toBe(21);
    expect(taxServiceYears(d(2023, 7, 1), d(2026, 7, 1))).toBe(3);
    expect(taxServiceYears(d(2023, 7, 1), d(2026, 7, 2))).toBe(4);
    expect(taxServiceYears(d(2026, 1, 1), d(2026, 3, 1))).toBe(1);
    expect(taxServiceYears(d(2024, 2, 29), d(2025, 3, 1))).toBe(1);
    expect(taxServiceYears(d(2024, 2, 29), d(2025, 3, 2))).toBe(2);
  });
});

describe('퇴직소득세 계산', () => {
  it('국세청 계산 사례: 근속 20년, 퇴직급여 1억원 → 산출세액 1,120,000원', () => {
    const r = retirementTax(100_000_000, 20);
    expect(r).toMatchObject({ serviceDeduction: 40_000_000, converted: 36_000_000, convertedDeduction: 24_800_000, taxBase: 11_200_000, convertedTax: 672_000, calculatedTax: 1_120_000, incomeTax: 1_120_000, localTax: 112_000 });
    expect(r.net).toBe(100_000_000 - 1_120_000 - 112_000);
  });

  it('근속 10년, 1억원', () => {
    // 근속연수공제 500만 + 200만×5 = 1,500만 / 환산급여 (1억 − 1,500만)×12÷10 = 1억200만
    // 환산급여공제 6,170만 + 200만×45% = 6,260만 / 과세표준 3,940만
    // 기본세율 84만 + (3,940만 − 1,400만)×15% = 465만 / ÷12×10 = 387만5천 / 지방 38만7,500
    expect(retirementTax(100_000_000, 10)).toMatchObject({ serviceDeduction: 15_000_000, converted: 102_000_000, convertedDeduction: 62_600_000, taxBase: 39_400_000, convertedTax: 4_650_000, calculatedTax: 3_875_000, localTax: 387_500 });
  });

  it('근속 5년, 1억원: 10원 미만 버림', () => {
    // 공제 500만 / 환산 9,500만×12÷5 = 2억2,800만 / 공제 6,170만 + 1억2,800만×45% = 1억1,930만 / 과표 1억870만
    // 세율 1,536만 + (1억870만 − 8,800만)×35% = 2,260만5천 / ×5÷12 = 9,418,750 / 지방 941,875 → 941,870
    expect(retirementTax(100_000_000, 5)).toMatchObject({ taxBase: 108_700_000, convertedTax: 22_605_000, calculatedTax: 9_418_750, incomeTax: 9_418_750, localTax: 941_870 });
  });

  it('공제보다 적은 퇴직금은 세금 0원 (제48조제2항), 근속연수 0은 1년으로', () => {
    expect(retirementTax(3_000_000, 5)).toMatchObject({ serviceDeduction: 3_000_000, converted: 0, taxBase: 0, incomeTax: 0, localTax: 0, net: 3_000_000 });
    expect(retirementTax(0, 0)).toMatchObject({ years: 1, incomeTax: 0 });
  });

  it('고용노동부 예제 퇴직금(7,868,434원, 2014.10.2.~2017.9.15. 근무 = 근속 3년)', () => {
    expect(taxServiceYears(d(2014, 10, 2), d(2017, 9, 16))).toBe(3);
    // 공제 300만 / 환산 (7,868,434 − 300만)×12÷3 = 19,473,736 / 공제 800만 + 11,473,736×60% = 14,884,241(버림)
    // 과표 4,589,495 × 6% = 275,369(버림) / ×3÷12 = 68,842(버림) → 68,840 / 지방 6,880
    expect(retirementTax(7_868_434, 3)).toMatchObject({ converted: 19_473_736, convertedDeduction: 14_884_241, taxBase: 4_589_495, convertedTax: 275_369, calculatedTax: 68_842, incomeTax: 68_840, localTax: 6_880 });
  });
});
