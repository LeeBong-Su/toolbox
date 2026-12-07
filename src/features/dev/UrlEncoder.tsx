// URL 인코딩·디코딩 + URL 분석
import { useMemo, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import { ENCODE_LABEL, decodeUrl, encodeUrl, parseUrlParts, type Charset, type EncodeMode } from '@/lib/url';

type Mode = 'encode' | 'decode';

export default function UrlEncoder() {
  const [mode, setMode] = useState<Mode>('encode');
  const [encMode, setEncMode] = useState<EncodeMode>('component');
  const [plus, setPlus] = useState(true);
  const [charset, setCharset] = useState<Charset>('auto');
  const [input, setInput] = useState('');

  const result = useMemo(() => {
    if (!input) return { out: '', error: '', note: '' };
    try {
      if (mode === 'encode') return { out: encodeUrl(input, encMode), error: '', note: '' };
      const r = decodeUrl(input, { plusAsSpace: plus, charset });
      return { out: r.text, error: '', note: charset === 'auto' && r.charset === 'euc-kr' ? 'UTF-8이 아니라서 EUC-KR로 풀었어요' : '' };
    } catch (e) {
      return { out: '', error: e instanceof Error ? e.message : String(e), note: '' };
    }
  }, [input, mode, encMode, plus, charset]);

  // 디코딩 모드면 원문(인코딩된 URL)을, 인코딩 모드면 입력을 분석
  const parts = useMemo(() => parseUrlParts(input), [input]);

  const swap = () => {
    setInput(result.out);
    setMode(mode === 'encode' ? 'decode' : 'encode');
  };

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'center', gap: 16 }}>
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: 'encode', label: '인코딩' }, { value: 'decode', label: '디코딩' }]} />
        {mode === 'encode' ? (
          <Segmented<EncodeMode> value={encMode} onChange={setEncMode} options={(Object.keys(ENCODE_LABEL) as EncodeMode[]).map((m) => ({ value: m, label: ENCODE_LABEL[m] }))} />
        ) : (
          <>
            <label className="check"><input type="checkbox" checked={plus} onChange={(e) => setPlus(e.target.checked)} /> +를 공백으로</label>
            <label className="check">
              문자셋
              <select className="select" style={{ width: 'auto', minHeight: 34, padding: '4px 8px' }} value={charset} onChange={(e) => setCharset(e.target.value as Charset)}>
                <option value="auto">자동 (UTF-8 → EUC-KR)</option>
                <option value="utf-8">UTF-8</option>
                <option value="euc-kr">EUC-KR</option>
              </select>
            </label>
          </>
        )}
      </div>
      <div className="grid-2">
        <label className="field">
          {mode === 'encode' ? '원문' : '인코딩된 문자열'}
          <textarea className="input mono" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} placeholder={mode === 'encode' ? '예: 검색어 & 한글' : '예: %EA%B2%80%EC%83%89'} />
        </label>
        <label className="field">
          {mode === 'encode' ? '인코딩 결과' : '디코딩 결과'}
          <textarea className="input mono" value={result.out} readOnly spellCheck={false} />
        </label>
      </div>
      {result.error && <div className="alert error">{result.error}</div>}
      {result.note && <div className="alert info">{result.note}</div>}
      <div className="row">
        <CopyButton text={result.out} label="결과 복사" />
        <button type="button" className="btn btn-sm" disabled={!result.out} onClick={swap}>⇄ 결과를 입력으로</button>
      </div>

      {parts && (
        <section className="card stack">
          <h2>URL 구성</h2>
          <dl className="kv">
            <dt>프로토콜</dt><dd>{parts.protocol}</dd><span />
            <dt>호스트</dt><dd>{parts.host}{parts.port && `:${parts.port}`}</dd><span />
            <dt>경로</dt><dd>{parts.path}</dd><CopyButton text={parts.path} />
            {parts.hash && (<><dt>해시(#)</dt><dd>{parts.hash}</dd><span /></>)}
          </dl>
          {parts.params.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead><tr><th>#</th><th style={{ textAlign: 'left' }}>파라미터</th><th style={{ textAlign: 'left' }}>값 (디코딩)</th></tr></thead>
                <tbody>
                  {parts.params.map(([k, v], i) => (
                    <tr key={i}><td>{i + 1}</td><td className="mono" style={{ textAlign: 'left' }}>{k}</td><td className="mono" style={{ textAlign: 'left', whiteSpace: 'normal', wordBreak: 'break-all' }}>{v}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
