// 연말정산 환급 계산기 (2026년 귀속) 테스트
// 예시의 기대값은 조문(src/data/yearEndTax2026.ts 주석)대로 손으로 계산한 값이다. 계산 과정을 주석으로 남긴다.
import { describe, expect, it } from 'vitest';
import {
  calcYearEnd,
  calculatedTax,
  cardDeduction,
  childTaxCredit,
  donationCredit,
  earnedIncomeDeduction,
  earnedTaxCredit,
  earnedTaxCreditLimit,
  educationCredit,
  emptyInput,
  estimateInsurance,
  housingSubscriptionDeduction,
  insuranceCredit,
  medicalCredit,
  pensionAccountCredit,
  personalDeduction,
  rentCredit,
  trunc10,
  validateYearEnd,
  type YearEndInput,
} from '@/lib/yearEndTax';
import { TAX_BRACKETS, EARNED_INCOME_DEDUCTION } from '@/data/yearEndTax2026';

const input = (p: Partial<YearEndInput>): YearEndInput => ({ ...emptyInput(), ...p });
const card0 = { credit: 0, debit: 0, market: 0, transit: 0, culture: 0 };

describe('손으로 계산한 예시', () => {
  it('예시 1: 총급여 5,000만원, 본인만 → 82만원 추가 납부', () => {
    // 근로소득공제 1,200만 + (5,000만 − 4,500만) × 5% = 1,225만 → 근로소득금액 3,775만
    // 과세표준 3,775만 − 인적 150만 − 국민연금 225만 − 건강·고용 240만 = 3,160만
    // 산출세액 84만 + (3,160만 − 1,400만) × 15% = 348만
    // 근로소득세액공제 71.5만 + (348만 − 130만) × 30% = 136.9만 → 한도 74만 − 1,700만 × 8/1000 = 60.4만 → 최소 66만
    // 결정세액 348만 − 66만 = 282만. 표준세액공제 쪽은 과세표준 3,400만 → 산출 384만 − 66만 − 13만 = 305만이라 특별공제가 유리
    const r = calcYearEnd(input({ totalSalary: 50_000_000, prepaidTax: 2_000_000, pension: 2_250_000, health: 1_950_000, employment: 450_000 }));
    expect(r.earnedDeduction).toBe(12_250_000);
    expect(r.earnedIncome).toBe(37_750_000);
    expect(r.itemized).toMatchObject({ taxBase: 31_600_000, calculatedTax: 3_480_000, earnedTaxCredit: 660_000, decidedTax: 2_820_000 });
    expect(r.standard).toMatchObject({ taxBase: 34_000_000, calculatedTax: 3_840_000, earnedTaxCredit: 660_000, standardCredit: 130_000, decidedTax: 3_050_000 });
    expect(r.chosen.kind).toBe('itemized');
    expect(r).toMatchObject({ decidedTax: 2_820_000, diffIncomeTax: 820_000, localDecided: 282_000, localPrepaid: 200_000, diffLocalTax: 82_000, diffTotal: 902_000 });
  });

  it('예시 2: 총급여 3,000만원, 배우자·자녀 2명, 카드·연금저축 → 세액공제가 산출세액보다 커서 결정세액 0', () => {
    // 근로소득공제 750만 + 1,500만 × 15% = 975만 → 근로소득금액 2,025만, 인적 4명 × 150만 = 600만
    // 카드: 합계 1,680만, 문턱 750만. 공제율 곱 40만 + 20만 + 9만 + 150만 + 150만 = 369만
    //   문턱 750만 ≤ 신용 1,000만 → 750만 × 15% = 112.5만을 빼서 256.5만 (한도 400만: 7천만원 이하·자녀등 2명)
    // 과세표준 2,025만 − 600만 − 135만 − 144만 − 256.5만 = 889.5만 → 산출 533,700
    // 세액공제 293,535(55%) + 자녀 55만 + 연금저축 300만 × 15% = 45만 → 1,293,535 > 533,700 → 결정세액 0
    const r = calcYearEnd(
      input({
        totalSalary: 30_000_000,
        prepaidTax: 300_000,
        pension: 1_350_000,
        health: 1_170_000,
        employment: 270_000,
        spouse: true,
        dependents: 2,
        childCreditKids: 2,
        cardKids: 2,
        card: { credit: 10_000_000, debit: 5_000_000, market: 1_000_000, transit: 500_000, culture: 300_000 },
        pensionSavings: 3_000_000,
      }),
    );
    expect(r.card).toMatchObject({ total: 16_800_000, minUse: 7_500_000, gross: 3_690_000, minUseDeduct: 1_125_000, beforeLimit: 2_565_000, limit: 4_000_000, deduction: 2_565_000 });
    expect(r.itemized).toMatchObject({ taxBase: 8_895_000, calculatedTax: 533_700, earnedTaxCredit: 293_535, childCredit: 550_000, pensionCredit: 450_000, totalCredit: 1_293_535, unusedCredit: 759_835, decidedTax: 0 });
    expect(r.standard.decidedTax).toBe(0);
    expect(r).toMatchObject({ decidedTax: 0, diffIncomeTax: -300_000, diffLocalTax: -30_000, diffTotal: -330_000 });
  });

  it('예시 3: 총급여 8,000만원(월세 공제 경계), 배우자, IRP·의료비·보험료·월세 → 340만 4,800원 환급', () => {
    // 근로소득공제 1,200만 + 3,500만 × 5% = 1,375만 → 근로소득금액 6,625만, 인적 300만
    // 카드(7천만원 초과): 문화체육 50만은 신용카드로 → 신용 2,050만, 합계 2,450만, 문턱 2,000만
    //   공제율 곱 40만(대중교통) + 90만(체크) + 307.5만(신용) = 437.5만, 문턱 2,000만 × 15% = 300만 → 137.5만
    // 과세표준 6,625만 − 300만 − 370만 − 382만 − 137.5만 = 5,435.5만 → 산출 624만 + 435.5만 × 24% = 7,285,200
    // 근로소득세액공제 한도: 66만 − 1,000만 × 1/2 → 최소 50만
    // IRP 900만 × 12% = 108만, 보험료 100만 × 12% = 12만, 의료비 (300만 − 240만) × 15% = 9만, 월세 600만 × 15% = 90만
    // 결정세액 7,285,200 − 269만 = 4,595,200, 기납부 800만 → −3,404,800
    const r = calcYearEnd(
      input({
        totalSalary: 80_000_000,
        prepaidTax: 8_000_000,
        pension: 3_700_000,
        health: 3_100_000,
        employment: 720_000,
        spouse: true,
        card: { credit: 20_000_000, debit: 3_000_000, market: 0, transit: 1_000_000, culture: 500_000 },
        irp: 9_000_000,
        insurancePremium: 1_200_000,
        medical: { general: 0, special: 3_000_000, premature: 0, infertility: 0 },
        homeless: true,
        rent: 6_000_000,
      }),
    );
    expect(r.earnedIncome).toBe(66_250_000);
    expect(r.card).toMatchObject({ total: 24_500_000, minUse: 20_000_000, gross: 4_375_000, minUseDeduct: 3_000_000, deduction: 1_375_000, limit: 2_500_000 });
    expect(r.itemized).toMatchObject({
      taxBase: 54_355_000,
      calculatedTax: 7_285_200,
      earnedTaxCredit: 500_000,
      pensionCredit: 1_080_000,
      insuranceCredit: 120_000,
      medicalCredit: 90_000,
      rentCredit: 900_000,
      decidedTax: 4_595_200,
    });
    expect(r.standard).toMatchObject({ taxBase: 58_175_000, calculatedTax: 8_202_000, decidedTax: 6_492_000 });
    expect(r).toMatchObject({ diffIncomeTax: -3_404_800, localDecided: 459_520, diffLocalTax: -340_480, diffTotal: -3_745_280 });
  });

  it('예시 4: 총급여 3,000만원, 본인만, 다른 공제 없음 → 표준세액공제가 유리', () => {
    // 특별공제: 과세표준 2,025만 − 150만 − 135만 − 144만 = 1,596만 → 산출 84만 + 196만 × 15% = 113.4만, 근로 55% = 623,700 → 510,300
    // 표준: 과세표준 1,740만 → 산출 135만, 근로 71.5만 + 5만 × 30% = 73만, 표준 13만 → 49만
    const r = calcYearEnd(input({ totalSalary: 30_000_000, prepaidTax: 600_000, pension: 1_350_000, health: 1_170_000, employment: 270_000 }));
    expect(r.itemized).toMatchObject({ taxBase: 15_960_000, calculatedTax: 1_134_000, earnedTaxCredit: 623_700, decidedTax: 510_300 });
    expect(r.standard).toMatchObject({ taxBase: 17_400_000, calculatedTax: 1_350_000, earnedTaxCredit: 730_000, decidedTax: 490_000 });
    expect(r.chosen.kind).toBe('standard');
    expect(r).toMatchObject({ decidedTax: 490_000, diffIncomeTax: -110_000, diffLocalTax: -11_000, diffTotal: -121_000 });
  });

  it('예시 5: 총급여 6,000만원, 경로우대 부모, 의료비·교육비·기부금(종교 한도)·정치자금·고향사랑', () => {
    // 근로소득금액 6,000만 − (1,200만 + 1,500만 × 5%) = 4,725만, 인적 3명 450만 + 경로 100만 = 550만
    // 과세표준 4,725만 − 550만 − 285만 − 287만 = 3,603만 → 산출 84만 + 2,203만 × 15% = 4,144,500, 근로 66만(한도)
    // 의료비: 문턱 180만 → 일반 120만, 본인 등 50만, 난임 100만 → (170만 × 15%) + (100만 × 30%) = 55.5만
    // 교육비: 초중고 400만 → 300만, 대학 1,000만 → 900만 → 1,200만 × 15% = 180만
    // 기부금: 종교 있음 → 한도 4,725만 × 10% + min(4,725만 × 20%, 100만) = 572.5만 → × 15% = 858,750 (27.5만은 이월)
    // 정치자금 20만: 90,909.09 + 10만 × 15% → 105,909 / 고향사랑 30만: 90,909.09 + 4만 + 1.5만 → 145,909
    // 결정세액 4,144,500 − 4,125,568 = 18,932 → 기납부 400만과 차이 −3,981,068 → 10원 미만 버려 −3,981,060
    const r = calcYearEnd(
      input({
        totalSalary: 60_000_000,
        prepaidTax: 4_000_000,
        pension: 2_850_000,
        health: 2_330_000,
        employment: 540_000,
        spouse: true,
        dependents: 1,
        elderly: 1,
        medical: { general: 3_000_000, special: 500_000, premature: 0, infertility: 1_000_000 },
        education: { self: 0, school: [4_000_000], college: [10_000_000], disabledSpecial: 0 },
        donation: { political: 200_000, hometown: 300_000, special: 0, general: 1_000_000, religious: 5_000_000 },
      }),
    );
    expect(r.personal.total).toBe(5_500_000);
    expect(r.medical).toMatchObject({ threshold: 1_800_000, general: 1_200_000, special: 500_000, infertility: 1_000_000, credit: 555_000 });
    expect(r.education).toEqual({ base: 12_000_000, credit: 1_800_000 });
    expect(r.donation).toMatchObject({ generalLimit: 5_725_000, general: 5_725_000, overLimit: 275_000, credit: 858_750, political: 105_909, hometown: 145_909 });
    expect(r.itemized).toMatchObject({ taxBase: 36_030_000, calculatedTax: 4_144_500, earnedTaxCredit: 660_000, totalCredit: 4_125_568, decidedTax: 18_932 });
    expect(r.standard.decidedTax).toBe(3_533_182);
    expect(r).toMatchObject({ diffIncomeTax: -3_981_060, localDecided: 1_893, diffLocalTax: -398_100, diffTotal: -4_379_160 });
  });

  it('예시 6: 카드 한도 초과 → 전통시장·대중교통·문화체육 공제분으로 추가 공제', () => {
    // 총급여 4,000만, 문턱 1,000만 = 신용카드 1,000만. 공제율 곱 120만 + 80만 + 60만 + 450만 + 150만 = 860만
    // 문턱 몫 1,000만 × 15% = 150만 → 710만. 기본 한도 300만, 초과 410만
    // 추가 = min(410만, min(120만 + 80만 + 60만, 300만)) = 260만 → 공제 560만, 못 받은 금액 150만
    const c = cardDeduction(40_000_000, { credit: 10_000_000, debit: 15_000_000, market: 3_000_000, transit: 2_000_000, culture: 2_000_000 }, 0);
    expect(c).toMatchObject({ total: 32_000_000, gross: 8_600_000, minUseDeduct: 1_500_000, beforeLimit: 7_100_000, basic: 3_000_000, extraCap: 2_600_000, extra: 2_600_000, deduction: 5_600_000, overLimit: 1_500_000 });
  });
});

