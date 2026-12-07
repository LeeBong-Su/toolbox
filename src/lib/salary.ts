// 연봉 실수령액: 4대보험(근로자 부담분) + 근로소득 간이세액표 원천징수 + 지방소득세
// 금액은 10원 미만 절사 (국고금관리법·간이세액표 단위). 연말정산 결과와는 다를 수 있다.
import { AT_10000, TABLE_ROWS, TABLE_SOURCE } from '@/data/incomeTaxTable2026';

export interface InsuranceRates {
  /** 국민연금 근로자 부담률 (0.0475 = 4.75%) */
  pension: number;
  /** 국민연금 기준소득월액 하한·상한 (원) */
  pensionMin: number;
  pensionMax: number;
  /** 건강보험 근로자 부담률 */
  health: number;
  /** 장기요양보험료율 (소득 대비, 노사 합계. 0.009448 = 0.9448%) */
  careOfIncome: number;
  /** 건강보험료율 (노사 합계) — 장기요양 = 건강보험료 × 장기요양률 ÷ 건강보험료율 */
  healthTotal: number;
  /** 고용보험(실업급여) 근로자 부담률 */
  employment: number;
}

/**
 * 2026년 요율 (근거)
 * - 국민연금 9.5% (연금개혁, 2026.1~), 기준소득월액 41만~659만원 (2026.7~2027.6, 보건복지부)
 * - 건강보험 7.19% (2026년, 건강보험정책심의위원회), 장기요양 0.9448% (건강보험료의 13.14%)
 * - 고용보험 실업급여 1.8% (근로자 0.9%)
 */
export const RATES_2026: InsuranceRates = {
  pension: 0.0475,
  pensionMin: 410_000,
  pensionMax: 6_590_000,
  health: 0.03595,
  careOfIncome: 0.009448,
  healthTotal: 0.0719,
  employment: 0.009,
};
export { TABLE_SOURCE };

const floor10 = (n: number) => Math.floor(n / 10 + 1e-9) * 10;

/** 공제대상가족 1~11명 간이세액표 세액 (자녀 공제 전) */
function tableTax(monthly: number, family: number): number {
  const f = Math.min(Math.max(family, 1), 11) - 1;
  if (monthly < 770_000) return 0;
  if (monthly < 10_000_000) {
    const k = Math.floor(monthly / 1000);
    // 구간 폭이 5·10·20천원으로 일정하지 않아 이진 탐색
    let lo = 0;
    let hi = TABLE_ROWS.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (TABLE_ROWS[mid][0] <= k) lo = mid;
      else hi = mid - 1;
    }
    return TABLE_ROWS[lo][2 + f];
  }
  const t = AT_10000[f];
  const over = (base: number) => monthly - base;
  let tax: number;
  if (monthly === 10_000_000) tax = t;
  else if (monthly <= 14_000_000) tax = t + over(10_000_000) * 0.98 * 0.35 + 25_000;
  else if (monthly <= 28_000_000) tax = t + 1_397_000 + over(14_000_000) * 0.98 * 0.38;
  else if (monthly <= 30_000_000) tax = t + 6_610_600 + over(28_000_000) * 0.98 * 0.4;
  else if (monthly <= 45_000_000) tax = t + 7_394_600 + over(30_000_000) * 0.4;
  else if (monthly <= 87_000_000) tax = t + 13_394_600 + over(45_000_000) * 0.42;
  else tax = t + 31_034_600 + over(87_000_000) * 0.45;
  return floor10(tax);
}

/** 8세 이상 20세 이하 자녀 공제액 (별표 2 주 3, 2026. 2. 27. 개정) */
export function childDeduction(children: number): number {
  if (children <= 0) return 0;
  if (children === 1) return 20_830;
  return 45_830 + (children - 2) * 33_330;
}

/**
 * 간이세액표에 따른 월 원천징수 소득세
 * @param monthly 비과세·학자금을 뺀 월급여 (원)
 * @param family 공제대상가족 수 (본인·배우자·자녀 포함)
 * @param children 그중 8세 이상 20세 이하 자녀 수
 * @param ratio 원천징수 비율 80·100·120 (%)
 */
export function withholdingTax(monthly: number, family: number, children = 0, ratio: 80 | 100 | 120 = 100): number {
  let tax: number;
  if (family <= 11) tax = tableTax(monthly, family);
  else {
    // 주 4: 11명 세액 − (10명 세액 − 11명 세액) × 11명 초과 인원
    const t11 = tableTax(monthly, 11);
    tax = t11 - (tableTax(monthly, 10) - t11) * (family - 11);
  }
  tax = Math.max(0, tax - childDeduction(children));
  return floor10((tax * ratio) / 100);
}

export interface SalaryInput {
  /** 연봉 (원) */
  annual: number;
  /** 퇴직금이 연봉에 포함된 계약이면 13으로 나눈다 */
  includesSeverance?: boolean;
  /** 월 비과세 (식대 등, 원) */
  nonTaxable: number;
  family: number;
  children: number;
  ratio?: 80 | 100 | 120;
  rates?: InsuranceRates;
}

export interface SalaryResult {
  /** 월 지급액 (비과세 포함) */
  monthlyGross: number;
  /** 보험료·세금 기준 월급여 (비과세 제외) */
  monthlyTaxable: number;
  pension: number;
  health: number;
  care: number;
  employment: number;
  incomeTax: number;
  localTax: number;
  totalDeduction: number;
  monthlyNet: number;
  annualNet: number;
}

export function calcSalary(i: SalaryInput): SalaryResult {
  const r = i.rates ?? RATES_2026;
  const monthlyGross = Math.floor(i.annual / (i.includesSeverance ? 13 : 12));
  const monthlyTaxable = Math.max(0, monthlyGross - Math.max(0, i.nonTaxable));
  // 국민연금: 기준소득월액은 천원 미만 절사, 상·하한 적용 (소득이 없으면 0)
  const pensionBase = monthlyTaxable > 0 ? Math.min(Math.max(Math.floor(monthlyTaxable / 1000) * 1000, r.pensionMin), r.pensionMax) : 0;
  const pension = floor10(pensionBase * r.pension);
  const health = floor10(monthlyTaxable * r.health);
  const care = floor10((health * r.careOfIncome) / r.healthTotal);
  const employment = floor10(monthlyTaxable * r.employment);
  const incomeTax = withholdingTax(monthlyTaxable, i.family, i.children, i.ratio ?? 100);
  const localTax = floor10(incomeTax * 0.1);
  const totalDeduction = pension + health + care + employment + incomeTax + localTax;
  const monthlyNet = monthlyGross - totalDeduction;
  return { monthlyGross, monthlyTaxable, pension, health, care, employment, incomeTax, localTax, totalDeduction, monthlyNet, annualNet: monthlyNet * 12 };
}

export function validateSalary(i: SalaryInput): string | null {
  if (!Number.isFinite(i.annual) || i.annual <= 0) return '연봉을 입력해 주세요';
  if (i.annual > 10_000_000_000) return '연봉이 너무 커요';
  if (!Number.isInteger(i.family) || i.family < 1 || i.family > 20) return '공제대상가족은 본인 포함 1~20명이에요';
  if (!Number.isInteger(i.children) || i.children < 0 || i.children > i.family - 1) return '자녀 수는 공제대상가족에서 본인을 뺀 수보다 클 수 없어요';
  return null;
}
