// 연말정산 환급 계산기 (2026년 귀속, 근로소득만 있는 거주자 기준)
// 결정세액 − 기납부세액 = 환급(−) 또는 추가 납부(+). 지방소득세는 소득세의 10%.
// 모든 요율·한도는 src/data/yearEndTax2026.ts에 조문과 함께 있다. 여기서는 계산 순서만 다룬다.
//
// 계산 순서 (소득세법 제14조의 흐름)
//   총급여 − 근로소득공제 = 근로소득금액
//   근로소득금액 − 인적공제 − 연금보험료공제 − 특별소득공제 − 조특법 소득공제(청약·카드) = 과세표준
//   과세표준 × 세율 = 산출세액
//   산출세액 − 세액공제(근로소득·자녀·연금계좌·특별(또는 표준)·월세·정치자금·고향사랑) = 결정세액 (0 미만이면 0)
// 금액은 원 단위로 버림하고, 차감 납부·환급액은 10원 미만을 버린다 (국고금관리법 제47조).
import {
  CARD,
  CHILD_CREDIT,
  DEDUCTION_TOTAL_LIMIT,
  DONATION,
  EARNED_INCOME_DEDUCTION,
  EARNED_INCOME_DEDUCTION_CAP,
  EARNED_TAX_CREDIT,
  EDUCATION,
  HOMETOWN,
  HOUSING_SUBSCRIPTION,
  INSURANCE_PREMIUM,
  LOCAL_TAX_RATE,
  MEDICAL,
  PENSION_ACCOUNT,
  PENSION_BOUNDS_FIRST_HALF,
  PERSONAL,
  POLITICAL,
  RENT,
  STANDARD_CREDIT,
  TAX_BRACKETS,
  type Bracket,
} from '@/data/yearEndTax2026';
import { RATES_2026 } from '@/lib/salary';

// ── 입력 ─────────────────────────────────────────────────────

export interface CardUse {
  /** 신용카드 (전통시장·대중교통·문화체육 사용분 제외) */
  credit: number;
  /** 체크카드·현금영수증·선불 등 직불카드등 (전통시장·대중교통·문화체육 사용분 제외) */
  debit: number;
  /** 전통시장 (결제수단 무관) */
  market: number;
  /** 대중교통 (결제수단 무관) */
  transit: number;
  /** 도서·신문·공연·박물관·미술관·영화·수영장·체력단련장. 총급여 7천만원 초과면 신용카드로 본다 */
  culture: number;
}

export interface YearEndInput {
  /** 총급여 (비과세 제외, 원) */
  totalSalary: number;
  /** 기납부 소득세 (지방소득세 제외) */
  prepaidTax: number;
  /** 국민연금 본인 부담분 (연금보험료공제) */
  pension: number;
  /** 건강보험 + 장기요양보험 본인 부담분 (특별소득공제) */
  health: number;
  /** 고용보험 본인 부담분 (특별소득공제) */
  employment: number;

  /** 배우자 기본공제 */
  spouse: boolean;
  /** 본인·배우자를 뺀 기본공제대상 부양가족 수 */
  dependents: number;
  /** 기본공제대상자 중 70세 이상 (본인·배우자 포함) */
  elderly: number;
  /** 기본공제대상자 중 장애인 (본인·배우자 포함) */
  disabled: number;
  /** 부녀자공제 요건에 해당 (여성으로 배우자가 있거나, 배우자 없이 부양가족이 있는 세대주) */
  woman: boolean;
  /** 한부모공제 요건에 해당 (배우자 없이 기본공제대상 직계비속·입양자가 있음) */
  singleParent: boolean;

  /** 자녀세액공제 대상 자녀·손자녀 수 (2026년: 2016년 이전 출생, 기본공제대상) */
  childCreditKids: number;
  /** 2026년에 출산·입양 신고한 자녀: 첫째·둘째·셋째 이상 */
  births: { first: number; second: number; thirdPlus: number };
  /** 카드 공제 한도용 자녀등 수 (20세 이하 직계비속, 다른 사람이 기본공제를 받지 않음) */
  cardKids: number;

  card: CardUse;

  /** 무주택 세대주(청약은 세대주의 배우자 포함) */
  homeless: boolean;
  /** 주택청약종합저축 납입액 */
  housingSubscription: number;
  /** 월세 지급액 */
  rent: number;

