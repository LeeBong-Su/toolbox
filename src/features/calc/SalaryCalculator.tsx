// 연봉 실수령액: 4대보험·소득세(간이세액표)·지방소득세 공제 후 월·연 실수령액
import { useMemo, useState } from 'react';
import Segmented from '@/components/ui/Segmented';
import { toKoreanWon } from '@/lib/loan';
import { RATES_2026, TABLE_SOURCE, calcSalary, validateSalary, type InsuranceRates, type SalaryResult } from '@/lib/salary';

const toNum = (s: string) => Number(s.replace(/[^\d.]/g, '')) || 0;
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const pct = (n: number, d: number) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : '');
const PRESETS = [24, 30, 36, 40, 45, 50, 60, 70, 80, 100, 120, 150].map((m) => m * 1_000_000);

/** 요율 입력칸 (화면은 %로, 내부는 비율로) */
function RateInput({ label, value, onChange, step = 0.001 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <label className="field">
      {label}
      <input className="input" type="number" step={step} value={Number((value * 100).toFixed(4))} onChange={(e) => onChange(Number(e.target.value) / 100)} />
    </label>
  );
}

export default function SalaryCalculator() {
  const [annual, setAnnual] = useState('50,000,000');
  const [severance, setSeverance] = useState(false);
  const [nonTaxable, setNonTaxable] = useState('200,000');
  const [family, setFamily] = useState(1);
  const [children, setChildren] = useState(0);
  const [ratio, setRatio] = useState<80 | 100 | 120>(100);
  const [rates, setRates] = useState<InsuranceRates>(RATES_2026);
  const custom = JSON.stringify(rates) !== JSON.stringify(RATES_2026);

  const input = { annual: toNum(annual), includesSeverance: severance, nonTaxable: toNum(nonTaxable), family, children: Math.min(children, family - 1), ratio, rates };
  const error = validateSalary(input);
  const r = useMemo((): SalaryResult | null => (error ? null : calcSalary(input)), [JSON.stringify(input), error]);
  const table = useMemo(() => PRESETS.map((a) => ({ a, r: calcSalary({ ...input, annual: a }) })), [severance, nonTaxable, family, children, ratio, JSON.stringify(rates)]);

  const rows: [string, number, string][] = r
    ? [
        ['국민연금', r.pension, `${(rates.pension * 100).toFixed(2)}%`],
        ['건강보험', r.health, `${(rates.health * 100).toFixed(3)}%`],
        ['장기요양보험', r.care, '건강보험료 × ' + ((rates.careOfIncome / rates.healthTotal) * 100).toFixed(2) + '%'],
        ['고용보험', r.employment, `${(rates.employment * 100).toFixed(2)}%`],
        ['소득세', r.incomeTax, `간이세액표${ratio !== 100 ? ` ${ratio}%` : ''}`],
        ['지방소득세', r.localTax, '소득세의 10%'],
      ]
    : [];

  return (
    <div className="stack">
      <section className="card stack">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <label className="field grow">
            연봉 (원)
            <input className="input" inputMode="numeric" value={annual} onChange={(e) => setAnnual(e.target.value)} onBlur={() => toNum(annual) > 0 && setAnnual(toNum(annual).toLocaleString('ko-KR'))} />
            <span className="muted small" style={{ fontWeight: 400 }}>{toNum(annual) > 0 ? toKoreanWon(toNum(annual)) : ' '}</span>
          </label>
          <label className="field grow">
            월 비과세 (원)
            <input className="input" inputMode="numeric" value={nonTaxable} onChange={(e) => setNonTaxable(e.target.value)} onBlur={() => setNonTaxable(toNum(nonTaxable).toLocaleString('ko-KR'))} />
            <span className="muted small" style={{ fontWeight: 400 }}>식대는 월 20만원까지 비과세</span>
          </label>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {PRESETS.map((a) => (
            <button key={a} type="button" className="btn btn-sm" onClick={() => setAnnual(a.toLocaleString('ko-KR'))}>{toKoreanWon(a).replace('원', '')}</button>
          ))}
        </div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <label className="field">
            공제대상가족 (본인 포함)
            <select className="input" value={family} onChange={(e) => setFamily(Number(e.target.value))}>
              {Array.from({ length: 11 }, (_, i) => <option key={i} value={i + 1}>{i + 1}명</option>)}
            </select>
          </label>
          <label className="field">
            그중 8~20세 자녀
            <select className="input" value={Math.min(children, family - 1)} onChange={(e) => setChildren(Number(e.target.value))}>
              {Array.from({ length: family }, (_, i) => <option key={i} value={i}>{i}명</option>)}
            </select>
          </label>
          <div className="field">
            원천징수 비율
            <Segmented<'80' | '100' | '120'> value={String(ratio) as '80' | '100' | '120'} onChange={(v) => setRatio(Number(v) as 80 | 100 | 120)} options={[{ value: '80', label: '80%' }, { value: '100', label: '100%' }, { value: '120', label: '120%' }]} />
          </div>
          <label className="check" style={{ paddingBottom: 10 }}><input type="checkbox" checked={severance} onChange={(e) => setSeverance(e.target.checked)} /> 퇴직금 포함 연봉 (÷13)</label>
        </div>
        {error && <div className="alert error">{error}</div>}
      </section>

      {r && (
        <section className="card stack">
          <div className="stat-grid wide">
            <div className="stat"><div className="label">월 실수령액</div><div className="value">{won(r.monthlyNet)}</div></div>
            <div className="stat"><div className="label">연 실수령액 (×12)</div><div className="value">{won(r.annualNet)}</div></div>
            <div className="stat"><div className="label">월 공제 합계</div><div className="value">{won(r.totalDeduction)}</div><div className="small muted">월급의 {pct(r.totalDeduction, r.monthlyGross)}</div></div>
          </div>
          <div className="salary-bar" aria-hidden>
            <span style={{ flex: r.monthlyNet }} className="net" />
            {rows.map(([k, v]) => <span key={k} style={{ flex: v }} title={`${k} ${won(v)}`} />)}
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <tbody>
                <tr><th>월급 (세전)</th><td className="mono" style={{ textAlign: 'right' }}>{won(r.monthlyGross)}</td><td className="small muted">{severance ? '연봉 ÷ 13' : '연봉 ÷ 12'} · 비과세 제외 {won(r.monthlyTaxable)}</td></tr>
                {rows.map(([k, v, note]) => (
                  <tr key={k}><th>− {k}</th><td className="mono" style={{ textAlign: 'right' }}>{won(v)}</td><td className="small muted">{note}</td></tr>
                ))}
                <tr><th>= 실수령액</th><td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{won(r.monthlyNet)}</td><td /></tr>
              </tbody>
            </table>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            매달 떼는 금액 기준이에요. 실제 연간 세금은 연말정산(신용카드·의료비·보험료 공제 등)에서 다시 정산돼서 환급되거나 더 낼 수 있어요.
          </p>
        </section>
      )}

      <section className="card stack">
        <h2 style={{ margin: 0 }}>연봉별 실수령액 (지금 조건)</h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead><tr><th>연봉</th><th style={{ textAlign: 'right' }}>월 실수령액</th><th style={{ textAlign: 'right' }}>월 4대보험</th><th style={{ textAlign: 'right' }}>월 세금</th><th style={{ textAlign: 'right' }}>공제율</th></tr></thead>
            <tbody>
              {table.map(({ a, r: t }) => (
                <tr key={a} style={a === toNum(annual) ? { fontWeight: 700 } : undefined}>
                  <td><button type="button" className="linklike" onClick={() => setAnnual(a.toLocaleString('ko-KR'))}>{toKoreanWon(a)}</button></td>
                  <td className="mono" style={{ textAlign: 'right' }}>{won(t.monthlyNet)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{won(t.pension + t.health + t.care + t.employment)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{won(t.incomeTax + t.localTax)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{pct(t.totalDeduction, t.monthlyGross)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <details className="card">
        <summary><b>요율 직접 바꾸기</b> {custom && <span className="badge warn">바꾼 요율 사용 중</span>}</summary>
        <div className="stack" style={{ marginTop: 12 }}>
          <p className="small muted" style={{ margin: 0 }}>기본값은 2026년 요율이에요. 요율이 바뀌면 여기서 고쳐서 계산할 수 있어요 (근로자 부담분 기준, %).</p>
          <div className="row">
            <RateInput label="국민연금" value={rates.pension} onChange={(v) => setRates({ ...rates, pension: v })} />
            <RateInput label="건강보험" value={rates.health} onChange={(v) => setRates({ ...rates, health: v, healthTotal: v * 2 })} />
            <RateInput label="장기요양 (소득 대비, 노사 합계)" value={rates.careOfIncome} onChange={(v) => setRates({ ...rates, careOfIncome: v })} step={0.0001} />
            <RateInput label="고용보험" value={rates.employment} onChange={(v) => setRates({ ...rates, employment: v })} />
          </div>
          <div className="row">
            <label className="field">국민연금 기준소득월액 하한 (원)<input className="input" type="number" value={rates.pensionMin} onChange={(e) => setRates({ ...rates, pensionMin: Number(e.target.value) })} /></label>
            <label className="field">상한 (원)<input className="input" type="number" value={rates.pensionMax} onChange={(e) => setRates({ ...rates, pensionMax: Number(e.target.value) })} /></label>
          </div>
          <div><button type="button" className="btn btn-sm" disabled={!custom} onClick={() => setRates(RATES_2026)}>2026년 요율로 되돌리기</button></div>
          <p className="small muted" style={{ margin: 0 }}>소득세는 {TABLE_SOURCE} 기준이에요.</p>
        </div>
      </details>
    </div>
  );
}
