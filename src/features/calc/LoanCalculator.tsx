// 대출 이자 계산기: 원리금균등 / 원금균등 / 만기일시 + 거치기간, 상환표와 CSV
import { useMemo, useState } from 'react';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob } from '@/lib/download';
import { METHOD_LABEL, loanSchedule, scheduleCsv, toKoreanWon, validateLoan, type RepayMethod } from '@/lib/loan';

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;
/** '1,000,000' 같은 입력을 숫자로 */
const toNum = (s: string) => Number(s.replace(/[,\s]/g, ''));

export default function LoanCalculator() {
  const [principal, setPrincipal] = useState('100,000,000');
  const [rate, setRate] = useState('4.5');
  const [term, setTerm] = useState('30');
  const [termUnit, setTermUnit] = useState<'year' | 'month'>('year');
  const [grace, setGrace] = useState('0');
  const [method, setMethod] = useState<RepayMethod>('annuity');
  const [showAll, setShowAll] = useState(false);

  const input = useMemo(() => {
    const months = termUnit === 'year' ? Math.round(toNum(term) * 12) : toNum(term);
    return { principal: toNum(principal), annualRatePct: toNum(rate), months, method, graceMonths: toNum(grace) || 0 };
  }, [principal, rate, term, termUnit, grace, method]);
  const error = validateLoan(input);
  const result = useMemo(() => (error ? null : loanSchedule(input)), [input, error]);

  // 세 방식 비교 (같은 조건에서 총이자)
  const compare = useMemo(
    () => (error ? [] : (Object.keys(METHOD_LABEL) as RepayMethod[]).map((m) => ({ m, total: loanSchedule({ ...input, method: m }).totalInterest }))),
    [input, error],
  );

  const rows = result ? (showAll ? result.rows : result.rows.slice(0, 12)) : [];

  return (
    <div className="stack">
      <section className="card stack">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <label className="field grow">
            대출금 (원)
            <input className="input" inputMode="numeric" value={principal} onChange={(e) => setPrincipal(e.target.value)} onBlur={() => toNum(principal) > 0 && setPrincipal(toNum(principal).toLocaleString('ko-KR'))} />
            <span className="muted small" style={{ fontWeight: 400 }}>{toNum(principal) > 0 ? toKoreanWon(toNum(principal)) : ' '}</span>
          </label>
          <label className="field" style={{ width: 130 }}>
            연이율 (%)
            <input className="input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
          </label>
        </div>
        <div className="row">
          <label className="field" style={{ width: 130 }}>
            기간
            <input className="input" inputMode="numeric" value={term} onChange={(e) => setTerm(e.target.value)} />
          </label>
          <Segmented value={termUnit} onChange={setTermUnit} options={[{ value: 'year', label: '년' }, { value: 'month', label: '개월' }]} />
          <label className="field" style={{ width: 150 }}>
            거치기간 (개월)
            <input className="input" inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value)} />
          </label>
        </div>
        <Segmented value={method} onChange={setMethod} options={(Object.keys(METHOD_LABEL) as RepayMethod[]).map((m) => ({ value: m, label: METHOD_LABEL[m] }))} />
        {error && <div className="alert error">{error}</div>}
      </section>

      {result && (
        <section className="card stack">
          <div className="stat-grid wide">
            <div className="stat">
              <div className="label">{method === 'equal-principal' ? '첫 달 상환액 (가장 큼)' : method === 'bullet' ? '매달 이자' : '월 상환액'}</div>
              <div className="value">{won(result.firstPayment)}</div>
            </div>
            {method !== 'annuity' && (
              <div className="stat">
                <div className="label">마지막 달 상환액</div>
                <div className="value">{won(result.lastPayment)}</div>
              </div>
            )}
            <div className="stat">
              <div className="label">총 이자</div>
              <div className="value">{won(result.totalInterest)}</div>
            </div>
            <div className="stat">
              <div className="label">총 상환액</div>
              <div className="value">{won(result.totalPayment)}</div>
            </div>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            같은 조건 총이자 비교: {compare.map((c) => `${METHOD_LABEL[c.m]} ${toKoreanWon(c.total)}`).join(' · ')}
          </p>

          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr><th>회차</th><th>상환금</th><th>원금</th><th>이자</th><th>잔액</th></tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.no}>
                    <td>{x.no}</td><td>{won(x.payment)}</td><td>{won(x.principal)}</td><td>{won(x.interest)}</td><td>{won(x.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            {result.rows.length > 12 && (
              <button type="button" className="btn btn-sm" onClick={() => setShowAll((v) => !v)}>
                {showAll ? '처음 12회차만 보기' : `전체 ${result.rows.length}회차 보기`}
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={() => downloadBlob(new Blob([scheduleCsv(result.rows)], { type: 'text/csv' }), '상환표.csv')}>
              상환표 CSV 저장
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
