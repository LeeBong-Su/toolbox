// 연말정산 환급 계산기 (2026년 귀속): 결과는 위에 고정, 입력은 단계별로 접고 편다.
// 입력값은 서버로 보내지 않는다. '이 브라우저에 저장'을 켰을 때만 localStorage에 둔다.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Segmented from '@/components/ui/Segmented';
import { toKoreanWon } from '@/lib/loan';
import { withholdingTax } from '@/lib/salary';
import { calcYearEnd, emptyInput, estimateInsurance, validateYearEnd, type YearEndInput, type YearEndResult, type Scenario } from '@/lib/yearEndTax';
import { CARD, CHECKED_ON, CHILD_CREDIT, HOUSING_SUBSCRIPTION, MEDICAL, PENSION_ACCOUNT, RENT, STANDARD_CREDIT } from '@/data/yearEndTax2026';

const STORAGE_KEY = 'toolbox.yearEndTax.2026';
const toNum = (s: string) => Number(s.replace(/[^\d]/g, '')) || 0;
// + 0: −0이 '-0원'으로 보이지 않게
const won = (n: number) => `${(Math.round(n) + 0).toLocaleString('ko-KR')}원`;
const man = (n: number) => `${(n / 10_000).toLocaleString('ko-KR')}만원`;

type PrepaidMode = 'direct' | 'estimate';
type InsuranceMode = 'auto' | 'direct';

interface FormState {
  input: YearEndInput;
  prepaidMode: PrepaidMode;
  insuranceMode: InsuranceMode;
}

const defaultState = (): FormState => ({
  input: { ...emptyInput(), totalSalary: 50_000_000 },
  prepaidMode: 'estimate',
  insuranceMode: 'auto',
});