describe('경계값: 신용카드 등 소득공제', () => {
  it('총급여 25% 문턱: 같으면 0, 넘은 만큼만 공제, 남은 금액 안내', () => {
    expect(cardDeduction(40_000_000, { ...card0, credit: 10_000_000 }, 0)).toMatchObject({ minUse: 10_000_000, toThreshold: 0, deduction: 0 });
    expect(cardDeduction(40_000_000, { ...card0, credit: 9_000_000 }, 0)).toMatchObject({ toThreshold: 1_000_000, deduction: 0 });
    // 1,000원 넘으면 1,000 × 15% = 150원
    expect(cardDeduction(40_000_000, { ...card0, credit: 10_001_000 }, 0).deduction).toBe(150);
  });

  it('문턱을 신용카드 → 체크·문화체육 → 전통시장·대중교통 순서로 채운다 (제2항제6호 나·다목)', () => {
    // 나목: 신용 500만 < 문턱 1,000만 ≤ 신용+체크. 75만 + 300만 − (75만 + 500만 × 30%) = 150만
    expect(cardDeduction(40_000_000, { ...card0, credit: 5_000_000, debit: 10_000_000 }, 0).deduction).toBe(1_500_000);
    // 다목: 신용 200만 + 체크 300만 < 문턱. 30만 + 90만 + 400만 − (30만 + 90만 + 500만 × 40%) = 200만
    expect(cardDeduction(40_000_000, { ...card0, credit: 2_000_000, debit: 3_000_000, market: 10_000_000 }, 0).deduction).toBe(2_000_000);
  });

  it('총급여 7천만원 초과면 문화체육사용분을 신용카드와 같게 본다', () => {
    const a = cardDeduction(80_000_000, { ...card0, credit: 20_000_000, culture: 5_000_000 }, 0);
    const b = cardDeduction(80_000_000, { ...card0, credit: 25_000_000 }, 0);
    expect(a.deduction).toBe(b.deduction);
    expect(a.deduction).toBe(750_000);
    // 7천만원 이하면 30%: 2,000만 문턱 몫은 신용에서 다 빠지고 문화체육 500만 × 30% = 150만
    expect(cardDeduction(70_000_000, { ...card0, credit: 17_500_000, culture: 5_000_000 }, 0).deduction).toBe(1_500_000);
  });

  it('기본 한도: 7천만원 이하 300·350·400만원, 초과 250·275·300만원 (자녀등 0·1·2명)', () => {
    const big = { ...card0, debit: 60_000_000 };
    expect([0, 1, 2, 3].map((k) => cardDeduction(70_000_000, big, k).limit)).toEqual([3_000_000, 3_500_000, 4_000_000, 4_000_000]);
    expect([0, 1, 2, 3].map((k) => cardDeduction(70_000_001, big, k).limit)).toEqual([2_500_000, 2_750_000, 3_000_000, 3_000_000]);
    expect(cardDeduction(70_000_000, big, 0).deduction).toBe(3_000_000);
    expect(cardDeduction(150_000_000, big, 0).deduction).toBe(2_500_000);
  });

  it('추가 한도: 7천만원 초과는 전통시장·대중교통 공제분 200만원까지 (문화체육 제외)', () => {
    // 총급여 1억, 체크 6,000만 + 전통시장 1,000만: 1,800만 + 400만 − 문턱 2,500만 × 30% = 1,450만 → 한도 250만 + 추가 min(1,200만, 200만)
    const c = cardDeduction(100_000_000, { ...card0, debit: 60_000_000, market: 10_000_000 }, 0);
    expect(c).toMatchObject({ beforeLimit: 14_500_000, basic: 2_500_000, extraCap: 2_000_000, extra: 2_000_000, deduction: 4_500_000 });
    // 7천만원 이하는 300만원까지, 문화체육 포함
    const d = cardDeduction(40_000_000, { ...card0, debit: 40_000_000, market: 5_000_000, culture: 5_000_000 }, 0);
    expect(d).toMatchObject({ extraCap: 3_000_000, deduction: 6_000_000 });
  });
});

