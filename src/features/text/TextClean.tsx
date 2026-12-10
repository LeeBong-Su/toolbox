// 텍스트 정리: 줄바꿈 합치기·공백 정리·빈 줄·중복 줄·정렬·찾아 바꾸기·줄 꾸미기
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob } from '@/lib/download';
import { cleanPresets, cleanText, defaultCleanOptions, type BlankMode, type CaseMode, type CleanOptions, type JoinGlue, type SortMode } from '@/lib/textClean';

const STORE_KEY = 'toolbox:text-clean';

const PRESETS: { key: keyof typeof cleanPresets; label: string; title: string }[] = [
  { key: 'pdf', label: 'PDF에서 복사한 글', title: '중간에 끊긴 줄을 문단으로 잇고 공백·빈 줄 정리' },
  { key: 'list', label: '목록 정리', title: '앞뒤 공백·빈 줄·중복을 없애고 가나다순' },
  { key: 'sqlIn', label: 'SQL IN 목록', title: "한 줄에 하나씩 있는 값을 'a', 'b', 'c'로" },
];

export default function TextClean() {
  const [input, setInput] = useState('');
  const [opt, setOpt] = useState<CleanOptions>(defaultCleanOptions);
  const loaded = useRef(false);

  // 고른 옵션은 이 브라우저에 기억해 둔다 (처음 그릴 때는 기본값 → 불러온 뒤 덮어쓴다: 서버 HTML과 맞추려고)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
      if (saved && typeof saved === 'object') setOpt({ ...defaultCleanOptions, ...saved });
    } catch {
      /* 저장값이 깨졌으면 기본값 */
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(opt));
    } catch {
      /* 사생활 보호 모드 등 */
    }
  }, [opt]);

  const set = <K extends keyof CleanOptions>(k: K, v: CleanOptions[K]) => setOpt((o) => ({ ...o, [k]: v }));
  const applyPreset = (p: Partial<CleanOptions>) => setOpt((o) => ({ ...defaultCleanOptions, find: o.find, replace: o.replace, regex: o.regex, ignoreCase: o.ignoreCase, ...p }));

  // 긴 글을 붙여 넣어도 타자가 밀리지 않게 계산은 한 박자 늦게
  const deferred = useDeferredValue(input);
  const r = useMemo(() => cleanText(deferred, opt), [deferred, opt]);
  const out = input ? r.text : '';
  const s = r.stats;
  const nothingOn = JSON.stringify({ ...opt, separator: '' }) === JSON.stringify({ ...defaultCleanOptions, separator: '' });

  const check = (k: keyof CleanOptions, label: string) => (
    <label className="check">
      <input type="checkbox" checked={opt[k] as boolean} onChange={(e) => set(k, e.target.checked as never)} /> {label}
    </label>
  );

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'center', gap: 6 }}>
        <span className="muted small" style={{ marginRight: 4 }}>빠른 설정</span>
        {PRESETS.map((p) => (
          <button key={p.key} type="button" className="btn btn-sm" title={p.title} onClick={() => applyPreset(cleanPresets[p.key])}>
            {p.label}
          </button>
        ))}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpt(defaultCleanOptions)} disabled={nothingOn}>
          모두 끄기
        </button>
      </div>

      <div className="grid-2">
        <label className="field">
          원문
          <textarea className="input tc-text" value={input} onChange={(e) => setInput(e.target.value)} placeholder="정리할 글을 붙여 넣으세요" spellCheck={false} />
        </label>
        <label className="field">
          결과
          <textarea className="input tc-text" value={out} readOnly spellCheck={false} placeholder={nothingOn ? '아래에서 정리할 방법을 고르거나 빠른 설정을 누르세요' : ''} />
        </label>
      </div>

      {r.error && <div className="alert error">{r.error}</div>}
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="muted small tc-stats">
          {input
            ? [
                `${s.linesIn.toLocaleString('ko-KR')}줄 → ${s.linesOut.toLocaleString('ko-KR')}줄`,
                `글자 ${s.charsIn.toLocaleString('ko-KR')} → ${s.charsOut.toLocaleString('ko-KR')}`,
                s.joined > 0 && `합친 줄바꿈 ${s.joined.toLocaleString('ko-KR')}개`,
                s.duplicates > 0 && `지운 중복 ${s.duplicates.toLocaleString('ko-KR')}줄`,
                opt.find && `바꾼 곳 ${s.replaced.toLocaleString('ko-KR')}개`,
              ]
                .filter(Boolean)
                .join(' · ')
            : '글을 붙여 넣으면 바로 정리돼요. 입력한 글은 서버로 보내지 않아요.'}
        </span>
        <div className="row">
          <CopyButton text={out} label="결과 복사" />
          <button type="button" className="btn btn-sm" disabled={!input || out === input} onClick={() => setInput(out)} title="결과를 원문 칸으로 옮겨 이어서 정리">
            결과를 원문으로
          </button>
          <button type="button" className="btn btn-sm" disabled={!out} onClick={() => downloadBlob(new Blob([out], { type: 'text/plain;charset=utf-8' }), 'cleaned.txt')}>
            .txt로 저장
          </button>
          <button type="button" className="btn btn-sm" disabled={!input} onClick={() => setInput('')}>
            지우기
          </button>
        </div>
      </div>

      <section className="card tc-opts">
        <fieldset>
          <legend>줄바꿈</legend>
          {check('joinLines', '문단 안의 줄바꿈 합치기')}
          {opt.joinLines && (
            <>
              <Segmented<JoinGlue> value={opt.joinGlue} onChange={(v) => set('joinGlue', v)} options={[{ value: 'space', label: '띄어서 잇기' }, { value: 'hangul', label: '한글 사이는 붙이기' }]} />
              {check('keepSentenceEnd', '마침표·물음표로 끝난 줄은 줄바꿈 남기기')}
              <p className="muted small">빈 줄과 목록 기호(-, •, 1., 가., ①)로 시작하는 줄에서는 줄을 바꿔요.</p>
            </>
          )}
        </fieldset>

        <fieldset>
          <legend>공백·빈 줄</legend>
          {check('trimLines', '줄 앞뒤 공백 지우기')}
          {check('collapseSpaces', '이어진 공백을 하나로')}
          {check('specialSpaces', '특수 공백 정리 (NBSP·전각·폭 없는 공백)')}
          <div className="field">
            빈 줄
            <Segmented<BlankMode> value={opt.blank} onChange={(v) => set('blank', v)} options={[{ value: 'keep', label: '그대로' }, { value: 'collapse', label: '여러 개를 하나로' }, { value: 'remove', label: '모두 지우기' }]} />
          </div>
        </fieldset>

        <fieldset>
          <legend>줄 정리</legend>
          <div className="row" style={{ gap: 12 }}>
            {check('dedupe', '중복 줄 지우기')}
            {opt.dedupe && check('dedupeIgnoreCase', '대소문자 무시')}
          </div>
          <div className="field">
            정렬
            <Segmented<SortMode> value={opt.sort} onChange={(v) => set('sort', v)} options={[{ value: 'none', label: '그대로' }, { value: 'asc', label: '오름차순' }, { value: 'desc', label: '내림차순' }, { value: 'reverse', label: '거꾸로' }]} />
          </div>
          <div className="field">
            영문 대소문자
            <Segmented<CaseMode> value={opt.caseMode} onChange={(v) => set('caseMode', v)} options={[{ value: 'none', label: '그대로' }, { value: 'upper', label: '대문자' }, { value: 'lower', label: '소문자' }]} />
          </div>
        </fieldset>

        <fieldset>
          <legend>찾아 바꾸기</legend>
          <label className="field">
            찾을 글자
            <input className="input mono" value={opt.find} onChange={(e) => set('find', e.target.value)} placeholder={opt.regex ? '예: (\\d+)-(\\d+)' : '예: ㈜'} spellCheck={false} />
          </label>
          <label className="field">
            바꿀 글자
            <input className="input mono" value={opt.replace} onChange={(e) => set('replace', e.target.value)} placeholder={opt.regex ? '예: $1~$2 (비우면 지우기)' : '비우면 지우기'} spellCheck={false} />
          </label>
          <div className="row" style={{ gap: 12 }}>
            {check('regex', '정규식')}
            {check('ignoreCase', '대소문자 무시')}
          </div>
          <p className="muted small">다른 정리보다 먼저 원문에 적용돼요. 쪽 번호·머리말 줄을 먼저 지우고 줄을 이을 때 좋아요.</p>
        </fieldset>

        <fieldset>
          <legend>줄 꾸미기</legend>
          <div className="row" style={{ gap: 8 }}>
            <label className="field grow">
              줄 앞에 붙이기
              <input className="input mono" value={opt.prefix} onChange={(e) => set('prefix', e.target.value)} spellCheck={false} />
            </label>
            <label className="field grow">
              줄 뒤에 붙이기
              <input className="input mono" value={opt.suffix} onChange={(e) => set('suffix', e.target.value)} spellCheck={false} />
            </label>
          </div>
          {check('escapeQuote', "값 안의 ' 를 ''로 (SQL 문자열)")}
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            {check('joinAll', '한 줄로 잇기')}
            {opt.joinAll && (
              <label className="field" style={{ flex: '0 1 140px' }}>
                구분자 (\t는 탭)
                <input className="input mono" value={opt.separator} onChange={(e) => set('separator', e.target.value)} spellCheck={false} />
              </label>
            )}
          </div>
        </fieldset>
      </section>
    </div>
  );
}