/** 금액 입력칸: 쉼표를 넣어 보여 주고, 아래에 한글 금액 */
function Money({ label, value, onChange, hint, id }: { label: ReactNode; value: number; onChange: (v: number) => void; hint?: ReactNode; id?: string }) {
  const fmt = (v: number) => (v ? v.toLocaleString('ko-KR') : '');
  const [text, setText] = useState(fmt(value));
  // 자동 계산·불러오기로 값이 밖에서 바뀌면 칸도 맞춘다
  useEffect(() => {
    if (toNum(text) !== value) setText(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <label className="field" htmlFor={id}>
      {label}
      <input id={id} className="input" inputMode="numeric" placeholder="0" value={text} onChange={(e) => { setText(e.target.value); onChange(toNum(e.target.value)); }} onBlur={() => setText(fmt(value))} />
      {hint && <span className="muted small" style={{ fontWeight: 400 }}>{hint}</span>}
      {value > 0 && <span className="muted small" style={{ fontWeight: 400 }}>{toKoreanWon(value)}</span>}
    </label>
  );
}

/** 인원 고르기 */
function Count({ label, value, onChange, max = 10, hint }: { label: ReactNode; value: number; onChange: (v: number) => void; max?: number; hint?: ReactNode }) {
  return (
    <label className="field">
      {label}
      <select className="input" value={Math.min(value, max)} onChange={(e) => onChange(Number(e.target.value))}>
        {Array.from({ length: max + 1 }, (_, i) => <option key={i} value={i}>{i}명</option>)}
      </select>
      {hint && <span className="muted small" style={{ fontWeight: 400 }}>{hint}</span>}
    </label>
  );
}

/** 접고 펴는 단계. 접혀 있어도 오른쪽에 이 단계의 결과를 보여 준다 */
function Step({ n, title, summary, open, children }: { n: number; title: string; summary?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details className="card yet-step" open={open}>
      <summary>
        <b>{n}. {title}</b>
        {summary && <span className="small muted">{summary}</span>}
      </summary>
      <div className="stack" style={{ marginTop: 14 }}>{children}</div>
    </details>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {children}</label>
  );
}

/** 학생 1명씩 금액을 넣는 목록. update는 최신 목록을 받아 새 목록을 돌려준다 */
function PersonList({ label, values, update, cap }: { label: string; values: number[]; update: (f: (prev: number[]) => number[]) => void; cap: number }) {
  return (
    <div className="field">
      {label} <span className="muted small" style={{ fontWeight: 400 }}>1명당 {man(cap)} 한도</span>
      <div className="stack" style={{ gap: 8 }}>
        {values.map((v, k) => (
          <div key={k} className="row" style={{ alignItems: 'flex-start' }}>
            <div className="grow"><Money label={`${k + 1}번째`} value={v} onChange={(x) => update((prev) => prev.map((y, j) => (j === k ? x : y)))} hint={v > cap ? `${man(cap)}까지만 들어가요` : undefined} /></div>
            <button type="button" className="btn btn-sm" style={{ marginTop: 22 }} onClick={() => update((prev) => prev.filter((_, j) => j !== k))} aria-label={`${label} ${k + 1}번째 빼기`}>✕</button>
          </div>
        ))}
        <div><button type="button" className="btn btn-sm" onClick={() => update((prev) => [...prev, 0])}>+ 학생 추가</button></div>
      </div>
    </div>
  );
}

const LINES: { key: keyof Scenario | 'pre'; label: string; sign?: '−' | '=' }[] = [
  { key: 'specialIncomeDeduction', label: '특별소득공제 (건강·고용보험)', sign: '−' },
  { key: 'taxBase', label: '과세표준', sign: '=' },
  { key: 'calculatedTax', label: '산출세액' },
  { key: 'earnedTaxCredit', label: '근로소득세액공제', sign: '−' },
  { key: 'childCredit', label: '자녀세액공제', sign: '−' },
  { key: 'pensionCredit', label: '연금계좌세액공제', sign: '−' },
  { key: 'insuranceCredit', label: '보험료 세액공제', sign: '−' },
  { key: 'medicalCredit', label: '의료비 세액공제', sign: '−' },
  { key: 'educationCredit', label: '교육비 세액공제', sign: '−' },
  { key: 'donationCredit', label: '기부금 세액공제', sign: '−' },
  { key: 'rentCredit', label: '월세 세액공제', sign: '−' },
  { key: 'standardCredit', label: '표준세액공제', sign: '−' },
  { key: 'politicalCredit', label: '정치자금기부금', sign: '−' },
  { key: 'hometownCredit', label: '고향사랑기부금', sign: '−' },
  { key: 'decidedTax', label: '결정세액', sign: '=' },
];

/** 근거가 확실한 안내만: 문턱·한도·남은 공제 여력 등 계산으로 바로 확인되는 것 */
function tips(i: YearEndInput, r: YearEndResult, extraIfPensionFilled: number): string[] {
  const out: string[] = [];
  const c = r.card;
  if (c.total > 0 && c.toThreshold > 0) out.push(`카드 등 사용액이 공제 문턱(총급여의 25%, ${won(c.minUse)})보다 ${won(c.toThreshold)} 적어요. 문턱을 넘는 금액부터 공제돼요.`);
  if (c.overLimit > 0) out.push(`카드 등 공제가 한도를 넘어 ${won(c.overLimit)}은 공제되지 않았어요.`);
  const medTotal = i.medical.general + i.medical.special + i.medical.premature + i.medical.infertility;
  if (medTotal > 0 && r.medical.toThreshold > 0) out.push(`의료비는 총급여의 3%(${won(r.medical.threshold)})를 넘는 금액부터 공제돼요. 지금은 ${won(r.medical.toThreshold)} 모자라요.`);
  if (extraIfPensionFilled > 0) out.push(`연금계좌 공제 한도(합계 ${man(PENSION_ACCOUNT.totalCap)})까지 ${won(r.pensionAccount.room)} 남았어요. 올해 안에 채우면 환급이 ${won(extraIfPensionFilled)} 늘어요(지방소득세 포함).`);
  if (r.chosen.kind === 'standard') out.push(`표준세액공제(${won(STANDARD_CREDIT)})가 ${won(r.itemized.decidedTax - r.standard.decidedTax)} 더 유리해서 표준세액공제로 계산했어요. 이때는 건강·고용보험료 소득공제와 보험료·의료비·교육비·기부금·월세 공제를 받지 않아요.`);
  if (r.chosen.unusedCredit > 0) out.push(`세액공제가 산출세액보다 ${won(r.chosen.unusedCredit)} 많아서 그만큼은 쓰이지 않아요. 결정세액은 0원 아래로 내려가지 않아요.${r.chosen.donationCredit > 0 ? ' 이때 공제받지 못한 기부금은 다음 해부터 10년 동안 이월돼요.' : ''}`);
  if (r.donation.overLimit > 0) out.push(`기부금 ${won(r.donation.overLimit)}은 한도를 넘어 이번에 공제되지 않아요. 넘은 기부금은 10년 동안 이월돼요.`);
  if (r.personal.womanBlockedByIncome) out.push('근로소득금액이 3천만원을 넘어서 부녀자공제(50만원)는 받을 수 없어요.');
  if (i.homeless && i.housingSubscription > 0 && i.totalSalary > HOUSING_SUBSCRIPTION.salaryLimit) out.push(`총급여가 ${man(HOUSING_SUBSCRIPTION.salaryLimit)}을 넘어서 주택청약 소득공제는 받을 수 없어요.`);
  if (i.homeless && i.rent > 0 && !r.rent.eligible) out.push(`총급여가 ${man(RENT.salaryLimit)}을 넘어서 월세 세액공제는 받을 수 없어요.`);
  if (!i.homeless && (i.housingSubscription > 0 || i.rent > 0)) out.push('주택청약·월세 공제는 무주택 세대주 요건을 체크해야 계산돼요.');
  return out;
}

export default function YearEndTaxCalculator() {
  const [state, setState] = useState<FormState>(defaultState);
  const [save, setSave] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const { input: raw, prepaidMode, insuranceMode } = state;

  // 저장한 값 불러오기 (SSR과 어긋나지 않게 마운트 뒤에)
  useEffect(() => {
    try {
      const s = localStorage.getItem(STORAGE_KEY);
      if (s) {
        const v = JSON.parse(s) as Partial<FormState>;
        const d = defaultState();
        setState({ ...d, ...v, input: { ...d.input, ...(v.input ?? {}) } });
        setSave(true);
      }
    } catch {
      /* 저장값이 깨졌으면 무시 */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded || !save) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* 사생활 보호 모드 등 */
    }
  }, [state, save, loaded]);

  const set = (patch: Partial<YearEndInput>) => setState((s) => ({ ...s, input: { ...s.input, ...patch } }));
  // 중첩 객체는 렌더 시점 값이 아니라 최신 상태에 합친다 (빠르게 연달아 바꿔도 앞의 변경이 덮이지 않게)
  type Nested = 'card' | 'medical' | 'education' | 'donation' | 'births';
  const setIn = <K extends Nested>(k: K, patch: Partial<YearEndInput[K]>) => setState((s) => ({ ...s, input: { ...s.input, [k]: { ...s.input[k], ...patch } } }));
  const setCard = (patch: Partial<YearEndInput['card']>) => setIn('card', patch);
  const setMedical = (patch: Partial<YearEndInput['medical']>) => setIn('medical', patch);
  const setEdu = (patch: Partial<YearEndInput['education']>) => setIn('education', patch);
  const setDon = (patch: Partial<YearEndInput['donation']>) => setIn('donation', patch);

  // 자동 계산 값을 넣은 실제 계산 입력
  const ins = estimateInsurance(raw.totalSalary);
  const family = 1 + (raw.spouse ? 1 : 0) + raw.dependents;
  const estimatedPrepaid = withholdingTax(raw.totalSalary / 12, family, Math.min(raw.childCreditKids, raw.dependents)) * 12;
  const input: YearEndInput = {
    ...raw,
    ...(insuranceMode === 'auto' ? ins : {}),
    prepaidTax: prepaidMode === 'estimate' ? estimatedPrepaid : raw.prepaidTax,
  };
  const issues = validateYearEnd(input);
  const blocked = issues.some((x) => x.level === 'error');
  const key = JSON.stringify(input);
  const r = useMemo(() => (blocked ? null : calcYearEnd(input)), [key, blocked]);
  // 연금계좌 남은 한도를 IRP로 채웠을 때 늘어나는 환급액 (실제로 다시 계산)
  const extraIfPensionFilled = useMemo(() => {
    if (!r || r.pensionAccount.room <= 0) return 0;
    const filled = calcYearEnd({ ...input, irp: input.irp + r.pensionAccount.room });
    return r.diffTotal - filled.diffTotal;
  }, [key, r]);

  const reset = () => {
    setState(defaultState());
  };
  const clearSaved = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* 무시 */
    }
    setSave(false);
    setState(defaultState());
  };

  const low = raw.totalSalary <= CARD.salarySplit;
  const diff = r?.diffTotal ?? 0;
  const tipList = r ? tips(input, r, extraIfPensionFilled) : [];

  return (
    <div className="stack yet-root">
      {/* ── 결과 (위에 고정) ── */}
      <section className="card yet-sticky" aria-live="polite">
        {r ? (
          <div className="stack" style={{ gap: 6 }}>
            <div className="yet-result">
              <span className="small muted">{diff < 0 ? '예상 환급액' : diff > 0 ? '예상 추가 납부액' : '예상 정산액'}</span>
              <span className={`big ${diff < 0 ? 'refund' : diff > 0 ? 'pay' : ''}`}>{diff === 0 ? '0원' : won(Math.abs(diff))}</span>
              <span className="small muted">지방소득세 포함</span>
            </div>
            <div className="small muted yet-detail">
              {diff < 0 ? `소득세 ${won(-r.diffIncomeTax)} + 지방소득세 ${won(-r.diffLocalTax)} 돌려받아요` : `소득세 ${won(r.diffIncomeTax)} + 지방소득세 ${won(r.diffLocalTax)}`}
              {' · '}결정세액 {won(r.decidedTax)} − 기납부세액 {won(r.prepaidTax)}
              {prepaidMode === 'estimate' && <span className="badge warn" style={{ marginLeft: 6 }}>기납부세액 어림값</span>}
              {' · '}{r.chosen.kind === 'standard' ? '표준세액공제 적용' : '특별공제 적용'}
            </div>
          </div>
        ) : (
          <div className="small muted">{issues.find((x) => x.level === 'error')?.message}</div>
        )}
        <p className="small muted" style={{ margin: '6px 0 0' }}>참고용 추정치이며 실제 금액은 회사 연말정산 결과와 다를 수 있어요.</p>
      </section>

      {issues.filter((x) => x.level === 'warn').map((x) => <div key={x.field} className="alert info small">{x.message}</div>)}

      {/* ── 1. 급여와 기납부세액 ── */}
      <Step n={1} title="급여와 이미 낸 세금" summary={r ? `총급여 ${won(r.totalSalary)} · 기납부 ${won(r.prepaidTax)}` : undefined} open>
        <div className="yet-grid">
          <Money id="yet-salary" label="총급여 (원)" value={raw.totalSalary} onChange={(v) => set({ totalSalary: v })} hint="연봉에서 식대 등 비과세를 뺀 금액. 원천징수영수증의 '총급여'" />
          <div className="field">
            기납부세액 (소득세)
            <Segmented<PrepaidMode> value={prepaidMode} onChange={(v) => setState((s) => ({ ...s, prepaidMode: v }))} options={[{ value: 'direct', label: '직접 입력' }, { value: 'estimate', label: '간이세액표로 어림' }]} />
            {prepaidMode === 'direct' ? (
              <Money label="" value={raw.prepaidTax} onChange={(v) => set({ prepaidTax: v })} />
            ) : (
              <span className="small">{won(estimatedPrepaid)} <span className="muted">(월 {won(estimatedPrepaid / 12)} × 12, 간이세액표 100%)</span></span>
            )}
          </div>
        </div>
        <ul className="small muted" style={{ margin: 0, paddingLeft: '1.2em' }}>
          <li>올해 급여명세서의 <b>소득세</b>(지방소득세 제외)를 1월부터 12월까지 더한 금액이에요.</li>
          <li>올해 회사를 옮겼다면 전 회사에서 받은 근로소득 원천징수영수증의 <b>'결정세액' 소득세 칸</b> 금액을 더하세요. 영수증의 기납부세액 '종(전)근무지' 줄에 적는 금액이에요.</li>
          <li>작년 원천징수영수증의 결정세액은 작년 세금이라 넣지 않아요. 상여금이 많거나 원천징수 비율(80·120%)을 바꿨다면 어림값과 차이가 커요.</li>
        </ul>
      </Step>

      {/* ── 2. 4대보험 ── */}
      <Step n={2} title="4대보험 (본인 부담분)" summary={r ? `국민연금 ${won(input.pension)} · 건강·고용 ${won(input.health + input.employment)}` : undefined}>
        <Segmented<InsuranceMode> value={insuranceMode} onChange={(v) => setState((s) => ({ ...s, insuranceMode: v, input: v === 'direct' ? { ...s.input, ...ins } : s.input }))} options={[{ value: 'auto', label: '총급여로 자동 계산' }, { value: 'direct', label: '직접 입력' }]} />
        {insuranceMode === 'auto' ? (
          <dl className="kv kv-2">
            <dt>국민연금</dt><dd>{won(ins.pension)}</dd>
            <dt>건강보험 + 장기요양</dt><dd>{won(ins.health)}</dd>
            <dt>고용보험</dt><dd>{won(ins.employment)}</dd>
          </dl>
        ) : (
          <div className="yet-grid">
            <Money label="국민연금" value={raw.pension} onChange={(v) => set({ pension: v })} />
            <Money label="건강보험 + 장기요양" value={raw.health} onChange={(v) => set({ health: v })} />
            <Money label="고용보험" value={raw.employment} onChange={(v) => set({ employment: v })} />
          </div>
        )}
        <p className="small muted" style={{ margin: 0 }}>
          자동 계산은 월급을 총급여 ÷ 12로 보고 2026년 요율(국민연금 4.75%, 건강 3.595%, 장기요양 건강보험료의 13.14%, 고용 0.9%)로 어림해요. 실제로는 보수월액 기준이라 다를 수 있으니 급여명세서 합계가 있으면 직접 넣으세요. 국민연금은 전액 소득공제, 건강·고용보험은 특별소득공제예요.
        </p>
      </Step>

      {/* ── 3. 인적공제·자녀 ── */}
      <Step n={3} title="부양가족과 자녀" summary={r ? `인적공제 ${won(r.personal.total)} · 자녀세액공제 ${won(r.child.total)}` : undefined}>
        <div className="row" style={{ gap: 18 }}>
          <Check checked={raw.spouse} onChange={(v) => set({ spouse: v })}>배우자 기본공제</Check>
        </div>
        <div className="yet-grid">
          <Count label="부양가족 (본인·배우자 제외)" value={raw.dependents} onChange={(v) => set({ dependents: v })} hint="소득금액 100만원 이하(근로소득만 있으면 총급여 500만원 이하). 자녀 20세 이하, 부모 60세 이상" />
          <Count label="그중 70세 이상 (본인·배우자 포함)" value={raw.elderly} onChange={(v) => set({ elderly: v })} hint="1956년 이전 출생. 1명당 100만원 추가" />
          <Count label="장애인 (본인·배우자 포함)" value={raw.disabled} onChange={(v) => set({ disabled: v })} hint="1명당 200만원 추가" />
        </div>
        <div className="row" style={{ gap: 18 }}>
          <Check checked={raw.woman} onChange={(v) => set({ woman: v })}>부녀자공제 (50만원)</Check>
          <Check checked={raw.singleParent} onChange={(v) => set({ singleParent: v })}>한부모공제 (100만원)</Check>
        </div>
        <p className="small muted" style={{ margin: 0 }}>부녀자: 근로소득금액 3천만원 이하 여성으로, 배우자가 있거나 배우자 없이 부양가족이 있는 세대주. 한부모: 배우자 없이 기본공제를 받는 자녀가 있는 경우(둘 다면 한부모만).</p>
        <div className="yet-grid">
          <Count label="자녀세액공제 자녀" value={raw.childCreditKids} onChange={(v) => set({ childCreditKids: v })} hint={`기본공제를 받는 자녀·손자녀 중 ${CHILD_CREDIT.latestBirthYear}년 이전 출생(2026년은 ${CHILD_CREDIT.minAge}세 이상, ${CHILD_CREDIT.excludedBirthYear}년생 제외)`} />
          <Count label="카드 공제 한도용 자녀" value={raw.cardKids} onChange={(v) => set({ cardKids: v })} max={5} hint="20세 이하 자녀·손자녀(장애인은 나이 무관). 다른 사람이 기본공제를 받으면 제외" />
        </div>
        <div className="field">
          2026년에 출산·입양 신고한 자녀
          <div className="row">
            <Count label="첫째" value={raw.births.first} onChange={(v) => setIn('births', { first: v })} max={3} />
            <Count label="둘째" value={raw.births.second} onChange={(v) => setIn('births', { second: v })} max={3} />
            <Count label="셋째 이상" value={raw.births.thirdPlus} onChange={(v) => setIn('births', { thirdPlus: v })} max={5} />
          </div>
          <span className="muted small" style={{ fontWeight: 400 }}>첫째 30만원, 둘째 50만원, 셋째 이상 70만원. 아기를 기본공제 부양가족에도 넣으세요.</span>
        </div>
      </Step>

      {/* ── 4. 신용카드 등 ── */}
      <Step n={4} title="신용카드·체크카드·현금영수증" summary={r ? (r.card.deduction > 0 ? `소득공제 ${won(r.card.deduction)}` : r.card.total > 0 ? `문턱까지 ${won(r.card.toThreshold)}` : '입력 없음') : undefined}>
        <div className="yet-grid">
          <Money label="신용카드" value={raw.card.credit} onChange={(v) => setCard({ credit: v })} hint="아래 전통시장·대중교통·도서 등은 빼고" />
          <Money label="체크카드·현금영수증" value={raw.card.debit} onChange={(v) => setCard({ debit: v })} hint="선불·직불 포함, 아래 항목은 빼고" />
          <Money label="전통시장" value={raw.card.market} onChange={(v) => setCard({ market: v })} hint="결제수단 상관없이 40%" />
          <Money label="대중교통" value={raw.card.transit} onChange={(v) => setCard({ transit: v })} hint="결제수단 상관없이 40%" />
          <Money label="도서·공연·박물관·영화·수영장·헬스장" value={raw.card.culture} onChange={(v) => setCard({ culture: v })} hint={low ? '총급여 7천만원 이하라 30%' : '총급여 7천만원 초과: 신용카드(15%)로 계산. 체크카드로 낸 몫은 체크 칸에'} />
        </div>
        {r && (
          <p className="small muted" style={{ margin: 0 }}>
            문턱(총급여의 25%) {won(r.card.minUse)} · 사용액 {won(r.card.total)} · 한도 {won(r.card.limit)}
            {r.card.extra > 0 && ` + 추가 ${won(r.card.extra)}`}. 공제율은 신용카드 15%, 체크·현금영수증 30%, 전통시장·대중교통 40%{low ? ', 도서·공연 등 30%' : ''}이고, 문턱만큼은 공제율이 낮은 신용카드 사용분부터 빼요.
          </p>
        )}
      </Step>

      {/* ── 5. 주택 ── */}
      <Step n={5} title="주택청약·월세" summary={r ? `청약 ${won(r.housingDeduction)} · 월세 ${won(r.rent.credit)}` : undefined}>
        <Check checked={raw.homeless} onChange={(v) => set({ homeless: v })}>무주택 세대의 세대주예요 (청약은 세대주의 배우자도 돼요)</Check>
        <div className="yet-grid">
          <Money label="주택청약종합저축 납입액" value={raw.housingSubscription} onChange={(v) => set({ housingSubscription: v })} hint={`총급여 ${man(HOUSING_SUBSCRIPTION.salaryLimit)} 이하. 연 ${man(HOUSING_SUBSCRIPTION.paymentCap)}까지 40% 소득공제`} />
          <Money label="월세 (1년 합계)" value={raw.rent} onChange={(v) => set({ rent: v })} hint={`총급여 ${man(RENT.salaryLimit)} 이하. 연 ${man(RENT.cap)}까지 ${raw.totalSalary <= RENT.highRateSalaryLimit ? '17%' : '15%'} 세액공제`} />
        </div>
        <p className="small muted" style={{ margin: 0 }}>청약은 은행에 무주택 확인서를 내야 공제돼요. 월세 세액공제는 표준세액공제와 함께 받을 수 없어서, 계산기가 둘 중 유리한 쪽을 골라요.</p>
      </Step>

      {/* ── 6. 연금계좌·보험료 ── */}
      <Step n={6} title="연금저축·IRP·보험료" summary={r ? `연금계좌 ${won(r.pensionAccount.credit)} · 보험료 ${won(r.chosen.kind === 'itemized' ? r.itemized.insuranceCredit : 0)}` : undefined}>
        <div className="yet-grid">
          <Money label="연금저축 납입액" value={raw.pensionSavings} onChange={(v) => set({ pensionSavings: v })} hint={`연 ${man(PENSION_ACCOUNT.savingsCap)}까지`} />
          <Money label="퇴직연금(IRP 등) 납입액" value={raw.irp} onChange={(v) => set({ irp: v })} hint={`연금저축과 합쳐 ${man(PENSION_ACCOUNT.totalCap)}까지`} />
          <Money label="보장성 보험료" value={raw.insurancePremium} onChange={(v) => set({ insurancePremium: v })} hint="연 100만원까지 12%" />
          <Money label="장애인전용 보장성 보험료" value={raw.disabledInsurancePremium} onChange={(v) => set({ disabledInsurancePremium: v })} hint="연 100만원까지 15%" />
        </div>
        <p className="small muted" style={{ margin: 0 }}>연금계좌는 총급여 {man(PENSION_ACCOUNT.highRateSalaryLimit)} 이하면 15%, 넘으면 12%예요. ISA 만기 자금을 연금계좌로 옮긴 금액의 추가 한도는 이 계산기에 넣지 않았어요.</p>
      </Step>

      {/* ── 7. 의료비 ── */}
      <Step n={7} title="의료비" summary={r ? `세액공제 ${won(r.medical.credit)} · 문턱 ${won(r.medical.threshold)}` : undefined}>
        <div className="yet-grid">
          <Money label="본인·65세 이상·6세 이하·장애인 등" value={raw.medical.special} onChange={(v) => setMedical({ special: v })} hint="한도 없음. 중증질환자·희귀난치성질환자·결핵환자 포함" />
          <Money label="그 밖의 부양가족" value={raw.medical.general} onChange={(v) => setMedical({ general: v })} hint={`연 ${man(MEDICAL.generalCap)} 한도`} />
          <Money label="미숙아·선천성이상아" value={raw.medical.premature} onChange={(v) => setMedical({ premature: v })} hint="20%" />
          <Money label="난임시술비" value={raw.medical.infertility} onChange={(v) => setMedical({ infertility: v })} hint="30%" />
        </div>
        <p className="small muted" style={{ margin: 0 }}>총급여의 3%를 넘는 금액부터 15%(미숙아 20%, 난임 30%) 공제돼요. 실손보험금으로 돌려받은 금액은 빼고, 안경·콘택트렌즈는 1명당 {man(MEDICAL.glassesCapPerPerson)}, 산후조리원은 출산 1회당 {man(MEDICAL.postpartumCapPerBirth)}까지만 넣으세요.</p>
      </Step>

      {/* ── 8. 교육비 ── */}
      <Step n={8} title="교육비" summary={r ? `세액공제 ${won(r.education.credit)}` : undefined}>
        <Money label="본인 교육비" value={raw.education.self} onChange={(v) => setEdu({ self: v })} hint="한도 없음 (대학원·직업훈련 수강료 포함)" />
        <PersonList label="취학 전 아동·초중고생" values={raw.education.school} update={(f) => setState((st) => ({ ...st, input: { ...st.input, education: { ...st.input.education, school: f(st.input.education.school) } } }))} cap={3_000_000} />
        <PersonList label="대학생" values={raw.education.college} update={(f) => setState((st) => ({ ...st, input: { ...st.input, education: { ...st.input.education, college: f(st.input.education.college) } } }))} cap={9_000_000} />
        <Money label="장애인 특수교육비" value={raw.education.disabledSpecial} onChange={(v) => setEdu({ disabledSpecial: v })} hint="한도 없음" />
        <p className="small muted" style={{ margin: 0 }}>15% 세액공제예요. 학원비는 취학 전 아동과, 2026년부터 초등 1·2학년의 예체능 학원·체육시설 수강료만 들어가요. 교복은 1명당 50만원, 현장체험학습은 30만원까지예요.</p>
      </Step>

      {/* ── 9. 기부금 ── */}
      <Step n={9} title="기부금" summary={r ? `세액공제 ${won(r.donation.credit + r.donation.political + r.donation.hometown)}` : undefined}>
        <div className="yet-grid">
          <Money label="고향사랑기부금" value={raw.donation.hometown} onChange={(v) => setDon({ hometown: v })} hint="10만원까지 전액, 10~20만원 40%, 그 위 15% (2천만원까지)" />
          <Money label="정치자금기부금" value={raw.donation.political} onChange={(v) => setDon({ political: v })} hint="10만원까지 전액(110분의 100), 넘는 금액 15%" />
          <Money label="특례기부금" value={raw.donation.special} onChange={(v) => setDon({ special: v })} hint="국가·지자체, 재해 구호, 사립학교 등" />
          <Money label="일반기부금 (종교단체 외)" value={raw.donation.general} onChange={(v) => setDon({ general: v })} hint="사회복지단체 등" />
          <Money label="일반기부금 (종교단체)" value={raw.donation.religious} onChange={(v) => setDon({ religious: v })} />
        </div>
        <p className="small muted" style={{ margin: 0 }}>특례·일반기부금은 합계의 15%(1천만원 넘는 부분 30%)예요. 일반기부금은 소득금액의 30%(종교단체는 10%)까지만 들어가고, 넘은 금액은 10년 동안 이월돼요. 특별재난지역 고향사랑기부금의 30% 공제는 계산하지 않아요.</p>
      </Step>

      {/* ── 단계별 계산 내역 ── */}
      {r && (
        <section className="card stack" id="yet-breakdown">
          <h2 style={{ margin: 0 }}>단계별 계산 내역</h2>
          <div style={{ overflowX: 'auto' }}>
            <table className="table yet-table">
              <thead>
                <tr><th>항목</th><th className={r.chosen.kind === 'itemized' ? 'on' : ''}>특별공제{r.chosen.kind === 'itemized' && ' ✓'}</th><th className={r.chosen.kind === 'standard' ? 'on' : ''}>표준세액공제{r.chosen.kind === 'standard' && ' ✓'}</th></tr>
              </thead>
              <tbody>
                <tr><th>총급여</th><td colSpan={2}>{won(r.totalSalary)}</td></tr>
                <tr><th>− 근로소득공제</th><td colSpan={2}>{won(r.earnedDeduction)}</td></tr>
                <tr><th>= 근로소득금액</th><td colSpan={2}>{won(r.earnedIncome)}</td></tr>
                <tr><th>− 인적공제</th><td colSpan={2}>{won(r.personal.total)}</td></tr>
                <tr><th>− 연금보험료공제 (국민연금)</th><td colSpan={2}>{won(r.pensionDeduction)}</td></tr>
                <tr><th>− 주택청약 소득공제</th><td colSpan={2}>{won(r.housingDeduction)}</td></tr>
                <tr><th>− 신용카드 등 소득공제</th><td colSpan={2}>{won(r.card.deduction)}</td></tr>
                {LINES.map((l) => (
                  <tr key={l.key} className={l.sign === '=' ? 'sum' : ''}>
                    <th>{l.sign ? `${l.sign} ` : ''}{l.label}</th>
                    <td>{won(r.itemized[l.key as keyof Scenario] as number)}</td>
                    <td>{won(r.standard[l.key as keyof Scenario] as number)}</td>
                  </tr>
                ))}
                <tr><th>− 기납부세액</th><td colSpan={2}>{won(r.prepaidTax)}</td></tr>
                <tr className="sum"><th>= 소득세 차감 (10원 미만 버림)</th><td colSpan={2}>{won(r.diffIncomeTax)}</td></tr>
                <tr><th>지방소득세 (결정 {won(r.localDecided)} − 기납부 {won(r.localPrepaid)})</th><td colSpan={2}>{won(r.diffLocalTax)}</td></tr>
                <tr className="sum"><th>합계 (음수면 환급)</th><td colSpan={2}>{won(r.diffTotal)}</td></tr>
              </tbody>
            </table>
          </div>
          {tipList.length > 0 && (
            <ul className="small" style={{ margin: 0, paddingLeft: '1.2em' }}>
              {tipList.map((t) => <li key={t}>{t}</li>)}
            </ul>
          )}
        </section>
      )}

      <section className="card stack">
        <div className="row" style={{ alignItems: 'center', gap: 16 }}>
          <Check checked={save} onChange={(v) => { setSave(v); if (!v) { try { localStorage.removeItem(STORAGE_KEY); } catch { /* 무시 */ } } }}>이 브라우저에 입력값 저장</Check>
          <button type="button" className="btn btn-sm" onClick={clearSaved}>저장한 값 지우기</button>
          <button type="button" className="btn btn-sm" onClick={reset}>처음부터 다시</button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          입력값은 서버로 보내지 않고 이 브라우저 안에서만 계산해요. 저장을 켜면 이 기기의 브라우저(localStorage)에만 남고, '저장한 값 지우기'로 바로 지울 수 있어요.
          요율·한도는 국가법령정보센터 원문으로 {CHECKED_ON}에 확인한 2026년 귀속 기준이에요.
        </p>
      </section>
    </div>
  );
}
