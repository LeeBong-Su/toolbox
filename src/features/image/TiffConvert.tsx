// TIFF 변환: target='pdf'면 TIFF → PDF, target='image'면 TIFF → PNG·JPG·WebP
// 여러 쪽 TIFF, 팩스(CCITT G3/G4)·스캔 문서를 브라우저 안에서 풀어서 변환한다.
import { useEffect, useRef, useState } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import FileRow, { moveItem } from '@/components/ui/FileRow';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob, formatBytes, readAsBytes, stripExt, zipFiles } from '@/lib/download';
import { TIFF_ACCEPT } from '@/lib/fileTypes';
import type { PageSizeMode } from '@/lib/pdf';
import type { TiffFile, TiffPage } from '@/lib/tiff';

type Target = 'pdf' | 'image';
type ImgFormat = 'image/png' | 'image/jpeg' | 'image/webp';
const EXT: Record<ImgFormat, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

interface Item {
  id: string;
  file: File;
  tiff?: TiffFile;
  error?: string;
}

interface OutImage {
  key: string;
  name: string;
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

/** 파일 목록에 보여 줄 한 줄 요약 */
function describe(pages: TiffPage[], size: number): string {
  const p = pages[0];
  const dpi = p.dpiAssumed ? '해상도 정보 없음' : p.xDpi === p.yDpi ? `${p.xDpi}dpi` : `${p.xDpi}×${p.yDpi}dpi`;
  return `${pages.length}쪽 · ${p.width}×${p.height} · ${dpi} · ${p.compression} · ${formatBytes(size)}`;
}

/** 브라우저가 화면을 다시 그릴 틈을 준다 (진행률 표시가 멈춰 보이지 않게) */
const yieldToUI = () => new Promise((r) => setTimeout(r, 0));

export default function TiffConvert({ target }: { target: Target }) {
  const [items, setItems] = useState<Item[]>([]);
  // PDF 옵션
  const [pageSize, setPageSize] = useState<'image' | 'a4'>('image');
  const [quality, setQuality] = useState<'lossless' | 'jpeg'>('lossless');
  const [merge, setMerge] = useState(true);
  // 이미지 옵션
  const [format, setFormat] = useState<ImgFormat>('image/png');
  const [imgQuality, setImgQuality] = useState(90);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [outs, setOuts] = useState<OutImage[]>([]);
  const outsRef = useRef(outs);
  outsRef.current = outs;

  useEffect(() => () => outsRef.current.forEach((o) => URL.revokeObjectURL(o.url)), []);

  const clearOuts = () => {
    outsRef.current.forEach((o) => URL.revokeObjectURL(o.url));
    setOuts([]);
  };

  const add = async (files: File[]) => {
    setDone('');
    setError('');
    const added: Item[] = files.map((file) => ({ id: crypto.randomUUID(), file }));
    setItems((p) => [...p, ...added]);
    // 구조만 읽어서 쪽 수·해상도·압축 방식을 보여 준다 (픽셀은 변환할 때 푼다)
    const { readTiff } = await import('@/lib/tiff');
    for (const it of added) {
      try {
        const tiff = readTiff(await readAsBytes(it.file));
        setItems((p) => p.map((x) => (x.id === it.id ? { ...x, tiff } : x)));
      } catch (e) {
        setItems((p) => p.map((x) => (x.id === it.id ? { ...x, error: e instanceof Error ? e.message : String(e) } : x)));
      }
    }
  };

  const ready = items.filter((it) => it.tiff);
  const totalPages = ready.reduce((s, it) => s + it.tiff!.pages.length, 0);
  const hasError = items.some((it) => it.error);

  const run = async () => {
    setBusy(true);
    setError('');
    setDone('');
    clearOuts();
    setProgress({ done: 0, total: totalPages });
    try {
      const { renderTiffPage, squarePixelSize, tiffPageToRaw } = await import('@/lib/tiff');
      const { canvasToBlob } = await import('@/lib/image');
      let count = 0;
      const tick = async () => {
        count++;
        setProgress({ done: count, total: totalPages });
        await yieldToUI();
      };

      if (target === 'pdf') {
        const { createImagePdf } = await import('@/lib/pdf');
        const opt = { pageSize: pageSize as PageSizeMode, marginPt: 0 };
        const asJpeg = quality === 'jpeg';
        const outputs: { name: string; data: Uint8Array }[] = [];
        let merged = merge ? await createImagePdf(opt) : null;
        for (const it of ready) {
          const tiff = it.tiff!;
          const pdf = merged ?? (await createImagePdf(opt));
          for (const page of tiff.pages) {
            if (asJpeg) {
              const canvas = renderTiffPage(tiff, page.index, { whiteBackground: true });
              const blob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
              canvas.width = 0;
              await pdf.add({ bytes: new Uint8Array(await blob.arrayBuffer()), kind: 'jpg', dpi: squarePixelSize(page).dpi });
            } else {
              // 무손실: 픽셀을 그대로 넣는다 (흑백 1비트, 회색조 8비트)
              const { raw, widthPt, heightPt } = tiffPageToRaw(tiff, page.index);
              pdf.addRaw(raw, { widthPt, heightPt });
            }
            await tick();
          }
          if (!merged) outputs.push({ name: `${stripExt(it.file.name)}.pdf`, data: await pdf.save() });
        }
        if (merged) {
          const name = ready.length === 1 ? `${stripExt(ready[0].file.name)}.pdf` : 'tiff-merged.pdf';
          const data = await merged.save();
          downloadBlob(data, name, 'application/pdf');
          setDone(`${merged.pageCount}쪽 PDF를 저장했어요 (${formatBytes(data.length)})`);
          merged = null;
        } else if (outputs.length === 1) {
          downloadBlob(outputs[0].data, outputs[0].name, 'application/pdf');
          setDone(`PDF를 저장했어요 (${formatBytes(outputs[0].data.length)})`);
        } else {
          const zip = zipFiles(outputs);
          downloadBlob(zip, 'tiff-pdf.zip');
          setDone(`PDF ${outputs.length}개를 zip으로 묶어 저장했어요 (${formatBytes(zip.size)})`);
        }
      } else {
        const results: OutImage[] = [];
        for (const it of ready) {
          const tiff = it.tiff!;
          const base = stripExt(it.file.name);
          for (const page of tiff.pages) {
            const canvas = renderTiffPage(tiff, page.index, { whiteBackground: format === 'image/jpeg' });
            const blob = await canvasToBlob(canvas, format, format === 'image/png' ? undefined : imgQuality / 100);
            const name = tiff.pages.length === 1 ? `${base}.${EXT[format]}` : `${base}_p${page.index + 1}.${EXT[format]}`;
            results.push({ key: `${it.id}-${page.index}`, name, blob, url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height });
            canvas.width = 0;
            setOuts([...results]);
            await tick();
          }
        }
        if (results.length === 1) downloadBlob(results[0].blob, results[0].name);
        setDone(`이미지 ${results.length}장을 만들었어요${results.length > 1 ? '. 하나씩 저장하거나 zip으로 받으세요' : ''}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const downloadAll = async () => {
    const files = await Promise.all(outs.map(async (o) => ({ name: o.name, data: new Uint8Array(await o.blob.arrayBuffer()) })));
    downloadBlob(zipFiles(files), 'tiff-images.zip');
  };

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="stack">
      <Dropzone accept={TIFF_ACCEPT} multiple onFiles={add} title="TIFF 파일들을 끌어다 놓거나 클릭해서 선택" hint="여러 쪽 TIFF, 스캔·팩스 문서(CCITT G3/G4), LZW·JPEG·Deflate 압축 지원" />

      {items.length > 0 && (
        <section className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{items.length}개 파일 · 총 {totalPages}쪽</strong>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => { setItems([]); clearOuts(); setDone(''); }}>모두 지우기</button>
          </div>
          <ul className="file-list">
            {items.map((it, i) => (
              <FileRow
                key={it.id}
                index={i}
                total={items.length}
                name={it.file.name}
                info={it.error ? <span style={{ color: 'var(--danger)' }}>{it.error}</span> : it.tiff ? describe(it.tiff.pages, it.file.size) : '읽는 중…'}
                onMove={(a, b) => setItems((p) => moveItem(p, a, b))}
                onRemove={(idx) => setItems((p) => p.filter((_, j) => j !== idx))}
              />
            ))}
          </ul>

          {target === 'pdf' ? (
            <div className="stack" style={{ gap: 10 }}>
              <div className="row" style={{ gap: 16, alignItems: 'center' }}>
                <Segmented value={pageSize} onChange={setPageSize} options={[{ value: 'image', label: '원본 크기 (해상도 기준)' }, { value: 'a4', label: 'A4에 맞추기' }]} />
                <Segmented value={quality} onChange={setQuality} options={[{ value: 'lossless', label: '화질 그대로 (무손실)' }, { value: 'jpeg', label: '용량 줄이기 (JPG)' }]} />
              </div>
              {items.length > 1 && (
                <label className="check">
                  <input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} /> 모든 파일을 PDF 하나로 합치기 (끄면 파일마다 PDF를 만들어 zip으로)
                </label>
              )}
              <p className="muted small" style={{ margin: 0 }}>
                '원본 크기'는 TIFF의 해상도(dpi)로 실제 종이 크기를 맞춰요. 200dpi로 스캔한 A4는 PDF에서도 A4예요. 팩스처럼 가로·세로 해상도가 다르면 비율을 바로잡아요.
              </p>
            </div>
          ) : (
            <div className="row" style={{ gap: 16, alignItems: 'center' }}>
              <Segmented value={format} onChange={setFormat} options={[{ value: 'image/png', label: 'PNG' }, { value: 'image/jpeg', label: 'JPG' }, { value: 'image/webp', label: 'WebP' }]} />
              <label className="check" style={{ opacity: format === 'image/png' ? 0.4 : 1 }}>
                화질 {imgQuality}
                <input type="range" min={10} max={100} value={imgQuality} disabled={format === 'image/png'} onChange={(e) => setImgQuality(Number(e.target.value))} />
              </label>
            </div>
          )}

          <div className="row" style={{ alignItems: 'center' }}>
            <button type="button" className="btn btn-primary" disabled={busy || ready.length === 0 || hasError} onClick={run}>
              {busy ? `변환 중… ${progress.done}/${progress.total}쪽` : target === 'pdf' ? 'PDF로 변환' : '이미지로 변환'}
            </button>
            {target === 'image' && outs.length > 1 && !busy && <button type="button" className="btn" onClick={downloadAll}>전체 zip으로 받기</button>}
          </div>
          {busy && <div className="progress"><div style={{ width: `${pct}%` }} /></div>}
          {hasError && <div className="alert error">열 수 없는 파일을 빼고 다시 시도해 주세요</div>}
          {error && <div className="alert error">{error}</div>}
          {done && <div className="alert ok">{done}</div>}
        </section>
      )}

      {target === 'image' && outs.length > 0 && (
        <div className="preview-grid">
          {outs.map((o) => (
            <figure key={o.key}>
              <img src={o.url} alt={o.name} />
              <figcaption>
                {o.name}
                <br />
                {o.width}×{o.height} · {formatBytes(o.blob.size)}
                <br />
                <button type="button" className="btn btn-sm" style={{ marginTop: 4 }} onClick={() => downloadBlob(o.blob, o.name)}>저장</button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