describe('경계값: 근로소득공제·세율·근로소득세액공제', () => {
  it('근로소득공제 구간 경계와 2천만원 한도', () => {
    expect([1_000_000, 5_000_000, 15_000_000, 45_000_000, 100_000_000].map(earnedIncomeDeduction)).toEqual([700_000, 3_500_000, 7_500_000, 12_000_000, 14_750_000]);
    // 1,475만 + (총급여 − 1억) × 2% = 2,000만 → 총급여 3억6,250만
    expect(earnedIncomeDeduction(362_500_000)).toBe(20_000_000);
    expect(earnedIncomeDeduction(1_000_000_000)).toBe(20_000_000);
    // 표의 각 구간 시작 금액이 앞 구간 끝 값과 이어진다
    for (let k = 1; k < EARNED_INCOME_DEDUCTION.length; k++) {
      const p = EARNED_INCOME_DEDUCTION[k - 1];
      const b = EARNED_INCOME_DEDUCTION[k];
      expect(b.base).toBeCloseTo(p.base + (b.from - p.from) * p.rate, 6);
    }
  });

  it('세율표 누진 공제액이 구간마다 이어지고, 10억 초과는 3억8,406만원부터', () => {
    for (let k = 1; k < TAX_BRACKETS.length; k++) {
      const p = TAX_BRACKETS[k - 1];
      const b = TAX_BRACKETS[k];
      expect(b.base, `${b.from}`).toBeCloseTo(p.base + (b.from - p.from) * p.rate, 6);
    }
    expect([14_000_000, 50_000_000, 88_000_000, 150_000_000, 1_000_000_000].map(calculatedTax)).toEqual([840_000, 6_240_000, 15_360_000, 37_060_000, 384_060_000]);
    expect(calculatedTax(1_100_000_000)).toBe(384_060_000 + 45_000_000);
    expect(calculatedTax(-5)).toBe(0);
  });

  it('근로소득세액공제: 산출세액 130만원 경계', () => {
    expect(earnedTaxCredit(1_300_000, 30_000_000)).toBe(715_000);
    expect(earnedTaxCredit(1_300_010, 30_000_000)).toBe(715_003);
    expect(earnedTaxCredit(100_000, 30_000_000)).toBe(55_000);
  });

  it('근로소득세액공제 한도 구간 (3,300만·7천만·1억2천만원)', () => {
    const cases: [number, number][] = [
      [33_000_000, 740_000],
      [33_000_001, 739_999],
      [43_000_000, 660_000],
      [50_000_000, 660_000],
      [70_000_000, 660_000],
      [70_100_000, 610_000],
      [70_320_000, 500_000],
      [120_000_000, 500_000],
      [120_100_000, 450_000],
      [120_600_000, 200_000],
      [300_000_000, 200_000],
    ];
    for (const [s, v] of cases) expect(earnedTaxCreditLimit(s), `${s}`).toBe(v);
    // 한도가 걸리면 한도까지만
    expect(earnedTaxCredit(5_000_000, 120_600_000)).toBe(200_000);
  });
});

