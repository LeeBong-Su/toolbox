// 퇴직금 계산기: 평균임금·재직일수로 법정 퇴직금, 퇴직소득세·실수령액 (고용노동부 계산 방식)
import { useEffect, useMemo, useState } from 'react';
import Segmented from '@/components/ui/Segmented';
import { addDays, addYears, compareYMD, diffYMD, formatYMD, parseYMD, today, type YMD } from '@/lib/date';
import { toKoreanWon } from '@/lib/loan';
import { avgWagePeriods, calcSeverance, retirementTax, taxServiceYears, wagesFromMonthly, type PeriodWage } from '@/lib/severance';

type Mode = 'monthly' | 'periods';

const toNum = (s: string) => Number(s.replace(/[^\d.]/g, '')) || 0;
const fmt = (n: number) => n.toLocaleString('ko-KR');
const won = (n: number) => `${fmt(n)}원`;
const wonJeon = (n: number) => `${n.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}원`;
const md = (v: YMD) => `${v.m}.${v.d}`;

/** 금액 칸: 입력 중에는 그대로, 칸을 벗어나면 천 단위 쉼표 */
function MoneyField({ label, value, onChange, hint, placeholder }: { label: string; value: string; onChange: (v: string) => void; hint?: string; placeholder?: string }) {
  return (
    <label className="field grow">
      {label}
      <input className="input" inputMode="numeric" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onBlur={() => value.trim() && onChange(fmt(toNum(value)))} />
      <span className="muted small" style={{ fontWeight: 400 }}>{hint ?? (toNum(value) > 0 ? toKoreanWon(toNum(value)) : ' ')}</span>
    </label>
  );
}