  /** 연금저축 납입액 */
  pensionSavings: number;
  /** 퇴직연금(IRP 등) 납입액 */
  irp: number;

  /** 보장성 보험료 */
  insurancePremium: number;
  /** 장애인전용 보장성 보험료 */
  disabledInsurancePremium: number;

  medical: {
    /** 그 밖의 부양가족 의료비 (연 700만원 한도) */
    general: number;
    /** 본인·6세 이하·65세 이상·장애인·중증질환자 등 (한도 없음) */
    special: number;
    /** 미숙아·선천성이상아 (20%) */
    premature: number;
    /** 난임시술 (30%) */
    infertility: number;
  };

  education: {
    /** 본인 (한도 없음) */
    self: number;
    /** 취학 전 아동·초중고생 1명씩 (각 300만원 한도) */
    school: number[];
    /** 대학생 1명씩 (각 900만원 한도) */
    college: number[];
    /** 장애인 특수교육비 (한도 없음) */
    disabledSpecial: number;
  };

  donation: {
    /** 정치자금기부금 */
    political: number;
    /** 고향사랑기부금 (2천만원까지) */
    hometown: number;
    /** 특례기부금 (국가·지자체, 재해 구호 등) */
    special: number;
    /** 일반기부금 (종교단체 외) */
    general: number;
    /** 일반기부금 (종교단체) */
    religious: number;
  };
}

export function emptyInput(): YearEndInput {
  return {
    totalSalary: 0,
    prepaidTax: 0,
    pension: 0,
    health: 0,
    employment: 0,
    spouse: false,
    dependents: 0,
    elderly: 0,
    disabled: 0,
    woman: false,
    singleParent: false,
    childCreditKids: 0,
    births: { first: 0, second: 0, thirdPlus: 0 },
    cardKids: 0,
    card: { credit: 0, debit: 0, market: 0, transit: 0, culture: 0 },
    homeless: false,
    housingSubscription: 0,
    rent: 0,
    pensionSavings: 0,
    irp: 0,
    insurancePremium: 0,
    disabledInsurancePremium: 0,
    medical: { general: 0, special: 0, premature: 0, infertility: 0 },
    education: { self: 0, school: [], college: [], disabledSpecial: 0 },
    donation: { political: 0, hometown: 0, special: 0, general: 0, religious: 0 },
  };
}

// ── 공통 ─────────────────────────────────────────────────────

const won = (n: number) => Math.floor(n + 1e-6);
const pos = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
/** 10원 미만 버림 (0 쪽으로). −0은 0으로 */
export const trunc10 = (n: number) => {
  const v = Math.sign(n) * Math.floor(Math.abs(n) / 10 + 1e-9) * 10;
  return v === 0 ? 0 : v;
};

function progressive(amount: number, brackets: readonly Bracket[]): number {
  const a = pos(amount);
  const b = brackets.find((x) => a <= x.upTo) ?? brackets[brackets.length - 1];
  return won(b.base + (a - b.from) * b.rate);
}

// ── 단계별 계산 ──────────────────────────────────────────────

/** 근로소득공제 (소득세법 제47조) */
export function earnedIncomeDeduction(totalSalary: number): number {
  const s = pos(totalSalary);
  return Math.min(progressive(s, EARNED_INCOME_DEDUCTION), EARNED_INCOME_DEDUCTION_CAP, s);
}

/** 종합소득산출세액 (소득세법 제55조) */
export function calculatedTax(taxBase: number): number {
  return progressive(Math.floor(pos(taxBase)), TAX_BRACKETS);
}

/** 근로소득세액공제 한도 (소득세법 제59조제2항) */
export function earnedTaxCreditLimit(totalSalary: number): number {
  const s = pos(totalSalary);
  const t = EARNED_TAX_CREDIT.limits.find((x) => s <= x.upTo) ?? EARNED_TAX_CREDIT.limits[EARNED_TAX_CREDIT.limits.length - 1];
  return won(Math.max(t.start - (s - t.from) * t.slope, t.floor));
}

/** 근로소득세액공제 (소득세법 제59조) */
export function earnedTaxCredit(tax: number, totalSalary: number): number {
  const t = pos(tax);
  const c = EARNED_TAX_CREDIT;
  const raw = t <= c.pivot ? t * c.lowRate : c.highBase + (t - c.pivot) * c.highRate;
  return Math.min(won(raw), earnedTaxCreditLimit(totalSalary));
}

