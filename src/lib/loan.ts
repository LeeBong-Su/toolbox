// 대출 상환 계산: 원리금균등 / 원금균등 / 만기일시, 거치기간 지원
// 금액은 원 단위 정수로 다룬다. 매달 이자는 원 단위로 반올림하고, 마지막 회차에서 남은 원금을 정리한다.

export type RepayMethod = 'annuity' | 'equal-principal' | 'bullet';

export const METHOD_LABEL: Record<RepayMethod, string> = {
  annuity: '원리금균등',
  'equal-principal': '원금균등',
  bullet: '만기일시',
};

export interface LoanInput {
  /** 대출 원금 (원) */
  principal: number;
  /** 연이율 (%) */
  annualRatePct: number;
  /** 전체 기간 (개월, 거치기간 포함) */
  months: number;
  method: RepayMethod;
  /** 거치기간 (개월). 이 기간에는 이자만 낸다 */
  graceMonths?: number;
}

export interface LoanRow {
  no: number;
  payment: number;
  principal: number;
  interest: number;
  balance: number;
}

export interface LoanResult {
  rows: LoanRow[];
  totalInterest: number;
  totalPayment: number;
  /** 거치기간이 끝난 뒤 첫 상환액 (원금균등은 가장 큰 달) */
  firstPayment: number;
  lastPayment: number;
}

export function validateLoan(i: LoanInput): string | null {
  if (!Number.isFinite(i.principal) || i.principal <= 0) return '대출금을 입력해 주세요';
  if (i.principal > 1e13) return '대출금이 너무 커요';
  if (!Number.isFinite(i.annualRatePct) || i.annualRatePct < 0 || i.annualRatePct > 100) return '연이율은 0~100% 사이로 입력해 주세요';
  if (!Number.isInteger(i.months) || i.months < 1 || i.months > 600) return '기간은 1~600개월(50년) 사이로 입력해 주세요';
  const g = i.graceMonths ?? 0;
  if (!Number.isInteger(g) || g < 0 || g >= i.months) return '거치기간은 전체 기간보다 짧아야 해요';
  return null;
}

export function loanSchedule(input: LoanInput): LoanResult {
  const err = validateLoan(input);
  if (err) throw new Error(err);
  const P = Math.round(input.principal);
  const r = input.annualRatePct / 100 / 12;
  const grace = input.graceMonths ?? 0;
  const n = input.months - grace; // 실제로 원금을 갚는 개월 수
  const rows: LoanRow[] = [];
  let balance = P;

  // 거치기간: 이자만
  for (let k = 1; k <= grace; k++) {
    const interest = Math.round(balance * r);
    rows.push({ no: k, payment: interest, principal: 0, interest, balance });
  }

  // 원리금균등의 월 상환액 (r = 0이면 원금을 똑같이 나눔)
  const annuity = r === 0 ? P / n : (P * r * (1 + r) ** n) / ((1 + r) ** n - 1);

  for (let k = 1; k <= n; k++) {
    const interest = Math.round(balance * r);
    let principal: number;
    if (k === n) principal = balance; // 마지막 회차에 남은 원금을 전부 정리 (반올림 오차 흡수)
    else if (input.method === 'annuity') principal = Math.round(annuity) - interest;
    else if (input.method === 'equal-principal') principal = Math.round(P / n);
    else principal = 0;
    principal = Math.min(principal, balance);
    balance -= principal;
    rows.push({ no: grace + k, payment: principal + interest, principal, interest, balance });
  }

  const totalInterest = rows.reduce((s, x) => s + x.interest, 0);
  return {
    rows,
    totalInterest,
    totalPayment: P + totalInterest,
    firstPayment: rows[grace].payment,
    lastPayment: rows[rows.length - 1].payment,
  };
}

/** 123456789 → '1억 2,345만 6,789원' (0이면 '0원') */
export function toKoreanWon(n: number): string {
  const v = Math.round(Math.abs(n));
  if (v === 0) return '0원';
  const jo = Math.floor(v / 1e12);
  const eok = Math.floor((v % 1e12) / 1e8);
  const man = Math.floor((v % 1e8) / 1e4);
  const won = v % 1e4;
  const parts = [jo && `${jo.toLocaleString('ko-KR')}조`, eok && `${eok.toLocaleString('ko-KR')}억`, man && `${man.toLocaleString('ko-KR')}만`, won && won.toLocaleString('ko-KR')].filter(Boolean);
  return `${n < 0 ? '-' : ''}${parts.join(' ')}원`;
}

/** 상환표 CSV (엑셀에서 한글이 안 깨지게 BOM 포함) */
export function scheduleCsv(rows: LoanRow[]): string {
  const lines = ['회차,상환금,원금,이자,잔액', ...rows.map((x) => [x.no, x.payment, x.principal, x.interest, x.balance].join(','))];
  return '\uFEFF' + lines.join('\r\n');
}
