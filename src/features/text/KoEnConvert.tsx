// 한/영 오타 변환
import { useMemo, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import { convertKoEn, type Direction } from '@/lib/koEn';

export default function KoEnConvert() {
  const [input, setInput] = useState('');
  const [dir, setDir] = useState<Direction>('auto');
  const [caps, setCaps] = useState(false);
  const r = useMemo(() => convertKoEn(input, dir, { capsLock: caps }), [input, dir, caps]);

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'center', gap: 16 }}>
        <Segmented<Direction> value={dir} onChange={setDir} options={[{ value: 'auto', label: '자동' }, { value: 'en-ko', label: '영 → 한' }, { value: 'ko-en', label: '한 → 영' }]} />
        <label className="check"><input type="checkbox" checked={caps} onChange={(e) => setCaps(e.target.checked)} /> Caps Lock 켜고 친 글</label>
      </div>
      <div className="grid-2">
        <label className="field">
          잘못 친 글
          <textarea className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="예: dkssudgktpdy 또는 ㅗ디ㅣㅐ" spellCheck={false} />
        </label>
        <label className="field">
          {input ? (r.dir === 'en-ko' ? '한글로 바꾼 결과' : '영문으로 바꾼 결과') : '결과'}
          <textarea className="input" value={input ? r.text : ''} readOnly spellCheck={false} />
        </label>
      </div>
      <div className="row">
        <CopyButton text={input ? r.text : ''} label="결과 복사" />
        <button type="button" className="btn btn-sm" disabled={!input} onClick={() => setInput('')}>지우기</button>
      </div>
    </div>
  );
}