export interface PersonalResult {
  basic: number;
  elderly: number;
  disabled: number;
  woman: number;
  singleParent: number;
  total: number;
  /** 부녀자공제 요건 중 소득금액 3천만원 이하를 넘어서 뺐는지 */
  womanBlockedByIncome: boolean;
}

/** 인적공제 (소득세법 제50조·제51조) */
export function personalDeduction(i: YearEndInput, earnedIncome: number): PersonalResult {
  const people = 1 + (i.spouse ? 1 : 0) + Math.floor(pos(i.dependents));
  const basic = people * PERSONAL.basicPerPerson;
  const elderly = Math.min(Math.floor(pos(i.elderly)), people) * PERSONAL.elderly;
  const disabled = Math.min(Math.floor(pos(i.disabled)), people) * PERSONAL.disabled;
  // 제51조제1항 단서: 부녀자(제3호)와 한부모(제6호)에 모두 해당하면 한부모만
  const singleParent = i.singleParent ? PERSONAL.singleParent : 0;
  const womanBlockedByIncome = i.woman && !i.singleParent && earnedIncome > PERSONAL.womanIncomeLimit;
  const woman = i.woman && !i.singleParent && !womanBlockedByIncome ? PERSONAL.woman : 0;
  return { basic, elderly, disabled, woman, singleParent, total: basic + elderly + disabled + woman + singleParent, womanBlockedByIncome };
}

/** 주택청약종합저축 소득공제 (조특법 제87조제2항) */
export function housingSubscriptionDeduction(i: Pick<YearEndInput, 'totalSalary' | 'homeless' | 'housingSubscription'>): number {
  if (!i.homeless || i.totalSalary > HOUSING_SUBSCRIPTION.salaryLimit) return 0;
  return won(Math.min(pos(i.housingSubscription), HOUSING_SUBSCRIPTION.paymentCap) * HOUSING_SUBSCRIPTION.rate);
}

export interface CardResult {
  /** 사용액 합계 */
  total: number;
  /** 최저사용금액 (총급여의 25%) */
  minUse: number;
  /** 문턱까지 남은 사용액 (넘었으면 0) */
  toThreshold: number;
  /** 공제율을 곱한 금액 합계 (제2항제1~5호) */
  gross: number;
  /** 최저사용금액 몫으로 빼는 금액 (제2항제6호) */
  minUseDeduct: number;
  /** 한도 적용 전 공제액 */
  beforeLimit: number;
  /** 기본 한도 (제10항) */
  limit: number;
  /** 기본 한도 안의 공제액 */
  basic: number;
  /** 추가 공제 한도 대상 금액 (전통시장·대중교통(·문화체육) 공제분, 연 200·300만원 한도) */
  extraCap: number;
  /** 추가 공제액 (제11항) */
  extra: number;
  /** 최종 공제액 */
  deduction: number;
  /** 한도를 넘어 공제받지 못한 금액 */
  overLimit: number;
}

