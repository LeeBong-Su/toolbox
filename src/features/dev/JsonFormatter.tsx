// JSON 포매터: 정리·압축·검증·키 정렬 (입력하는 대로 바로 반영)
import { useMemo, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob } from '@/lib/download';
import { parseJson, stringifyJson, type Indent } from '@/lib/json';

const SAMPLE = '{"name":"toolbox","version":"0.1.0","tools":[{"slug":"epoch","ready":true},{"slug":"json","ready":true}],"meta":{"lang":"ko","server":null}}';

export default function JsonFormatter() {
  const [input, setInput] = useState('');
  const [indent, setIndent] = useState<'2' | '4' | 'tab' | 'minify'>('2');
  const [sortKeys, setSortKeys] = useState(false);

  const res = useMemo(() => (input.trim() ? parseJson(input) : null), [input]);
  const output = useMemo(() => {
    if (!res || !res.ok) return '';
    const ind: Indent = indent === 'tab' || indent === 'minify' ? indent : (Number(indent) as 2 | 4);
    return stringifyJson(res.value, ind, sortKeys);
  }, [res, indent, sortKeys]);

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'center', gap: 16 }}>
        <Segmented value={indent} onChange={setIndent} options={[{ value: '2', label: '들여쓰기 2' }, { value: '4', label: '4' }, { value: 'tab', label: '탭' }, { value: 'minify', label: '한 줄로 압축' }]} />
        <label className="check"><input type="checkbox" checked={sortKeys} onChange={(e) => setSortKeys(e.target.checked)} /> 키 정렬</label>
        <button type="button" className="btn btn-sm" onClick={() => setInput(SAMPLE)}>예시 넣기</button>
        <button type="button" className="btn btn-sm" disabled={!input} onClick={() => setInput('')}>지우기</button>
      </div>
      <div className="grid-2">
        <label className="field">
          입력
          <textarea className="input mono" style={{ minHeight: 360 }} value={input} onChange={(e) => setInput(e.target.value)} placeholder='{"key": "value"}' spellCheck={false} />
        </label>
        <label className="field">
          결과
          <textarea className="input mono" style={{ minHeight: 360 }} value={output} readOnly spellCheck={false} />
        </label>
      </div>
      {res && !res.ok && (
        <div className="alert error">
          올바른 JSON이 아니에요{res.line ? ` (${res.line}번째 줄, ${res.column}번째 칸)` : ''}: {res.message}
        </div>
      )}
      {res?.ok && (
        <div className="row" style={{ alignItems: 'center' }}>
          <span className="alert ok" style={{ padding: '4px 10px' }}>✓ 올바른 JSON</span>
          <CopyButton text={output} label="결과 복사" />
          <button type="button" className="btn btn-sm" onClick={() => downloadBlob(new Blob([output], { type: 'application/json' }), 'formatted.json')}>.json 저장</button>
        </div>
      )}
    </div>
  );
}