describe('경계값: 결정세액·끝수', () => {
  it('세액공제가 산출세액보다 많아도 결정세액은 0 아래로 내려가지 않는다', () => {
    const r = calcYearEnd(input({ totalSalary: 20_000_000, prepaidTax: 100_000, pensionSavings: 6_000_000, irp: 3_000_000 }));
    expect(r.decidedTax).toBe(0);
    expect(r.chosen.unusedCredit).toBeGreaterThan(0);
    expect(r.diffIncomeTax).toBe(-100_000);
  });

  it('차감 금액은 10원 미만을 버린다 (0 쪽으로)', () => {
    expect([trunc10(-3_404_805), trunc10(15), trunc10(-5), trunc10(0)]).toEqual([-3_404_800, 10, 0, 0]);
    expect(Object.is(trunc10(-5), 0)).toBe(true);
  });
});

describe('경계값: 인적공제·세액공제 항목', () => {
  it('부녀자공제는 근로소득금액 3천만원 이하만, 한부모와 겹치면 한부모만', () => {
    // 총급여 41,470,588 → 근로소득공제 11,470,588 → 근로소득금액 30,000,000 (경계 포함)
    const ok = input({ totalSalary: 41_470_588, woman: true });
    expect(personalDeduction(ok, 41_470_588 - earnedIncomeDeduction(41_470_588)).woman).toBe(500_000);
    const over = personalDeduction(input({ woman: true }), 41_470_590 - earnedIncomeDeduction(41_470_590));
    expect(over).toMatchObject({ woman: 0, womanBlockedByIncome: true });
    expect(personalDeduction(input({ woman: true, singleParent: true }), 10_000_000)).toMatchObject({ woman: 0, singleParent: 1_000_000 });
    // 경로우대·장애인은 기본공제 인원까지만
    expect(personalDeduction(input({ spouse: true, elderly: 5, disabled: 1 }), 50_000_000)).toMatchObject({ basic: 3_000_000, elderly: 2_000_000, disabled: 2_000_000 });
  });

  it('자녀세액공제: 1명 25만, 2명 55만, 3명부터 1명당 40만, 출산·입양 30·50·70만', () => {
    expect([0, 1, 2, 3, 4].map((n) => childTaxCredit(n, { first: 0, second: 0, thirdPlus: 0 }).total)).toEqual([0, 250_000, 550_000, 950_000, 1_350_000]);
    expect(childTaxCredit(0, { first: 1, second: 1, thirdPlus: 2 }).birth).toBe(300_000 + 500_000 + 1_400_000);
    // 부양가족보다 많이 적으면 부양가족 수까지만
    expect(calcYearEnd(input({ totalSalary: 50_000_000, dependents: 1, childCreditKids: 3 })).child.kids).toBe(250_000);
  });

  it('연금계좌: 연금저축 600만원, 합계 900만원, 총급여 5,500만원 경계 15%/12%', () => {
    expect(pensionAccountCredit(55_000_000, 8_000_000, 0)).toMatchObject({ base: 6_000_000, rate: 0.15, credit: 900_000, room: 3_000_000 });
    expect(pensionAccountCredit(55_000_001, 6_000_000, 5_000_000)).toMatchObject({ base: 9_000_000, rate: 0.12, credit: 1_080_000, room: 0 });
  });

  it('보험료 각 100만원 한도, 의료비 3% 문턱과 700만원 한도', () => {
    expect(insuranceCredit(2_000_000, 2_000_000)).toBe(120_000 + 150_000);
    // 총급여 5,000만 → 문턱 150만. 일반 100만이 모자라 본인 등 300만에서 50만을 더 뺀다
    expect(medicalCredit(50_000_000, { general: 1_000_000, special: 3_000_000, premature: 0, infertility: 0 })).toMatchObject({ general: 0, special: 2_500_000, credit: 375_000 });
    expect(medicalCredit(50_000_000, { general: 10_000_000, special: 0, premature: 0, infertility: 0 })).toMatchObject({ general: 7_000_000, credit: 1_050_000 });
    expect(medicalCredit(50_000_000, { general: 1_000_000, special: 0, premature: 0, infertility: 0 })).toMatchObject({ credit: 0, toThreshold: 500_000 });
    // 미숙아 20%: 문턱을 다 채운 뒤 남은 금액
    expect(medicalCredit(50_000_000, { general: 0, special: 1_000_000, premature: 1_000_000, infertility: 0 }).credit).toBe(100_000);
  });

  it('교육비 1명당 한도 (초중고 300만, 대학 900만), 본인·장애인 특수교육비는 한도 없음', () => {
    expect(educationCredit({ self: 20_000_000, school: [3_000_000, 5_000_000], college: [9_500_000], disabledSpecial: 1_000_000 })).toEqual({ base: 36_000_000, credit: 5_400_000 });
  });

  it('기부금: 특례는 소득금액까지, 종교단체 외만 있으면 30%, 1천만원 초과분 30%', () => {
    expect(donationCredit(30_000_000, { political: 0, hometown: 0, special: 0, general: 20_000_000, religious: 0 })).toMatchObject({ generalLimit: 9_000_000, general: 9_000_000, credit: 1_350_000, overLimit: 11_000_000 });
    // 특례 1,200만 → 1천만까지 15%, 200만 30% = 210만
    expect(donationCredit(50_000_000, { political: 0, hometown: 0, special: 12_000_000, general: 0, religious: 0 }).credit).toBe(2_100_000);
    expect(donationCredit(10_000_000, { political: 0, hometown: 0, special: 12_000_000, general: 0, religious: 0 })).toMatchObject({ special: 10_000_000, overLimit: 2_000_000 });
  });

  it('정치자금·고향사랑 10만원은 110분의 100, 고향사랑 10~20만원 40%, 2천만원까지', () => {
    const d = (political: number, hometown: number) => donationCredit(50_000_000, { political, hometown, special: 0, general: 0, religious: 0 });
    expect([d(100_000, 100_000).political, d(100_000, 100_000).hometown]).toEqual([90_909, 90_909]);
    expect(d(0, 200_000).hometown).toBe(130_909);
    expect(d(0, 30_000_000).hometown).toBe(d(0, 20_000_000).hometown);
    expect(d(0, 20_000_000).hometown).toBe(3_100_909);
    // 정치자금 10만 초과분이 3천만을 넘으면 그 부분 25%
    expect(d(30_100_000 + 1_000_000, 0).political).toBe(90_909 + 4_500_000 + 250_000);
  });

  it('월세: 총급여 5,500만원 17%, 8천만원까지 15%, 넘으면 0, 1천만원 한도', () => {
    const inc = (s: number) => s - earnedIncomeDeduction(s);
    expect(rentCredit(55_000_000, inc(55_000_000), true, 12_000_000)).toMatchObject({ rate: 0.17, credit: 1_700_000 });
    expect(rentCredit(55_000_001, inc(55_000_001), true, 10_000_000)).toMatchObject({ rate: 0.15, credit: 1_500_000 });
    expect(rentCredit(80_000_001, inc(80_000_001), true, 10_000_000)).toMatchObject({ eligible: false, credit: 0 });
    expect(rentCredit(50_000_000, inc(50_000_000), false, 10_000_000).credit).toBe(0);
  });

  it('주택청약: 총급여 7천만원 이하·무주택, 300만원 × 40%', () => {
    expect(housingSubscriptionDeduction({ totalSalary: 70_000_000, homeless: true, housingSubscription: 5_000_000 })).toBe(1_200_000);
    expect(housingSubscriptionDeduction({ totalSalary: 70_000_001, homeless: true, housingSubscription: 3_000_000 })).toBe(0);
    expect(housingSubscriptionDeduction({ totalSalary: 50_000_000, homeless: false, housingSubscription: 3_000_000 })).toBe(0);
  });
});

