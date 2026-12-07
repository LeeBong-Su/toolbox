// 이미지 → PDF
import { useEffect, useRef, useState } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import FileRow, { moveItem } from '@/components/ui/FileRow';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob, formatBytes, readAsBytes, stripExt } from '@/lib/download';
import { isTiffFile, TIFF_ACCEPT } from '@/lib/fileTypes';
import type { PageSizeMode } from '@/lib/pdf';

interface Item {
  id: string;
  file: File;
  url: string;
  /** 목록에 보여 줄 이름 (TIFF 쪽이면 '스캔.tif (2/5쪽)') */
  label?: string;
  /** 해상도. TIFF는 파일에 적힌 값, 일반 이미지는 없음(96dpi로 처리) */
  dpi?: number;
}

const MARGINS = { '0': '여백 없음', '18': '좁게', '36': '보통' } as const;
type Margin = keyof typeof MARGINS;

export default function ImageToPdf() {
  const [items, setItems] = useState<Item[]>([]);
  const [pageSize, setPageSize] = useState<PageSizeMode>('a4');
  const [margin, setMargin] = useState<Margin>('18');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // 미리보기용 object URL 정리
  useEffect(() => () => itemsRef.current.forEach((it) => URL.revokeObjectURL(it.url)), []);

  const add = async (files: File[]) => {
    setDone('');
    setError('');
    const next: Item[] = [];
    for (const file of files) {
      if (!isTiffFile(file)) {
        next.push({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) });
        continue;
      }
      // TIFF는 브라우저가 못 그려서 쪽마다 PNG로 풀어 넣는다 (해상도는 유지)
      try {
        const [{ readTiff, renderTiffPage, squarePixelSize }, { canvasToBlob }] = await Promise.all([import('@/lib/tiff'), import('@/lib/image')]);
        const tiff = readTiff(await readAsBytes(file));
        const n = tiff.pages.length;
        for (const page of tiff.pages) {
          const canvas = renderTiffPage(tiff, page.index);
          const blob = await canvasToBlob(canvas, 'image/png');
          canvas.width = 0;
          const png = new File([blob], `${stripExt(file.name)}_p${page.index + 1}.png`, { type: 'image/png' });
          next.push({
            id: crypto.randomUUID(),
            file: png,
            url: URL.createObjectURL(png),
            label: n > 1 ? `${file.name} (${page.index + 1}/${n}쪽)` : file.name,
            dpi: squarePixelSize(page).dpi,
          });
        }
      } catch (e) {
        setError(`${file.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    setItems((p) => [...p, ...next]);
  };
  const remove = (idx: number) =>
    setItems((p) => {
      URL.revokeObjectURL(p[idx].url);
      return p.filter((_, j) => j !== idx);
    });

  const convert = async () => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      const [{ imagesToPdf }, { toPdfEmbeddable }] = await Promise.all([import('@/lib/pdf'), import('@/lib/image')]);
      const images = [];
      for (const it of items) images.push({ ...(await toPdfEmbeddable(it.file)), dpi: it.dpi });
      const bytes = await imagesToPdf(images, { pageSize, marginPt: Number(margin) });
      downloadBlob(bytes, 'images.pdf', 'application/pdf');
      setDone(`${items.length}쪽 PDF를 저장했어요 (${formatBytes(bytes.length)})`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <Dropzone accept={`image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif,${TIFF_ACCEPT}`} multiple onFiles={add} title="이미지들을 끌어다 놓거나 클릭해서 선택" hint="JPG, PNG, WebP, GIF, BMP, TIFF · 한 장이 한 페이지가 돼요 (여러 쪽 TIFF는 쪽마다)" />
      {items.length === 0 && error && <div className="alert error">{error}</div>}
      {items.length > 0 && (
        <section className="card stack">
          <ul className="file-list">
            {items.map((it, i) => (
              <FileRow key={it.id} index={i} total={items.length} name={it.label ?? it.file.name} thumb={it.url} info={it.dpi ? `${formatBytes(it.file.size)} · ${it.dpi}dpi` : formatBytes(it.file.size)} onMove={(a, b) => setItems((p) => moveItem(p, a, b))} onRemove={remove} />
            ))}
          </ul>
          <div className="row" style={{ gap: 16, alignItems: 'center' }}>
            <Segmented<PageSizeMode> value={pageSize} onChange={setPageSize} options={[{ value: 'a4', label: 'A4에 맞추기' }, { value: 'image', label: '이미지 크기 그대로' }]} />
            <Segmented<Margin> value={margin} onChange={setMargin} options={(Object.keys(MARGINS) as Margin[]).map((k) => ({ value: k, label: MARGINS[k] }))} />
          </div>
          <div>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={convert}>
              {busy ? '만드는 중…' : 'PDF 만들기'}
            </button>
          </div>
          {error && <div className="alert error">{error}</div>}
          {done && <div className="alert ok">{done}</div>}
        </section>
      )}
    </div>
  );
}
