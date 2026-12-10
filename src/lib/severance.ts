// 퇴직금·퇴직소득세 계산 (순수 함수). 상수와 근거는 src/data/severance2026.ts
//
// 날짜 규칙은 고용노동부 퇴직금 계산기와 같다.
//   - 퇴직일 = 마지막으로 근무한 날의 다음 날
//   - 재직일수 = 퇴직일 − 입사일
//   - 평균임금 기간 = 퇴직일의 3개월 전 같은 날 ~ 퇴직일 전날, 달마다 나눈다
//     (3개월 전 달에 같은 날이 없으면 그 달 말일부터. 단 2월이면 3월 1일부터 — 고용노동부 계산기 동작)
//   - 1일 평균임금은 원 아래 셋째 자리에서 올려 전(0.01원) 단위까지, 퇴직금은 원 단위 반올림
import { CONVERTED_PAY_DEDUCTION, LOCAL_TAX_RATE, SERVICE_YEAR_DEDUCTION, SEVERANCE, TAX_BRACKETS } from '@/data/severance2026';
import type { Bracket } from '@/data/yearEndTax2026';
import { addDays, addMonths, compareYMD, daysBetween, daysInMonth, isLeapYear, type YMD } from './date';

export interface WagePeriod {
  from: YMD;
  to: YMD;
  /** 기간 일수 (양끝 포함) */
  days: number;
  /** 그 달의 날수 (월급을 일할 계산할 때 쓴다) */
  monthDays: number;
}

export interface PeriodWage {
  base: number;
  other: number;
}

export interface SeveranceInput {
  start: YMD;
  /** 퇴직일 = 마지막 근무일 다음 날 */
  retire: YMD;
  /** 평균임금 기간마다 받은 임금 (avgWagePeriods 순서). 짧으면 0으로 본다 */
  wages: PeriodWage[];
  /** 연간 상여금 총액 */
  annualBonus: number;
  /** 연차수당 (고용노동부 예제: 퇴직 전전년도에 생긴 휴가 중 퇴직 전년도에 못 쓴 일수분) */
  annualLeavePay: number;
  /** 1일 통상임금 (모르면 0) */
  ordinaryDaily: number;
}

export interface SeveranceResult {
  eligible: boolean;
  /** 1년이 되는 퇴직일 (마지막 근무일은 이 날의 전날) */
  oneYearRetire: YMD;
  serviceDays: number;
  periods: WagePeriod[];
  totalDays: number;
  /** A: 3개월 임금 총액 */
  wageSum: number;
  /** B: 상여금 가산액 (원 미만 포함) */
  bonusAdd: number;
  /** C: 연차수당 가산액 (원 미만 포함) */
  leaveAdd: number;
  /** (A+B+C) ÷ 총일수, 전 단위 올림 */
  averageDaily: number;
  /** 퇴직금 계산에 쓴 1일 임금 (평균임금과 통상임금 중 큰 쪽) */
  dailyUsed: number;
  usedOrdinary: boolean;
  /** 퇴직금 (1년 미만이면 0) */
  pay: number;
}

const pos = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
/** 10원 미만 버림 (국고금관리법 제47조). yearEndTax.ts에도 있지만 연말정산 모듈 전체가 번들에 딸려 오지 않게 따로 둔다 */
const trunc10 = (n: number) => Math.floor(pos(n) / 10 + 1e-9) * 10;

/** n년 뒤 같은 날 (2월 29일 입사인데 그 해가 평년이면 3월 1일: 민법 제160조제3항으로 2월 28일에 1년이 끝난다) */
export function anniversary(start: YMD, years: number): YMD {
  const y = start.y + years;
  if (start.m === 2 && start.d === 29 && !isLeapYear(y)) return { y, m: 3, d: 1 };
  return { y, m: start.m, d: start.d };
}

/** 재직일수 = 퇴직일 − 입사일 */
export const serviceDays = (start: YMD, retire: YMD) => daysBetween(start, retire);

/** 평균임금 산정 기간 (고용노동부 퇴직금 계산기와 같은 나누기) */
export function avgWagePeriods(retire: YMD): WagePeriod[] {
  const back = addMonths({ y: retire.y, m: retire.m, d: 1 }, -3);
  const dim = daysInMonth(back.y, back.m);
  const start: YMD =
    retire.d <= dim ? { y: back.y, m: back.m, d: retire.d } : back.m === 2 ? { y: back.y, m: 3, d: 1 } : { y: back.y, m: back.m, d: dim };
  const end = addDays(retire, -1);
  const out: WagePeriod[] = [];
  let cur = start;
  while (compareYMD(cur, end) <= 0) {
    const md = daysInMonth(cur.y, cur.m);
    const monthEnd: YMD = { y: cur.y, m: cur.m, d: md };
    const to = compareYMD(monthEnd, end) < 0 ? monthEnd : end;
    out.push({ from: cur, to, days: daysBetween(cur, to) + 1, monthDays: md });
    cur = addDays(to, 1);
  }
  return out;
}