/** 신용카드 등 사용금액 소득공제 (조특법 제126조의2) */
export function cardDeduction(totalSalary: number, use: CardUse, cardKids: number): CardResult {
  const low = pos(totalSalary) <= CARD.salarySplit;
  const r = CARD.rates;
  const market = pos(use.market);
  const transit = pos(use.transit);
  // 총급여 7천만원 초과면 문화체육사용분 구분이 없다. 화면에서 체크카드 결제분은 체크 칸에 넣게 안내하고, 남은 금액은 신용카드로 본다
  const culture = low ? pos(use.culture) : 0;
  const credit = pos(use.credit) + (low ? 0 : pos(use.culture));
  const debit = pos(use.debit);
  const total = credit + debit + market + transit + culture;
  const minUse = won(pos(totalSalary) * CARD.minUseRate);
  const toThreshold = Math.max(0, minUse - total);
  const kids = Math.floor(pos(cardKids));
  const limit = kids >= 2 ? CARD.limitWithChildren[low ? 'low' : 'high'].twoOrMore : kids === 1 ? CARD.limitWithChildren[low ? 'low' : 'high'].one : CARD.limit[low ? 'low' : 'high'];
  const zero = { total, minUse, toThreshold, gross: 0, minUseDeduct: 0, beforeLimit: 0, limit, basic: 0, extraCap: 0, extra: 0, deduction: 0, overLimit: 0 };
  // 제1항: 연간 합계가 최저사용금액을 넘어야 한다
  if (total <= minUse) return zero;

  const marketD = market * r.market;
  const transitD = transit * r.transit;
  const cultureD = culture * r.culture;
  const gross = marketD + transitD + cultureD + debit * r.debit + credit * r.credit;
  // 제6호: 최저사용금액을 신용카드 → 직불·문화체육 → 전통시장·대중교통 순서로 채운다
  let minUseDeduct: number;
  if (minUse <= credit) minUseDeduct = minUse * r.credit;
  else if (minUse <= credit + debit + culture) minUseDeduct = credit * r.credit + (minUse - credit) * r.debit;
  else minUseDeduct = credit * r.credit + (debit + culture) * r.debit + (minUse - credit - debit - culture) * r.market;
  const beforeLimit = won(Math.max(0, gross - minUseDeduct));
  const basic = Math.min(beforeLimit, limit);
  const over = beforeLimit - basic;
  // 제11항: 한도 초과액과 (전통시장분 + 대중교통분 (+ 7천만원 이하는 문화체육분)) 중 작은 금액. 추가분 한도 200·300만원
  const extraCap = won(Math.min(marketD + transitD + (low ? cultureD : 0), CARD.extraLimit[low ? 'low' : 'high']));
  const extra = Math.min(over, extraCap);
  return { total, minUse, toThreshold, gross: won(gross), minUseDeduct: won(minUseDeduct), beforeLimit, limit, basic, extraCap, extra, deduction: basic + extra, overLimit: over - extra };
}

/** 자녀세액공제 (소득세법 제59조의2, 2026년 과세기간분) */
export function childTaxCredit(kids: number, births: YearEndInput['births']): { kids: number; birth: number; total: number } {
  const n = Math.floor(pos(kids));
  const c = CHILD_CREDIT;
  const k = n === 0 ? 0 : n === 1 ? c.one : c.two + (n - 2) * c.perExtra;
  const birth = Math.floor(pos(births.first)) * c.birth.first + Math.floor(pos(births.second)) * c.birth.second + Math.floor(pos(births.thirdPlus)) * c.birth.thirdPlus;
  return { kids: k, birth, total: k + birth };
}

/** 연금계좌세액공제 (소득세법 제59조의3) */
export function pensionAccountCredit(totalSalary: number, savings: number, irp: number): { base: number; rate: number; credit: number; room: number } {
  const p = PENSION_ACCOUNT;
  const base = Math.min(Math.min(pos(savings), p.savingsCap) + pos(irp), p.totalCap);
  const rate = pos(totalSalary) <= p.highRateSalaryLimit ? p.highRate : p.lowRate;
  // room: 900만원 한도까지 더 넣을 수 있는 금액 (연금저축만으로는 600만원까지)
  return { base, rate, credit: won(base * rate), room: p.totalCap - base };
}

/** 보장성 보험료 세액공제 (소득세법 제59조의4제1항) */
export function insuranceCredit(general: number, disabled: number): number {
  const p = INSURANCE_PREMIUM;
  return won(Math.min(pos(general), p.cap) * p.rate + Math.min(pos(disabled), p.cap) * p.disabledRate);
}

export interface MedicalResult {
  threshold: number;
  general: number;
  special: number;
  premature: number;
  infertility: number;
  credit: number;
  /** 3% 문턱까지 남은 의료비 (넘었으면 0) */
  toThreshold: number;
}

/** 의료비 세액공제 (소득세법 제59조의4제2항) */
export function medicalCredit(totalSalary: number, m: YearEndInput['medical']): MedicalResult {
  const threshold = won(pos(totalSalary) * MEDICAL.thresholdRate);
  const g = pos(m.general);
  const s = pos(m.special);
  const p = pos(m.premature);
  const f = pos(m.infertility);
  // 제1호: 일반 의료비 − 3%, 700만원 한도. 모자란 문턱은 제2호 → 제3호 → 제4호 순으로 뺀다
  const general = Math.min(Math.max(g - threshold, 0), MEDICAL.generalCap);
  let short = Math.max(threshold - g, 0);
  const special = Math.max(s - short, 0);
  short = Math.max(short - s, 0);
  const premature = Math.max(p - short, 0);
  short = Math.max(short - p, 0);
  const infertility = Math.max(f - short, 0);
  const credit = won((general + special) * MEDICAL.rate + premature * MEDICAL.prematureRate + infertility * MEDICAL.infertilityRate);
  return { threshold, general, special, premature, infertility, credit, toThreshold: Math.max(threshold - (g + s + p + f), 0) };
}

