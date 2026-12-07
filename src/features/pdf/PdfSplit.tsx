// PDF 나누기: 페이지 추출 / 범위별 분할 / 한 장씩 분할
import { useState } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob, formatBytes, readAsBytes, stripExt, zipFiles } from '@/lib/download';
import { parsePageRanges } from '@/lib/pageRange';

type Mode = 'extract' | 'ranges' | 'each';

export default function PdfSplit() {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState(0);
  const [mode, setMode] = useState<Mode>('extract');
  const [range, setRange] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const pick = async ([f]: File[]) => {
    setError('');
    setDone('');
    setFile(f);
    setPages(0);
    try {
      const { getPageCount } = await import('@/lib/pdf');
      setPages(await getPageCount(await readAsBytes(f), f.name));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setError('');
    setDone('');
    try {
      const base = stripExt(file.name);
      let groups: number[][];
      if (mode === 'each') groups = Array.from({ length: pages }, (_, i) => [i]);
      else {
        groups = parsePageRanges(range, pages);
        if (mode === 'extract') groups = [groups.flat()];
      }
      const { splitPdf } = await import('@/lib/pdf');
      const outs = await splitPdf(await readAsBytes(file), groups, file.name);
      if (outs.length === 1) {
        downloadBlob(outs[0], `${base}_추출.pdf`, 'application/pdf');
        setDone(`${groups[0].length}쪽짜리 PDF를 저장했어요 (${formatBytes(outs[0].length)})`);
      } else {
        const label = (g: number[]) => (g.length === 1 ? `p${g[0] + 1}` : `p${g[0] + 1}-${g[g.length - 1] + 1}`);
        const zip = zipFiles(outs.map((data, i) => ({ name: `${base}_${label(groups[i])}.pdf`, data })));
        downloadBlob(zip, `${base}_분할.zip`);
        setDone(`PDF ${outs.length}개를 zip으로 묶어 저장했어요 (${formatBytes(zip.size)})`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <Dropzone accept="application/pdf,.pdf" onFiles={pick} title={file ? `📄 ${file.name}` : 'PDF 파일을 끌어다 놓거나 클릭해서 선택'} hint={file ? `${formatBytes(file.size)} · ${pages || '…'}쪽 · 다른 파일을 고르려면 다시 클릭` : undefined} />

      {file && pages > 0 && (
        <section className="card stack">
          <Segmented<Mode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'extract', label: '페이지 추출 (한 파일로)' },
              { value: 'ranges', label: '범위별로 나누기' },
              { value: 'each', label: '한 장씩 나누기' },
            ]}
          />
          {mode !== 'each' ? (
            <label className="field">
              페이지 범위 (전체 {pages}쪽)
              <input className="input mono" value={range} onChange={(e) => setRange(e.target.value)} placeholder="예: 1-3, 5, 8-" />
              <span className="muted small" style={{ fontWeight: 400 }}>
                {mode === 'extract' ? '적은 페이지만 순서대로 모아 PDF 하나로 만들어요.' : '쉼표로 나눈 범위마다 PDF를 하나씩 만들어 zip으로 묶어요.'} "8-"은 8쪽부터 끝까지, "5-3"은 거꾸로예요.
              </span>
            </label>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>{pages}쪽을 낱장 PDF {pages}개로 나눠 zip으로 묶어요.</p>
          )}
          <div>
            <button type="button" className="btn btn-primary" disabled={busy || (mode !== 'each' && !range.trim())} onClick={run}>
              {busy ? '처리 중…' : '나누기'}
            </button>
          </div>
        </section>
      )}
      {error && <div className="alert error">{error}</div>}
      {done && <div className="alert ok">{done}</div>}
    </div>
  );
}
