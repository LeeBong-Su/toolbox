// PDF → 이미지 (pdf.js로 페이지를 canvas에 그린 뒤 PNG/JPG로 저장)
import { useEffect, useRef, useState } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob, formatBytes, readAsBytes, stripExt, zipFiles } from '@/lib/download';
import { EXT } from '@/lib/image';
import { parsePageRanges } from '@/lib/pageRange';

type Fmt = 'image/png' | 'image/jpeg';
type Scale = '1' | '2' | '3';

interface Out {
  page: number;
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

export default function PdfToImage() {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState(0);
  const [fmt, setFmt] = useState<Fmt>('image/png');
  const [scale, setScale] = useState<Scale>('2');
  const [range, setRange] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [outs, setOuts] = useState<Out[]>([]);
  const outsRef = useRef(outs);
  outsRef.current = outs;

  useEffect(() => () => outsRef.current.forEach((o) => URL.revokeObjectURL(o.url)), []);

  const clearOuts = () => {
    outsRef.current.forEach((o) => URL.revokeObjectURL(o.url));
    setOuts([]);
  };

  const pick = async ([f]: File[]) => {
    setError('');
    clearOuts();
    setFile(f);
    setPages(0);
    try {
      const { openPdf, closePdf } = await import('@/lib/pdfRender');
      const doc = await openPdf(await readAsBytes(f));
      setPages(doc.numPages);
      await closePdf(doc);
    } catch (e) {
      setError(`PDF를 열지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setError('');
    setProgress(0);
    clearOuts();
    try {
      const list = range.trim() ? parsePageRanges(range, pages).flat().map((i) => i + 1) : Array.from({ length: pages }, (_, i) => i + 1);
      const { openPdf, renderPage, closePdf } = await import('@/lib/pdfRender');
      const doc = await openPdf(await readAsBytes(file));
      const results: Out[] = [];
      for (let i = 0; i < list.length; i++) {
        const r = await renderPage(doc, list[i], { scale: Number(scale), format: fmt, quality: 0.92 });
        results.push({ page: list[i], ...r, url: URL.createObjectURL(r.blob) });
        setProgress((i + 1) / list.length);
        setOuts([...results]);
      }
      await closePdf(doc);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const base = file ? stripExt(file.name) : 'page';
  const nameOf = (o: Out) => `${base}_p${o.page}.${EXT[fmt]}`;
  const downloadAll = async () => {
    const files = await Promise.all(outs.map(async (o) => ({ name: nameOf(o), data: new Uint8Array(await o.blob.arrayBuffer()) })));
    downloadBlob(zipFiles(files), `${base}_images.zip`);
  };

  return (
    <div className="stack">
      <Dropzone accept="application/pdf,.pdf" onFiles={pick} title={file ? `📄 ${file.name}` : 'PDF 파일을 끌어다 놓거나 클릭해서 선택'} hint={file ? `${formatBytes(file.size)} · ${pages || '…'}쪽 · 다른 파일을 고르려면 다시 클릭` : undefined} />

      {file && pages > 0 && (
        <section className="card stack">
          <div className="row" style={{ gap: 16, alignItems: 'center' }}>
            <Segmented<Fmt> value={fmt} onChange={setFmt} options={[{ value: 'image/png', label: 'PNG' }, { value: 'image/jpeg', label: 'JPG' }]} />
            <Segmented<Scale> value={scale} onChange={setScale} options={[{ value: '1', label: '보통 (72dpi)' }, { value: '2', label: '선명 (144dpi)' }, { value: '3', label: '고화질 (216dpi)' }]} />
          </div>
          <label className="field">
            페이지 범위 (비우면 전체 {pages}쪽)
            <input className="input mono" value={range} onChange={(e) => setRange(e.target.value)} placeholder="예: 1-3, 5" />
          </label>
          <div className="row" style={{ alignItems: 'center' }}>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={run}>{busy ? `변환 중… ${Math.round(progress * 100)}%` : '이미지로 변환'}</button>
            {outs.length > 1 && !busy && <button type="button" className="btn" onClick={downloadAll}>전체 zip으로 받기</button>}
          </div>
          {busy && <div className="progress"><div style={{ width: `${progress * 100}%` }} /></div>}
        </section>
      )}
      {error && <div className="alert error">{error}</div>}

      {outs.length > 0 && (
        <div className="preview-grid">
          {outs.map((o) => (
            <figure key={o.page}>
              <img src={o.url} alt={`${o.page}쪽`} />
              <figcaption>
                {o.page}쪽 · {o.width}×{o.height} · {formatBytes(o.blob.size)}
                <br />
                <button type="button" className="btn btn-sm" style={{ marginTop: 4 }} onClick={() => downloadBlob(o.blob, nameOf(o))}>저장</button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