describe('보조 기능', () => {
  it('4대보험 어림: 월급 = 총급여 ÷ 12, 국민연금 상한은 1~6월 637만·7~12월 659만', () => {
    // 5,000만: 월 4,166,666 → 연금 기준 4,166,000 × 4.75% = 197,885 → 197,880 × 12
    // 건강 149,791 → 149,790, 장기요양 149,790 × 0.9448/7.19 = 19,683 → 19,680, 고용 37,500
    expect(estimateInsurance(50_000_000)).toEqual({ pension: 2_374_560, health: (149_790 + 19_680) * 12, employment: 450_000 });
    // 1억2천만: 월 1,000만 → 상한 적용 302,570(상반기) / 313,020(하반기)
    expect(estimateInsurance(120_000_000).pension).toBe((302_570 + 313_020) * 6);
    expect(estimateInsurance(0)).toEqual({ pension: 0, health: 0, employment: 0 });
  });

  it('입력 검사: 총급여가 없으면 오류, 인원 초과는 안내', () => {
    expect(validateYearEnd(emptyInput()).some((x) => x.level === 'error')).toBe(true);
    const w = validateYearEnd(input({ totalSalary: 50_000_000, elderly: 2 }));
    expect(w.map((x) => x.level)).toEqual(['warn']);
  });
});
