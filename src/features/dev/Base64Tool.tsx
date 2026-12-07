// Base64 인코딩·디코딩 (UTF-8, URL-safe)
import { useMemo, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import { decodeBase64, encodeBase64 } from '@/lib/base64';

type Mode = 'encode' | 'decode';

export default function Base64Tool() {
  const [mode, setMode] = useState<Mode>('encode');
  const [input, setInput] = useState('');
  const [urlSafe, setUrlSafe] = useState(false);

  const result = useMemo(() => {
    if (!input) return { out: '', error: '' };
    try {
      return { out: mode === 'encode' ? encodeBase64(input, urlSafe) : decodeBase64(input), error: '' };
    } catch (e) {
      return { out: '', error: e instanceof Error ? e.message : String(e) };
    }
  }, [input, mode, urlSafe]);

  // 결과를 입력으로 옮기고 모드를 뒤집는다
  const swap = () => {
    setInput(result.out);
    setMode(mode === 'encode' ? 'decode' : 'encode');
  };

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'center', gap: 16 }}>
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: 'encode', label: '인코딩' }, { value: 'decode', label: '디코딩' }]} />
        {mode === 'encode' && <label className="check"><input type="checkbox" checked={urlSafe} onChange={(e) => setUrlSafe(e.target.checked)} /> URL-safe (+/ → -_, 패딩 제거)</label>}
      </div>
      <div className="grid-2">
        <label className="field">
          {mode === 'encode' ? '원문 (UTF-8)' : 'Base64'}
          <textarea className="input mono" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
        </label>
        <label className="field">
          {mode === 'encode' ? 'Base64' : '원문'}
          <textarea className="input mono" value={result.out} readOnly spellCheck={false} />
        </label>
      </div>
      {result.error && <div className="alert error">{result.error}</div>}
      <div className="row">
        <CopyButton text={result.out} label="결과 복사" />
        <button type="button" className="btn btn-sm" disabled={!result.out} onClick={swap}>⇄ 결과를 입력으로</button>
      </div>
    </div>
  );
}