/** 교육비 세액공제 (소득세법 제59조의4제3항) */
export function educationCredit(e: YearEndInput['education']): { base: number; credit: number } {
  const base = pos(e.self) + e.school.reduce((a, x) => a + Math.min(pos(x), EDUCATION.schoolCap), 0) + e.college.reduce((a, x) => a + Math.min(pos(x), EDUCATION.collegeCap), 0) + pos(e.disabledSpecial);
  return { base, credit: won(base * EDUCATION.rate) };
}

export interface DonationResult {
  /** 공제 대상 특례기부금 */
  special: number;
  /** 일반기부금 한도 */
  generalLimit: number;
  /** 공제 대상 일반기부금 */
  general: number;
  /** 한도를 넘어 이번에 공제받지 못한 기부금 (이월 대상) */
  overLimit: number;
  /** 특례·일반 기부금 세액공제 (특별세액공제에 속함) */
  credit: number;
  /** 정치자금기부금 세액공제 (조특법 제76조) */
  political: number;
  /** 고향사랑기부금 세액공제 (조특법 제58조) */
  hometown: number;
}

/** 기부금 세액공제. income은 종합소득금액(근로소득금액) */
export function donationCredit(income: number, d: YearEndInput['donation']): DonationResult {
  const S = pos(income);
  const special = Math.min(pos(d.special), S);
  const L = S - special;
  const nonRel = pos(d.general);
  const rel = pos(d.religious);
  const generalLimit = won(rel > 0 ? L * DONATION.religiousBaseRate + Math.min(L * DONATION.religiousNonReligiousRate, nonRel) : L * DONATION.generalLimitRate);
  const general = Math.min(nonRel + rel, generalLimit);
  const base = special + general;
  const credit = won(Math.min(base, DONATION.highFrom) * DONATION.rate + Math.max(base - DONATION.highFrom, 0) * DONATION.highRate);
  const overLimit = pos(d.special) - special + (nonRel + rel - general);

  const p = pos(d.political);
  const pOver = Math.max(p - POLITICAL.full, 0);
  const political = won((Math.min(p, POLITICAL.full) * 100) / 110 + Math.min(pOver, POLITICAL.highFrom) * POLITICAL.rate + Math.max(pOver - POLITICAL.highFrom, 0) * POLITICAL.highRate);

  const h = Math.min(pos(d.hometown), HOMETOWN.max);
  const hometown = won((Math.min(h, HOMETOWN.full) * 100) / 110 + Math.min(Math.max(h - HOMETOWN.full, 0), HOMETOWN.midTo - HOMETOWN.full) * HOMETOWN.midRate + Math.max(h - HOMETOWN.midTo, 0) * HOMETOWN.rate);
  return { special, generalLimit, general, overLimit, credit, political, hometown };
}

/** 월세 세액공제 (조특법 제95조의2제1항). 근로소득만 있다고 보고 종합소득금액 = 근로소득금액 */
export function rentCredit(totalSalary: number, income: number, homeless: boolean, rent: number): { rate: number; credit: number; eligible: boolean } {
  const eligible = homeless && totalSalary <= RENT.salaryLimit && income <= RENT.incomeLimit;
  if (!eligible) return { rate: 0, credit: 0, eligible };
  const rate = totalSalary <= RENT.highRateSalaryLimit && income <= RENT.highRateIncomeLimit ? RENT.highRate : RENT.rate;
  return { rate, credit: won(Math.min(pos(rent), RENT.cap) * rate), eligible };
}

// ── 전체 계산 ────────────────────────────────────────────────

export interface Scenario {
  /** 'itemized': 특별소득공제·특별세액공제·월세 / 'standard': 표준세액공제 13만원 */
  kind: 'itemized' | 'standard';
  specialIncomeDeduction: number;
  taxBase: number;
  calculatedTax: number;
  earnedTaxCredit: number;
  childCredit: number;
  pensionCredit: number;
  insuranceCredit: number;
  medicalCredit: number;
  educationCredit: number;
  donationCredit: number;
  rentCredit: number;
  standardCredit: number;
  politicalCredit: number;
  hometownCredit: number;
  totalCredit: number;
  /** 세액공제가 산출세액보다 많아 쓰이지 못한 금액 */
  unusedCredit: number;
  decidedTax: number;
}

