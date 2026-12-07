import { describe, expect, it } from 'vitest';
import { loanSchedule, scheduleCsv, toKoreanWon, validateLoan } from '@/lib/loan';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('대출 상환표', () => {
  it('원리금균등: 1억, 연 5%, 30년 → 월 536,822원', () => {
    const r = loanSchedule({ principal: 100_000_000, annualRatePct: 5, months: 360, method: 'annuity' });
    expect(r.rows).toHaveLength(360);
    expect(r.firstPayment).toBe(536_822);
    // 일반 계산기 값(약 9,325만 원)과 원 단위 반올림 차이 정도만 허용
    expect(Math.abs(r.totalInterest - 93_255_784)).toBeLessThan(1_000);
    expect(sum(r.rows.map((x) => x.principal))).toBe(100_000_000);
    expect(r.rows.at(-1)!.balance).toBe(0);
  });

  it('원금균등: 매달 같은 원금, 이자는 줄어든다', () => {
    const r = loanSchedule({ principal: 100_000_000, annualRatePct: 5, months: 12, method: 'equal-principal' });
    expect(r.rows[0]).toMatchObject({ principal: 8_333_333, interest: 416_667, payment: 8_750_000 });
    expect(r.rows[11].principal).toBe(8_333_337); // 마지막 회차가 나머지 정리
    expect(r.rows[11].interest).toBeLessThan(r.rows[0].interest);
    expect(r.firstPayment).toBeGreaterThan(r.lastPayment);
  });

  it('만기일시: 이자만 내다가 마지막에 원금', () => {
    const r = loanSchedule({ principal: 100_000_000, annualRatePct: 5, months: 12, method: 'bullet' });
    expect(r.rows[0].payment).toBe(416_667);
    expect(r.lastPayment).toBe(100_416_667);
    expect(r.totalInterest).toBe(416_667 * 12);
  });

  it('거치기간: 그동안 이자만 내고 이후 원리금균등', () => {
    const r = loanSchedule({ principal: 100_000_000, annualRatePct: 3.6, months: 36, method: 'annuity', graceMonths: 12 });
    expect(r.rows.slice(0, 12).every((x) => x.payment === 300_000 && x.principal === 0)).toBe(true);
    expect(r.rows[12].principal).toBeGreaterThan(0);
    expect(r.firstPayment).toBe(r.rows[12].payment);
    expect(r.rows.at(-1)!.balance).toBe(0);
  });

  it('금리 0%면 원금을 똑같이 나눈다', () => {
    const r = loanSchedule({ principal: 1_200_000, annualRatePct: 0, months: 12, method: 'annuity' });
    expect(r.rows.every((x) => x.payment === 100_000)).toBe(true);
    expect(r.totalInterest).toBe(0);
  });

  it('입력 검증', () => {
    expect(validateLoan({ principal: 0, annualRatePct: 5, months: 12, method: 'annuity' })).toMatch(/대출금/);
    expect(validateLoan({ principal: 1e6, annualRatePct: 5, months: 12, method: 'annuity', graceMonths: 12 })).toMatch(/거치/);
    expect(() => loanSchedule({ principal: 1e6, annualRatePct: -1, months: 12, method: 'annuity' })).toThrow(/연이율/);
  });
});

describe('금액 표기', () => {
  it('억·만 단위', () => {
    expect(toKoreanWon(123_456_789)).toBe('1억 2,345만 6,789원');
    expect(toKoreanWon(300_000_000)).toBe('3억원');
    expect(toKoreanWon(536_822)).toBe('53만 6,822원');
    expect(toKoreanWon(0)).toBe('0원');
  });
  it('CSV는 BOM과 헤더로 시작', () => {
    const csv = scheduleCsv(loanSchedule({ principal: 1_000_000, annualRatePct: 12, months: 2, method: 'bullet' }).rows);
    expect(csv.startsWith('\uFEFF회차,상환금,원금,이자,잔액\r\n1,10000,0,10000,1000000')).toBe(true);
  });
});
