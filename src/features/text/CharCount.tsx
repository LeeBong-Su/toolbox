// 글자 수 세기
import { useMemo, useState } from 'react';
import { textStats } from '@/lib/text';

export default function CharCount() {
  const [text, setText] = useState('');
  const [limit, setLimit] = useState('');
  const s = useMemo(() => textStats(text), [text]);
  const lim = Number(limit) || 0;

  const stats: [string, number][] = [
    ['공백 포함', s.chars],
    ['공백 제외', s.charsNoSpace],
    ['단어', s.words],
    ['줄', s.lines],
    ['UTF-8 바이트', s.utf8Bytes],
    ['완성형 바이트', s.eucKrBytes],
  ];

  return (
    <div className="stack">
      <section className="card stack">
        <textarea className="input" style={{ minHeight: 260 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="여기에 글을 붙여 넣으세요" aria-label="입력 텍스트" />
        <div className="stat-grid">
          {stats.map(([label, v]) => (
            <div className="stat" key={label}>
              <div className="label">{label}</div>
              <div className="value">{v.toLocaleString('ko-KR')}</div>
            </div>
          ))}
        </div>
        <div className="row" style={{ alignItems: 'center' }}>
          <label className="field" style={{ width: 180 }}>
            목표 글자 수 (공백 포함)
            <input className="input" type="number" min={1} value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="예: 1000" />
          </label>
          {lim > 0 && (
            <div className="grow" style={{ flex: '1 1 240px' }}>
              <div className="progress" style={{ height: 10 }}>
                <div style={{ width: `${Math.min(100, (s.chars / lim) * 100)}%`, background: s.chars > lim ? 'var(--danger)' : undefined }} />
              </div>
              <div className="small" style={{ marginTop: 4, color: s.chars > lim ? 'var(--danger)' : 'var(--text-muted)' }}>
                {s.chars > lim ? `${(s.chars - lim).toLocaleString()}자 초과` : `${(lim - s.chars).toLocaleString()}자 남음`} ({Math.round((s.chars / lim) * 100)}%)
              </div>
            </div>
          )}
          <button type="button" className="btn btn-sm" disabled={!text} onClick={() => setText('')}>지우기</button>
        </div>
      </section>
      <p className="muted small" style={{ margin: 0 }}>
        UTF-8은 한글 한 글자를 3바이트로, 완성형(EUC-KR)은 2바이트로 셉니다. 지원서 시스템마다 기준이 다르니 안내문을 확인하세요.
      </p>
    </div>
  );
}