export interface YearEndResult {
  totalSalary: number;
  earnedDeduction: number;
  earnedIncome: number;
  personal: PersonalResult;
  pensionDeduction: number;
  housingDeduction: number;
  card: CardResult;
  /** 종합한도(2,500만원)로 깎인 금액 */
  overTotalLimit: number;
  child: ReturnType<typeof childTaxCredit>;
  pensionAccount: ReturnType<typeof pensionAccountCredit>;
  medical: MedicalResult;
  education: ReturnType<typeof educationCredit>;
  donation: DonationResult;
  rent: ReturnType<typeof rentCredit>;
  itemized: Scenario;
  standard: Scenario;
  chosen: Scenario;
  /** 결정세액 (소득세) */
  decidedTax: number;
  prepaidTax: number;
  /** 차감징수세액 (소득세). 음수면 환급 */
  diffIncomeTax: number;
  localDecided: number;
  localPrepaid: number;
  /** 차감 지방소득세. 음수면 환급 */
  diffLocalTax: number;
  /** 소득세 + 지방소득세. 음수면 환급 */
  diffTotal: number;
}

export function calcYearEnd(i: YearEndInput): YearEndResult {
  const totalSalary = Math.floor(pos(i.totalSalary));
  const earnedDeduction = earnedIncomeDeduction(totalSalary);
  const earnedIncome = totalSalary - earnedDeduction;
  const personal = personalDeduction(i, earnedIncome);
  const pensionDeduction = Math.floor(pos(i.pension));
  const housingRaw = housingSubscriptionDeduction({ ...i, totalSalary });
  const card = cardDeduction(totalSalary, i.card, i.cardKids);
  // 조특법 제132조의2: 청약 + 카드 (주택자금 등은 2차) 합계 2,500만원 한도
  const restrictTotal = housingRaw + card.deduction;
  const overTotalLimit = Math.max(restrictTotal - DEDUCTION_TOTAL_LIMIT, 0);
  const restrictDeduction = restrictTotal - overTotalLimit;

  // 자녀세액공제 자녀는 기본공제대상자여야 한다 (제59조의2제1항) → 부양가족 수를 넘지 않게
  const child = childTaxCredit(Math.min(Math.floor(pos(i.childCreditKids)), Math.floor(pos(i.dependents))), i.births);
  const pensionAccount = pensionAccountCredit(totalSalary, i.pensionSavings, i.irp);
  const insurance = insuranceCredit(i.insurancePremium, i.disabledInsurancePremium);
  const medical = medicalCredit(totalSalary, i.medical);
  const education = educationCredit(i.education);
  const donation = donationCredit(earnedIncome, i.donation);
  const rent = rentCredit(totalSalary, earnedIncome, i.homeless, i.rent);

  const scenario = (kind: Scenario['kind']): Scenario => {
    const itemized = kind === 'itemized';
    const specialIncomeDeduction = itemized ? Math.floor(pos(i.health) + pos(i.employment)) : 0;
    const taxBase = Math.max(0, earnedIncome - personal.total - pensionDeduction - specialIncomeDeduction - restrictDeduction);
    const tax = calculatedTax(taxBase);
    const parts = {
      earnedTaxCredit: earnedTaxCredit(tax, totalSalary),
      childCredit: child.total,
      pensionCredit: pensionAccount.credit,
      insuranceCredit: itemized ? insurance : 0,
      medicalCredit: itemized ? medical.credit : 0,
      educationCredit: itemized ? education.credit : 0,
      donationCredit: itemized ? donation.credit : 0,
      rentCredit: itemized ? rent.credit : 0,
      standardCredit: itemized ? 0 : STANDARD_CREDIT,
      politicalCredit: donation.political,
      hometownCredit: donation.hometown,
    };
    const totalCredit = Object.values(parts).reduce((a, b) => a + b, 0);
    // 소득세법 제61조: 세액공제가 산출세액을 넘으면 넘는 금액은 없는 것으로 본다 → 결정세액은 0 미만이 되지 않는다
    const decidedTax = Math.max(0, tax - totalCredit);
    return { kind, specialIncomeDeduction, taxBase, calculatedTax: tax, ...parts, totalCredit, unusedCredit: Math.max(0, totalCredit - tax), decidedTax };
  };
  const itemized = scenario('itemized');
  const standard = scenario('standard');
  // 결정세액이 더 적은 쪽. 같으면 특별공제 쪽
  const chosen = standard.decidedTax < itemized.decidedTax ? standard : itemized;

  const decidedTax = chosen.decidedTax;
  const prepaidTax = Math.floor(pos(i.prepaidTax));
  const diffIncomeTax = trunc10(decidedTax - prepaidTax);
  const localDecided = won(decidedTax * LOCAL_TAX_RATE);
  const localPrepaid = won(prepaidTax * LOCAL_TAX_RATE);
  const diffLocalTax = trunc10(localDecided - localPrepaid);
  return {
    totalSalary,
    earnedDeduction,
    earnedIncome,
    personal,
    pensionDeduction,
    housingDeduction: housingRaw,
    card,
    overTotalLimit,
    child,
    pensionAccount,
    medical,
    education,
    donation,
    rent,
    itemized,
    standard,
    chosen,
    decidedTax,
    prepaidTax,
    diffIncomeTax,
    localDecided,
    localPrepaid,
    diffLocalTax,
    diffTotal: diffIncomeTax + diffLocalTax,
  };
}

