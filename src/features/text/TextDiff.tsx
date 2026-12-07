// 텍스트 비교: 줄 단위(좌우 나란히, 바뀐 줄은 단어 강조) / 단어 / 글자
import { Fragment, useMemo, useState } from 'react';
import Segmented from '@/components/ui/Segmented';
import { diffInline, diffLinesSideBySide, lineStats, type DiffMode, type InlinePart, type SideRow } from '@/lib/textDiff';

/** 바뀐 줄 안에서 어느 단어가 바뀌었는지 강조 */
function Inline({ parts, side }: { parts: InlinePart[]; side: 'left' | 'right' }) {
  return (
    <>
      {parts.map((p, i) =>
        p.type === 'same' ? (
          <Fragment key={i}>{p.value}</Fragment>
        ) : (side === 'left' && p.type === 'removed') || (side === 'right' && p.type === 'added') ? (
          <mark key={i} className={p.type === 'removed' ? 'diff-del' : 'diff-ins'}>{p.value}</mark>
        ) : null,
      )}
    </>
  );
}

/** 같은 줄을 접을 때: 바뀐 줄 앞뒤 context줄만 남기고 나머지는 '⋯'로 */
function collapse(rows: SideRow[], context = 2): (SideRow | 'gap')[] {
  const keep = rows.map(() => false);
  rows.forEach((r, i) => {
    if (r.type !== 'same') for (let k = Math.max(0, i - context); k <= Math.min(rows.length - 1, i + context); k++) keep[k] = true;
  });
  const out: (SideRow | 'gap')[] = [];
  rows.forEach((r, i) => {
    if (keep[i]) out.push(r);
    else if (out[out.length - 1] !== 'gap') out.push('gap');
  });
  return out;
}

export default function TextDiff() {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [mode, setMode] = useState<DiffMode>('line');
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [folded, setFolded] = useState(false);

  const opts = { ignoreWhitespace, ignoreCase };
  const rows = useMemo(() => (mode === 'line' ? diffLinesSideBySide(a, b, opts) : []), [a, b, mode, ignoreWhitespace, ignoreCase]);
  const inline = useMemo(() => (mode !== 'line' ? diffInline(a, b, mode, opts) : []), [a, b, mode, ignoreCase]);
  const stats = lineStats(rows);
  const shown = folded ? collapse(rows) : rows;
  const identical = a !== '' || b !== '' ? (mode === 'line' ? rows.every((r) => r.type === 'same') : inline.every((p) => p.type === 'same')) : false;

  return (
    <div className="stack">
      <div className="grid-2">
        <label className="field">
          원본
          <textarea className="input mono" value={a} onChange={(e) => setA(e.target.value)} spellCheck={false} />
        </label>
        <label className="field">
          비교할 글
          <textarea className="input mono" value={b} onChange={(e) => setB(e.target.value)} spellCheck={false} />
        </label>
      </div>
      <div className="row" style={{ alignItems: 'center', gap: 16 }}>
        <Segmented<DiffMode> value={mode} onChange={setMode} options={[{ value: 'line', label: '줄 단위' }, { value: 'word', label: '단어 단위' }, { value: 'char', label: '글자 단위' }]} />
        {mode === 'line' && <label className="check"><input type="checkbox" checked={ignoreWhitespace} onChange={(e) => setIgnoreWhitespace(e.target.checked)} /> 공백 차이 무시</label>}
        <label className="check"><input type="checkbox" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} /> 대소문자 무시</label>
        {mode === 'line' && <label className="check"><input type="checkbox" checked={folded} onChange={(e) => setFolded(e.target.checked)} /> 같은 줄 접기</label>}
        <button type="button" className="btn btn-sm" onClick={() => { setA(b); setB(a); }}>⇄ 좌우 바꾸기</button>
      </div>

      {identical && <div className="alert ok">두 글이 같아요</div>}

      {mode === 'line' && rows.length > 0 && !identical && (
        <section className="card stack">
          <p className="small" style={{ margin: 0 }}>
            <span style={{ color: 'var(--success)' }}>+{stats.added}줄 추가</span> · <span style={{ color: 'var(--danger)' }}>−{stats.removed}줄 삭제</span> · {stats.changed}줄 변경 · {stats.same}줄 같음
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table className="diff-table mono">
              <tbody>
                {shown.map((r, i) =>
                  r === 'gap' ? (
                    <tr key={`g${i}`} className="diff-gap"><td colSpan={4}>⋯</td></tr>
                  ) : (
                    <tr key={i} className={`diff-${r.type}`}>
                      <td className="ln">{r.left?.no ?? ''}</td>
                      <td className={r.left && r.type !== 'same' ? 'side del' : 'side'}>
                        {r.type === 'changed' ? <Inline parts={diffInline(r.left!.text, r.right!.text, 'word', opts)} side="left" /> : r.left?.text}
                      </td>
                      <td className="ln">{r.right?.no ?? ''}</td>
                      <td className={r.right && r.type !== 'same' ? 'side ins' : 'side'}>
                        {r.type === 'changed' ? <Inline parts={diffInline(r.left!.text, r.right!.text, 'word', opts)} side="right" /> : r.right?.text}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {mode !== 'line' && inline.length > 0 && !identical && (
        <section className="card">
          <pre className="mono" style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 14 }}>
            {inline.map((p, i) =>
              p.type === 'same' ? <Fragment key={i}>{p.value}</Fragment> : <mark key={i} className={p.type === 'added' ? 'diff-ins' : 'diff-del'}>{p.value}</mark>,
            )}
          </pre>
        </section>
      )}
    </div>
  );
}