export default function SeveranceCalculator() {
  const [start, setStart] = useState('');
  const [lastDay, setLastDay] = useState('');
  const [mode, setMode] = useState<Mode>('monthly');
  const [monthlyBase, setMonthlyBase] = useState('3,000,000');
  const [monthlyOther, setMonthlyOther] = useState('0');
  /** 기간별로 직접 넣은 값. 키는 기간(시작~끝)이라 날짜를 바꿔 기간이 달라지면 그 기간은 월급으로 다시 채운다 */
  const [periodWages, setPeriodWages] = useState<Record<string, { base?: string; other?: string }>>({});
  const [annualBonus, setAnnualBonus] = useState('0');
  const [leavePay, setLeavePay] = useState('0');
  const [ordinary, setOrdinary] = useState('');
  const [taxPay, setTaxPay] = useState('');

  // 오늘 날짜는 브라우저에서 채운다 (빌드 때 만든 HTML과 값이 달라지지 않게)
  useEffect(() => {
    const t = today();
    setLastDay(formatYMD(t));
    setStart(formatYMD(addDays(addYears(t, -3), 1)));
  }, []);

  const s = parseYMD(start);
  const last = parseYMD(lastDay);
  const retire = last ? addDays(last, 1) : null;
  const dateError = !s || !last ? '입사일과 마지막 근무일을 넣어 주세요' : compareYMD(s, last) > 0 ? '마지막 근무일이 입사일보다 앞이에요' : '';

  const periods = useMemo(() => (retire ? avgWagePeriods(retire) : []), [retire && formatYMD(retire)]);
  const monthlyWages = useMemo(() => wagesFromMonthly(periods, toNum(monthlyBase), toNum(monthlyOther)), [periods, monthlyBase, monthlyOther]);
  const keyOf = (k: number) => `${formatYMD(periods[k].from)}~${formatYMD(periods[k].to)}`;
  /** 기간별 칸의 값: 직접 넣은 값, 없으면 월급을 일수로 나눈 값 */
  const cell = (k: number, f: 'base' | 'other') => periodWages[keyOf(k)]?.[f] ?? fmt(monthlyWages[k][f]);
  const wages: PeriodWage[] = mode === 'monthly' ? monthlyWages : periods.map((_, k) => ({ base: toNum(cell(k, 'base')), other: toNum(cell(k, 'other')) }));
  const setPeriod = (k: number, f: 'base' | 'other', v: string) => {
    const key = keyOf(k);
    setPeriodWages((prev) => ({ ...prev, [key]: { ...prev[key], [f]: v } }));
  };

  const r = s && retire && !dateError ? calcSeverance({ start: s, retire, wages, annualBonus: toNum(annualBonus), annualLeavePay: toNum(leavePay), ordinaryDaily: toNum(ordinary) }) : null;
  const years = s && retire && !dateError ? taxServiceYears(s, retire) : 0;
  const payForTax = taxPay.trim() ? toNum(taxPay) : (r?.pay ?? 0);
  const t = r && payForTax > 0 ? retirementTax(payForTax, years) : null;
  const span = s && retire && !dateError ? diffYMD(s, retire) : null;

  return (
    <div className="stack">
      <section className="card stack">
        <h2 style={{ margin: 0 }}>근무 기간</h2>
        <div className="row">
          <label className="field">
            입사일
            <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="field">
            마지막 근무일
            <input className="input" type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} />
          </label>
        </div>
        {dateError ? (
          <div className="alert error">{dateError}</div>
        ) : (
          r && retire && span && (
            <p className="muted small" style={{ margin: 0 }}>
              퇴직일(마지막 근무일 다음 날) {formatYMD(retire)} · 재직일수 <strong>{fmt(r.serviceDays)}일</strong> ({span.years}년 {span.months}개월 {span.days}일)
            </p>
          )
        )}
      </section>

      <section className="card stack">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>퇴직 전 3개월 임금 (세전)</h2>
          <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: 'monthly', label: '월급으로 채우기' }, { value: 'periods', label: '기간별로 직접' }]} />
        </div>
        {mode === 'monthly' && (
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <MoneyField label="월 기본급" value={monthlyBase} onChange={setMonthlyBase} />
            <MoneyField label="월 기타수당 (식대·직책수당 등 매달 받는 것)" value={monthlyOther} onChange={setMonthlyOther} />
          </div>
        )}
        {periods.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table className="table sev-table">
              <thead>
                <tr><th>기간</th><th>일수</th><th>기본급</th><th>기타수당</th></tr>
              </thead>
              <tbody>
                {periods.map((p, k) => (
                  <tr key={formatYMD(p.from)}>
                    <td>{p.from.y}.{md(p.from)}{p.days > 1 ? ` ~ ${md(p.to)}` : ''}</td>
                    <td>{p.days}일</td>
                    {mode === 'monthly' ? (
                      <>
                        <td>{won(wages[k].base)}</td>
                        <td>{won(wages[k].other)}</td>
                      </>
                    ) : (
                      <>
                        <td><input className="input" inputMode="numeric" aria-label={`${md(p.from)} 기본급`} value={cell(k, 'base')} onChange={(e) => setPeriod(k, 'base', e.target.value)} onBlur={() => setPeriod(k, 'base', fmt(toNum(cell(k, 'base'))))} /></td>
                        <td><input className="input" inputMode="numeric" aria-label={`${md(p.from)} 기타수당`} value={cell(k, 'other')} onChange={(e) => setPeriod(k, 'other', e.target.value)} onBlur={() => setPeriod(k, 'other', fmt(toNum(cell(k, 'other'))))} /></td>
                      </>
                    )}
                  </tr>
                ))}
                <tr className="sum">
                  <th>합계</th>
                  <td>{r?.totalDays ?? 0}일</td>
                  <td>{won(wages.reduce((a, w) => a + w.base, 0))}</td>
                  <td>{won(wages.reduce((a, w) => a + w.other, 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small" style={{ margin: 0 }}>
          {mode === 'monthly'
            ? "달의 일부만 걸친 기간은 월급을 그 달 날수로 나눠 일수만큼 넣었어요. 실제로 받은 금액이 다르면 '기간별로 직접'에서 고치세요."
            : '처음에는 월급을 일수로 나눈 값이 들어 있어요. 기간마다 실제로 받은 금액(세전)으로 고치세요.'}
        </p>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <MoneyField label="연간 상여금 총액" value={annualBonus} onChange={setAnnualBonus} hint={toNum(annualBonus) > 0 ? `3/12인 ${won(Math.round(toNum(annualBonus) / 4))}을 더해요` : '1년 동안 받은 상여금. 3/12을 더해요'} />
          <MoneyField label="연차수당" value={leavePay} onChange={setLeavePay} hint={toNum(leavePay) > 0 ? `3/12인 ${won(Math.round(toNum(leavePay) / 4))}을 더해요` : '못 쓴 연차를 돈으로 받은 금액. 3/12을 더해요'} />
          <MoneyField label="1일 통상임금 (선택)" value={ordinary} onChange={setOrdinary} placeholder="모르면 비워 두세요" hint="평균임금보다 크면 이 금액으로 계산해요" />
        </div>
      </section>

      {r && !r.eligible && (
        <div className="alert error">
          계속근로기간이 1년이 안 돼서 법정 퇴직금이 없어요 (근로자퇴직급여 보장법 제4조제1항). {formatYMD(addDays(r.oneYearRetire, -1))}까지 근무하면 1년이 돼요.
        </div>
      )}

      {r && r.eligible && (
        <section className="card stack sev-result">
          <div>
            <div className="muted small">예상 퇴직금 (세전)</div>
            <div className="big-result">{won(r.pay)}<small>{toKoreanWon(r.pay)}</small></div>
          </div>
          <dl className="kv kv-2">
            <dt>A. 3개월 임금 총액</dt>
            <dd>{won(r.wageSum)}</dd>
            <dt>B. 상여금 가산액 (연간 상여금 × 3/12)</dt>
            <dd>{wonJeon(r.bonusAdd)}</dd>
            <dt>C. 연차수당 가산액 (연차수당 × 3/12)</dt>
            <dd>{wonJeon(r.leaveAdd)}</dd>
            <dt>1일 평균임금 = (A+B+C) ÷ {r.totalDays}일</dt>
            <dd>{wonJeon(r.averageDaily)}</dd>
            {r.usedOrdinary && (
              <>
                <dt>1일 통상임금 (평균임금보다 커서 이걸로 계산)</dt>
                <dd>{wonJeon(r.dailyUsed)}</dd>
              </>
            )}
            <dt>퇴직금 = {r.usedOrdinary ? '1일 통상임금' : '1일 평균임금'} × 30일 × {fmt(r.serviceDays)}일 ÷ 365</dt>
            <dd>{won(r.pay)}</dd>
          </dl>
          <p className="muted small" style={{ margin: 0 }}>
            고용노동부 퇴직금 계산기와 같은 방식이에요. 참고용 계산이라 회사 규정, 퇴직연금(DC형) 가입 여부, 휴직 기간 등에 따라 실제 금액은 다를 수 있어요.
          </p>
        </section>
      )}

      {r && r.eligible && (
        <section className="card stack sev-result">
          <h2 style={{ margin: 0 }}>퇴직소득세 (예상)</h2>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <MoneyField label="세금 계산에 쓸 퇴직급여" value={taxPay} onChange={setTaxPay} placeholder={fmt(r.pay)} hint="비우면 위 퇴직금으로 계산해요" />
          </div>
          {t && (
            <>
              <dl className="kv kv-2">
                <dt>근속연수 (1년 미만은 1년으로)</dt>
                <dd>{t.years}년</dd>
                <dt>근속연수공제</dt>
                <dd>{won(t.serviceDeduction)}</dd>
                <dt>환산급여 = (퇴직급여 − 근속연수공제) × 12 ÷ {t.years}</dt>
                <dd>{won(t.converted)}</dd>
                <dt>환산급여공제</dt>
                <dd>{won(t.convertedDeduction)}</dd>
                <dt>과세표준</dt>
                <dd>{won(t.taxBase)}</dd>
                <dt>환산산출세액 (기본세율 6~45%)</dt>
                <dd>{won(t.convertedTax)}</dd>
                <dt>퇴직소득세 = 환산산출세액 ÷ 12 × {t.years}</dt>
                <dd>{won(t.incomeTax)}</dd>
                <dt>지방소득세 (퇴직소득세의 10%)</dt>
                <dd>{won(t.localTax)}</dd>
              </dl>
              <div className="stat-grid">
                <div className="stat">
                  <div className="label">세금 합계</div>
                  <div className="value">{won(t.incomeTax + t.localTax)}</div>
                </div>
                <div className="stat">
                  <div className="label">세후 받는 돈</div>
                  <div className="value">{won(t.net)}</div>
                </div>
              </div>
              <p className="muted small" style={{ margin: 0 }}>
                만 55세 전에 퇴직하면 퇴직금은 원칙적으로 개인형퇴직연금(IRP) 계좌로 들어와요. IRP로 받으면 퇴직할 때는 이 세금을 떼지 않고, 나중에 연금 외로 찾을 때 떼요. 중간정산을 받았거나 비과세 퇴직급여가 있으면 결과가 달라져요.
              </p>
            </>
          )}
        </section>
      )}
    </div>
  );
}