// ── 보조: 4대보험·기납부세액 추정 ─────────────────────────────

/**
 * 총급여로 4대보험 근로자 부담분(연간)을 어림한다. 월급 = 총급여 ÷ 12로 보고 달마다 10원 미만을 버린다.
 * 국민연금 기준소득월액 상·하한은 1~6월과 7~12월이 다르다. 실제로는 전년도 소득 등으로 정한 보수월액 기준이라 다를 수 있다.
 */
export function estimateInsurance(totalSalary: number): { pension: number; health: number; employment: number } {
  const r = RATES_2026;
  const monthly = pos(totalSalary) / 12;
  const floor10 = (n: number) => Math.floor(n / 10 + 1e-9) * 10;
  if (monthly <= 0) return { pension: 0, health: 0, employment: 0 };
  const base = Math.floor(monthly / 1000) * 1000;
  const p1 = floor10(Math.min(Math.max(base, PENSION_BOUNDS_FIRST_HALF.min), PENSION_BOUNDS_FIRST_HALF.max) * r.pension);
  const p2 = floor10(Math.min(Math.max(base, r.pensionMin), r.pensionMax) * r.pension);
  const health = floor10(monthly * r.health);
  const care = floor10((health * r.careOfIncome) / r.healthTotal);
  const employment = floor10(monthly * r.employment);
  return { pension: (p1 + p2) * 6, health: (health + care) * 12, employment: employment * 12 };
}

export interface ValidationIssue {
  field: string;
  message: string;
  /** error: 계산하지 않는다 / warn: 계산은 하되 안내 */
  level: 'error' | 'warn';
}

export function validateYearEnd(i: YearEndInput): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const people = 1 + (i.spouse ? 1 : 0) + Math.floor(pos(i.dependents));
  if (!Number.isFinite(i.totalSalary) || i.totalSalary <= 0) out.push({ field: 'totalSalary', message: '총급여를 입력해 주세요', level: 'error' });
  if (i.totalSalary > 100_000_000_000) out.push({ field: 'totalSalary', message: '총급여가 너무 커요', level: 'error' });
  if (i.elderly > people) out.push({ field: 'elderly', message: `70세 이상 인원은 기본공제 인원(${people}명)까지만 계산해요`, level: 'warn' });
  if (i.disabled > people) out.push({ field: 'disabled', message: `장애인 인원은 기본공제 인원(${people}명)까지만 계산해요`, level: 'warn' });
  if (i.childCreditKids > Math.floor(pos(i.dependents))) out.push({ field: 'childCreditKids', message: '자녀세액공제 자녀는 기본공제를 받는 부양가족이어야 해요. 부양가족 수를 확인해 주세요', level: 'warn' });
  if (i.woman && i.singleParent) out.push({ field: 'woman', message: '부녀자공제와 한부모공제에 모두 해당하면 한부모공제(100만원)만 받아요', level: 'warn' });
  return out;
}
