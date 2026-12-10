// 비밀번호 생성기
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import {
  SYMBOL_PRESETS,
  averageCrackSeconds,
  charSets,
  checkOptions,
  checkPassword,
  countPasswords,
  cryptoRand32,
  defaultPasswordOptions,
  generatePassword,
  humanDuration,
  log2Big,
  type PasswordOptions,
  type SymbolPreset,
} from '@/lib/password';

const STORE_KEY = 'toolbox:password';
/** 평균 시간 계산에 쓰는 가정: 초당 1조(10^12)번 대입 */
const RATE = 1e12;
const PROBLEM_TEXT = {
  'no-chars': '쓸 글자가 없어요. 글자 종류를 하나 이상 고르세요.',
  'no-letters': "'첫 글자는 영문자로'를 쓰려면 대문자나 소문자를 고르세요.",
  'too-short': '길이가 고른 글자 종류 수보다 짧아서 종류마다 하나씩 넣을 수 없어요.',
} as const;

/**
 * 숫자 칸: 치는 동안엔 글자 그대로 두고(12를 치려다 1에서 최솟값으로 바뀌지 않게), 범위 안의 값만 바로 반영, 칸을 떠날 때 범위로 맞춘다
 */
function NumberField({ value, min, max, onChange, label, width = 80 }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string; width?: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      className="input"
      type="number"
      min={min}
      max={max}
      value={text}
      aria-label={label}
      style={{ width }}
      onChange={(e) => {
        setText(e.target.value);
        const n = Math.floor(Number(e.target.value));
        if (e.target.value !== '' && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => {
        const n = Math.min(max, Math.max(min, Math.floor(Number(text)) || min));
        setText(String(n));
        onChange(n);
      }}
    />
  );
}

/** 글자 종류마다 색을 달리해 보여 준다 (숫자·기호 구분) */
function Colored({ pw }: { pw: string }) {
  return (
    <>
      {[...pw].map((c, i) => (
        <span key={i} className={/\d/.test(c) ? 'pw-d' : /[A-Za-z]/.test(c) ? undefined : 'pw-s'}>
          {c}
        </span>
      ))}
    </>
  );
}

export default function PasswordTool() {
  const [o, setO] = useState<PasswordOptions>(defaultPasswordOptions);
  const [count, setCount] = useState(5);
  const [list, setList] = useState<string[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
      if (saved?.o) setO({ ...defaultPasswordOptions, ...saved.o });
      if (Number.isInteger(saved?.count)) setCount(Math.min(20, Math.max(1, saved.count)));
    } catch {
      /* 기본값 */
    }
    loaded.current = true;
  }, []);
  // 옵션만 기억한다 (만든 비밀번호는 저장하지 않는다)
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ o, count }));
    } catch {
      /* 사생활 보호 모드 등 */
    }
  }, [o, count]);

  const set = <K extends keyof PasswordOptions>(k: K, v: PasswordOptions[K]) => setO((p) => ({ ...p, [k]: v }));
  const problem = checkOptions(o);

  const regenerate = useCallback(() => {
    if (checkOptions(o)) {
      setList([]);
      return;
    }
    const rand = cryptoRand32();
    setList(Array.from({ length: count }, () => generatePassword(o, rand)));
  }, [o, count]);
  // 처음 그릴 때(브라우저에서만)와 옵션이 바뀔 때 새로 만든다
  useEffect(() => regenerate(), [regenerate]);

  const strength = useMemo(() => {
    const n = countPasswords(o);
    if (n <= 0n) return null;
    return { bits: log2Big(n), poolSize: charSets(o).pool.length, time: humanDuration(averageCrackSeconds(n, RATE)) };
  }, [o]);

  return (
    <div className="stack">
      <section className="card pw-opts">
        <div className="field">
          <span>길이 <b>{o.length}</b>자</span>
          <div className="row" style={{ alignItems: 'center', gap: 10 }}>
            <input type="range" min={4} max={64} value={Math.min(o.length, 64)} onChange={(e) => set('length', Number(e.target.value))} style={{ flex: 1 }} aria-label="길이 슬라이더" />
            <NumberField value={o.length} min={4} max={128} onChange={(n) => set('length', n)} label="길이" />
          </div>
        </div>
        <div className="field">
          만들 개수
          <NumberField value={count} min={1} max={20} onChange={setCount} label="만들 개수" />
        </div>
        <fieldset>
          <legend>글자 종류</legend>
          <label className="check"><input type="checkbox" checked={o.upper} onChange={(e) => set('upper', e.target.checked)} /> 대문자 (A-Z)</label>
          <label className="check"><input type="checkbox" checked={o.lower} onChange={(e) => set('lower', e.target.checked)} /> 소문자 (a-z)</label>
          <label className="check"><input type="checkbox" checked={o.digits} onChange={(e) => set('digits', e.target.checked)} /> 숫자 (0-9)</label>
          <label className="check"><input type="checkbox" checked={o.symbols} onChange={(e) => set('symbols', e.target.checked)} /> 기호</label>
          {o.symbols && (
            <>
              <select className="input" value={o.symbolPreset} onChange={(e) => set('symbolPreset', e.target.value as SymbolPreset)} aria-label="기호 세트">
                {(Object.keys(SYMBOL_PRESETS) as (keyof typeof SYMBOL_PRESETS)[]).map((k) => (
                  <option key={k} value={k}>{SYMBOL_PRESETS[k].label}</option>
                ))}
                <option value="custom">직접 입력</option>
              </select>
              {o.symbolPreset === 'custom' ? (
                <input className="input mono" value={o.customSymbols} onChange={(e) => set('customSymbols', e.target.value)} placeholder="쓸 기호만 적기 (예: !@#-_)" aria-label="쓸 기호" />
              ) : (
                <code className="small muted">{SYMBOL_PRESETS[o.symbolPreset].chars}</code>
              )}
            </>
          )}
        </fieldset>
        <fieldset>
          <legend>규칙</legend>
          <label className="check"><input type="checkbox" checked={o.requireEach} onChange={(e) => set('requireEach', e.target.checked)} /> 고른 종류마다 하나 이상</label>
          <label className="check"><input type="checkbox" checked={o.letterFirst} onChange={(e) => set('letterFirst', e.target.checked)} /> 첫 글자는 영문자로</label>
          <label className="check"><input type="checkbox" checked={o.excludeAmbiguous} onChange={(e) => set('excludeAmbiguous', e.target.checked)} /> 헷갈리는 글자 빼기 (0 O o 1 l I |)</label>
        </fieldset>
      </section>

      {problem ? (
        <div className="alert error">{PROBLEM_TEXT[problem]}</div>
      ) : (
        <section className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            {strength && (
              <span className="small">
                글자 {strength.poolSize}종 · 경우의 수 약 2<sup>{Math.floor(strength.bits)}</sup> (<b>{strength.bits.toFixed(1)}비트</b>) · 초당 1조 번 대입해도 평균 <b>{strength.time}</b>
              </span>
            )}
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn btn-sm btn-primary" onClick={regenerate}>다시 만들기</button>
              {list.length > 1 && <CopyButton text={list.join('\n')} label="모두 복사" />}
            </div>
          </div>
          <ul className="pw-list">
            {list.map((pw, i) => {
              const c = checkPassword(pw);
              return (
                <li key={i}>
                  <div className="pw-row">
                    <code className="pw-text">
                      <Colored pw={pw} />
                    </code>
                    <CopyButton text={pw} />
                  </div>
                  <div className="pw-badges">
                    <span className={`badge ${c.mysqlMedium ? 'ok' : ''}`} title="MySQL validate_password MEDIUM 정책 기본값: 8자 이상, 대·소문자·숫자·특수문자 각 1개 이상">MySQL MEDIUM {c.mysqlMedium ? '통과' : '미달'}</span>
                    <span className={`badge ${c.oracleUnquoted ? 'ok' : ''}`} title="영문자로 시작하고 영문·숫자·_ $ #만 있으면 Oracle에서 큰따옴표 없이 쓸 수 있어요">Oracle {c.oracleUnquoted ? '따옴표 없이 됨' : '큰따옴표 필요'}</span>
                    <span className={`badge ${c.urlSafe ? 'ok' : ''}`} title="영문·숫자·- . _ ~ 만 있으면 접속 URL에 퍼센트 인코딩 없이 넣을 수 있어요 (RFC 3986)">URL {c.urlSafe ? '그대로 됨' : '인코딩 필요'}</span>
                    <span className={`badge ${c.optionFileSafe ? 'ok' : ''}`} title="my.cnf에서 # 은 주석이 시작돼서 값을 따옴표로 감싸야 하고, \ 는 \s·\n 같은 이스케이프로 읽혀서 \\로 적어야 해요">my.cnf {c.optionFileSafe ? '그대로 됨' : '손봐야 함'}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