/** 월급(기본급·기타수당)을 기간 일수만큼 나눠 채운다 (고용노동부 예제: 15일이면 2,000,000 × 15/30) */
export function wagesFromMonthly(periods: WagePeriod[], monthlyBase: number, monthlyOther: number): PeriodWage[] {
  return periods.map((p) =>
    p.days === p.monthDays
      ? { base: pos(monthlyBase), other: pos(monthlyOther) }
      : { base: Math.round((pos(monthlyBase) * p.days) / p.monthDays), other: Math.round((pos(monthlyOther) * p.days) / p.monthDays) },
  );
}

/** 원 아래 셋째 자리에서 올림 (전 단위). 0.1+0.2 같은 부동소수 오차로 한 전 올라가지 않게 아주 작은 값을 뺀다 */
const ceilJeon = (n: number) => Math.ceil(n * 100 - 1e-7) / 100;

export function calcSeverance(i: SeveranceInput): SeveranceResult {
  const periods = avgWagePeriods(i.retire);
  const totalDays = periods.reduce((s, p) => s + p.days, 0);
  const wageSum = periods.reduce((s, _, k) => s + pos(i.wages[k]?.base ?? 0) + pos(i.wages[k]?.other ?? 0), 0);
  const bonusAdd = pos(i.annualBonus) * SEVERANCE.annualShare;
  const leaveAdd = pos(i.annualLeavePay) * SEVERANCE.annualShare;
  const averageDaily = totalDays > 0 ? ceilJeon((wageSum + bonusAdd + leaveAdd) / totalDays) : 0;
  const ordinary = pos(i.ordinaryDaily);
  const usedOrdinary = ordinary > averageDaily;
  const dailyUsed = usedOrdinary ? ordinary : averageDaily;
  const days = serviceDays(i.start, i.retire);
  const oneYearRetire = anniversary(i.start, 1);
  const eligible = compareYMD(i.retire, oneYearRetire) >= 0;
  const pay = eligible ? Math.round((dailyUsed * SEVERANCE.daysPerYear * days) / SEVERANCE.yearDays) : 0;
  return { eligible, oneYearRetire, serviceDays: days, periods, totalDays, wageSum, bonusAdd, leaveAdd, averageDaily, dailyUsed, usedOrdinary, pay };
}

// ── 퇴직소득세 ───────────────────────────────────────────────

/** 세법 근속연수: 입사일부터 퇴직일 전날까지, 1년 미만 끝수는 1년 (소득세법 제48조제1항, 시행령 제105조제1항) */
export function taxServiceYears(start: YMD, retire: YMD): number {
  if (compareYMD(retire, start) <= 0) return 0;
  let n = Math.max(0, retire.y - start.y);
  while (n > 0 && compareYMD(anniversary(start, n), retire) > 0) n--;
  return compareYMD(anniversary(start, n), retire) < 0 ? n + 1 : n;
}

/** 근속연수공제 (제48조제1항제1호) */
export function serviceYearDeduction(years: number): number {
  const y = Math.max(0, Math.floor(years));
  const b = SERVICE_YEAR_DEDUCTION.find((x) => y <= x.upTo) ?? SERVICE_YEAR_DEDUCTION[SERVICE_YEAR_DEDUCTION.length - 1];
  return b.base + b.perYear * (y - b.from);
}

function progressive(amount: number, brackets: readonly Bracket[]): number {
  const a = pos(amount);
  const b = brackets.find((x) => a <= x.upTo) ?? brackets[brackets.length - 1];
  return Math.floor(b.base + (a - b.from) * b.rate + 1e-6);
}

/** 환산급여공제 (제48조제1항제2호) */
export const convertedPayDeduction = (converted: number) => Math.min(progressive(converted, CONVERTED_PAY_DEDUCTION), Math.floor(pos(converted)));

/** 기본세율 (제55조제1항) */
export const basicRateTax = (base: number) => progressive(Math.floor(pos(base)), TAX_BRACKETS);

export interface RetirementTaxResult {
  years: number;
  income: number;
  serviceDeduction: number;
  converted: number;
  convertedDeduction: number;
  taxBase: number;
  convertedTax: number;
  /** 퇴직소득 산출세액 (원 미만 버림) */
  calculatedTax: number;
  /** 원천징수 소득세 (10원 미만 버림, 국고금관리법 제47조) */
  incomeTax: number;
  /** 지방소득세 = 소득세의 10% (10원 미만 버림) */
  localTax: number;
  net: number;
}

/** 퇴직소득세 (비과세 퇴직소득·중간정산·이연 세액이 없는 경우) */
export function retirementTax(pay: number, years: number): RetirementTaxResult {
  const income = Math.floor(pos(pay));
  const y = Math.max(1, Math.floor(years));
  // 제48조제2항: 퇴직소득금액이 근속연수공제보다 적으면 그 금액만큼만
  const serviceDeduction = Math.min(serviceYearDeduction(y), income);
  const converted = Math.floor(((income - serviceDeduction) * 12) / y);
  const convertedDeduction = convertedPayDeduction(converted);
  const taxBase = converted - convertedDeduction;
  const convertedTax = basicRateTax(taxBase);
  const calculatedTax = Math.floor((convertedTax * y) / 12 + 1e-6);
  const incomeTax = trunc10(calculatedTax);
  const localTax = trunc10(incomeTax * LOCAL_TAX_RATE);
  return { years: y, income, serviceDeduction, converted, convertedDeduction, taxBase, convertedTax, calculatedTax, incomeTax, localTax, net: income - incomeTax - localTax };
}
