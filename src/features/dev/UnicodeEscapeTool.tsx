// 유니코드 이스케이프 변환
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import { ESCAPE_FORMATS, UNESCAPE_LABEL, escapeText, unescapeText, type UnescapeKind } from '@/lib/unicodeEscape';

type Dir = 'encode' | 'decode';
interface Opts {
  dir: Dir;
  all: boolean;
  lowercase: boolean;
  controls: boolean;
  css: boolean;
}
const DEFAULTS: Opts = { dir: 'encode', all: false, lowercase: false, controls: true, css: false };
const STORE_KEY = 'toolbox:unicode-escape';
const fmt = (n: number) => n.toLocaleString('ko-KR');
const SAMPLE_TEXT = "안녕하세요 Toolbox 😀 café";
const SAMPLE_ESC = '\\uC548\\uB155\\uD558\\uC138\\uC694 &#x1F600; caf&#233; \\u{1F44D}';

export default function UnicodeEscapeTool() {
  const [input, setInput] = useState('');
  const [o, setO] = useState<Opts>(DEFAULTS);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
      if (saved && typeof saved === 'object') setO({ ...DEFAULTS, ...saved });
    } catch {
      /* 기본값 */
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(o));
    } catch {
      /* 사생활 보호 모드 등 */
    }
  }, [o]);
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setO((p) => ({ ...p, [k]: v }));

  const src = useDeferredValue(input);
  const encoded = useMemo(() => (o.dir === 'encode' && src ? ESCAPE_FORMATS.map((f) => ({ ...f, ...escapeText(src, f.id, { all: o.all, lowercase: o.lowercase }) })) : []), [src, o.dir, o.all, o.lowercase]);
  const decoded = useMemo(() => (o.dir === 'decode' && src ? unescapeText(src, { controls: o.controls, css: o.css }) : null), [src, o.dir, o.controls, o.css]);
  const found = decoded ? (Object.entries(decoded.counts) as [UnescapeKind, number][]) : [];
  const nonAscii = useMemo(() => [...src].filter((c) => c.codePointAt(0)! > 0x7e).length, [src]);

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'center', gap: 12 }}>
        <Segmented<Dir> value={o.dir} onChange={(v) => set('dir', v)} options={[{ value: 'encode', label: '글 → 이스케이프' }, { value: 'decode', label: '이스케이프 → 글' }]} />
        <button type="button" className="btn btn-sm" onClick={() => setInput(o.dir === 'encode' ? SAMPLE_TEXT : SAMPLE_ESC)}>예시 넣기</button>
        <button type="button" className="btn btn-sm" disabled={!input} onClick={() => setInput('')}>지우기</button>
      </div>

      <div className="row" style={{ alignItems: 'center', gap: 16 }}>
        {o.dir === 'encode' ? (
          <>
            <label className="check"><input type="checkbox" checked={o.all} onChange={(e) => set('all', e.target.checked)} /> 모든 글자 바꾸기 (끄면 ASCII 밖 글자만)</label>
            <label className="check"><input type="checkbox" checked={o.lowercase} onChange={(e) => set('lowercase', e.target.checked)} /> 16진수 소문자</label>
          </>
        ) : (
          <>
            <label className="check"><input type="checkbox" checked={o.controls} onChange={(e) => set('controls', e.target.checked)} /> \n·\t 같은 이스케이프도 풀기</label>
            <label className="check"><input type="checkbox" checked={o.css} onChange={(e) => set('css', e.target.checked)} /> CSS 이스케이프(\AC00)도 풀기</label>
          </>
        )}
      </div>

      <label className="field">
        {o.dir === 'encode' ? '바꿀 글' : '풀 글 (\\uXXXX, \\u{…}, &#x…;, \\xHH, U&\'…\', UNISTR(…) 등)'}
        <textarea
          className="input mono"
          style={{ minHeight: 140, fontWeight: 400 }}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          spellCheck={false}
          placeholder={o.dir === 'encode' ? '한글·이모지가 든 글을 붙여 넣으세요' : '\\uD55C\\uAE00 처럼 이스케이프된 글을 붙여 넣으세요'}
        />
      </label>

      {o.dir === 'encode' && src && (
        <>
          <p className="muted small" style={{ margin: 0 }}>
            {o.all ? `모든 글자 ${fmt([...src].length)}개를 바꿨어요.` : nonAscii ? `ASCII 밖 글자 ${fmt(nonAscii)}개를 바꿨어요.` : 'ASCII 밖 글자가 없어서 그대로예요. 다 바꾸려면 위에서 \'모든 글자 바꾸기\'를 켜세요.'}
          </p>
          <div className="ue-grid">
            {encoded.map((e) => (
              <section key={e.id} className="card ue-card">
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>
                    <b>{e.label}</b> <code className="muted small">{e.example}</code>
                  </span>
                  <CopyButton text={e.text} />
                </div>
                <pre className="ue-out mono">{e.text}</pre>
                {e.id === 'mssql' && e.supplementary > 0 && (
                  <p className="small" style={{ margin: 0, color: 'var(--danger)' }}>
                    0xFFFF를 넘는 글자(이모지 등) {fmt(e.supplementary)}개는 데이터 정렬이 SC(보조 문자 지원)가 아니면 NCHAR()가 NULL을 돌려줘요.
                  </p>
                )}
                {e.id === 'mysql' && <p className="muted small" style={{ margin: 0 }}>글 전체를 UTF-8 바이트 16진수로 적어요 (ASCII도 포함).</p>}
              </section>
            ))}
          </div>
        </>
      )}

      {o.dir === 'decode' && decoded && (
        <section className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="small">
              {found.length ? (
                <>
                  찾은 이스케이프: {found.map(([k, n]) => `${UNESCAPE_LABEL[k]} ${fmt(n)}개`).join(', ')}
                </>
              ) : (
                <span className="muted">풀 이스케이프를 찾지 못했어요.</span>
              )}
            </span>
            <CopyButton text={decoded.text} />
          </div>
          <textarea className="input" style={{ minHeight: 140, fontWeight: 400 }} readOnly value={decoded.text} aria-label="푼 글" />
          {decoded.lone > 0 && <p className="small" style={{ margin: 0, color: 'var(--danger)' }}>짝이 없는 서로게이트나 범위 밖 값 {fmt(decoded.lone)}개는 �로 바꿨어요.</p>}
        </section>
      )}
    </div>
  );
}
