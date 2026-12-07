// PDF 워터마크(글자·이미지)와 페이지 번호. 미리보기는 고른 쪽 하나만 처리해서 pdf.js로 그린다
import { useEffect, useRef, useState } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import Segmented from '@/components/ui/Segmented';
import { withBase } from '@/lib/base';
import { downloadBlob, formatBytes, readAsBytes, stripExt } from '@/lib/download';
import { parsePageRanges } from '@/lib/pageRange';
import { PAGE_NUMBER_FORMATS, POSITIONS, POSITION_LABEL, pageLabel, type Position, type StampOptions } from '@/lib/stampOptions';

let fontCache: Promise<Uint8Array> | null = null;
/** 한글 글꼴(약 1MB)은 한글을 쓸 때 한 번만 내려받고, TTF로 풀어서 재사용한다 */
const loadFont = () =>
  (fontCache ??= fetch(withBase('/fonts/ToolboxKR-SemiBold.woff')).then(async (r) => {
    if (!r.ok) throw new Error('한글 글꼴을 내려받지 못했어요');
    const { woffToSfnt } = await import('@/lib/woff');
    return woffToSfnt(new Uint8Array(await r.arrayBuffer()));
  }).catch((e) => {
    fontCache = null; // 실패하면 다음에 다시 시도
    throw e;
  }));

type PdfWorker = ReturnType<typeof import('@/lib/pdfRender').createPdfWorker>;
let previewWorker: PdfWorker | null = null;

function PosGrid({ value, onChange, allow = POSITIONS, extra }: { value: string; onChange: (p: Position) => void; allow?: Position[]; extra?: React.ReactNode }) {
  return (
    <div className="row" style={{ alignItems: 'center' }}>
      <div className="pos-grid" role="radiogroup" aria-label="위치">
        {POSITIONS.map((p) => (
          <button key={p} type="button" role="radio" aria-checked={value === p} title={POSITION_LABEL[p]} disabled={!allow.includes(p)} className={value === p ? 'on' : ''} onClick={() => onChange(p)} />
        ))}
      </div>
      {extra}
    </div>
  );
}

type MarkKind = 'none' | 'text' | 'image';

export default function PdfWatermark() {
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array; pages: number } | null>(null);
  const [loadError, setLoadError] = useState('');
  // 워터마크
  const [mark, setMark] = useState<MarkKind>('text');
  const [text, setText] = useState('대외비');
  const [size, setSize] = useState(60);
  const [color, setColor] = useState('#d32f2f');
  const [opacity, setOpacity] = useState(25);
  const [angle, setAngle] = useState(45);
  const [pos, setPos] = useState<Position | 'tile'>('mc');
  const [img, setImg] = useState<{ name: string; bytes: Uint8Array; mime: 'png' | 'jpg'; url: string } | null>(null);
  const [imgWidth, setImgWidth] = useState(40);
  const [range, setRange] = useState('');
  // 페이지 번호
  const [numOn, setNumOn] = useState(true);
  const [format, setFormat] = useState('- {n} -');
  const [numPos, setNumPos] = useState<Position>('bc');
  const [numSize, setNumSize] = useState(10);
  const [start, setStart] = useState(1);
  const [skipFirst, setSkipFirst] = useState(false);
  // 미리보기·저장
  const [previewPage, setPreviewPage] = useState(1);
  const [preview, setPreview] = useState<{ url: string } | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const previewRef = useRef(preview);
  previewRef.current = preview;

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current.url);
    if (img) URL.revokeObjectURL(img.url);
    previewWorker?.destroy();
    previewWorker = null;
  }, []);

  const openFile = async (f: File) => {
    setLoadError('');
    setDone('');
    try {
      const bytes = await readAsBytes(f);
      const { getPageCount } = await import('@/lib/pdf');
      const pages = await getPageCount(bytes, f.name);
      setFile({ name: f.name, bytes, pages });
      setPreviewPage(1);
    } catch (e) {
      setFile(null);
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  };

  const openImage = async (f: File) => {
    let bytes = await readAsBytes(f);
    let mime: 'png' | 'jpg' = f.type === 'image/jpeg' ? 'jpg' : 'png';
    if (f.type !== 'image/png' && f.type !== 'image/jpeg') {
      // PDF에는 PNG·JPG만 넣을 수 있어서 나머지는 PNG로 바꾼다 (투명도 유지)
      const { convertImage } = await import('@/lib/image');
      bytes = new Uint8Array(await (await convertImage(f, { format: 'image/png', quality: 1 })).blob.arrayBuffer());
      mime = 'png';
    }
    if (img) URL.revokeObjectURL(img.url);
    setImg({ name: f.name, bytes, mime, url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: `image/${mime === 'jpg' ? 'jpeg' : 'png'}` })) });
  };

  /** 화면 상태 → 처리 옵션. 범위 입력이 잘못됐으면 Error */
  const buildOptions = (): StampOptions => {
    let watermarkPages: number[] | undefined;
    if (range.trim() && file) watermarkPages = parsePageRanges(range, file.pages).flat();
    const watermark =
      mark === 'text' && text.trim() ? { kind: 'text' as const, text, size, color, opacity: opacity / 100, angle, pos }
      : mark === 'image' && img ? { kind: 'image' as const, bytes: img.bytes, mime: img.mime, widthRatio: imgWidth / 100, opacity: opacity / 100, angle, pos }
      : undefined;
    return {
      watermark,
      watermarkPages,
      pageNumbers: numOn ? { format, pos: numPos, size: numSize, color: '#333333', margin: 24, start, skipFirst } : undefined,
      loadFont,
    };
  };

  // 옵션이 바뀌면 0.3초 뒤 미리보기 다시 그리기 (늦게 끝난 이전 결과는 버림)
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setPreviewBusy(true);
      try {
        const opt = buildOptions();
        const [{ stampPreview }, { openPdf, renderPage, closePdf, createPdfWorker }] = await Promise.all([import('@/lib/pdfStamp'), import('@/lib/pdfRender')]);
        const { pdf } = await stampPreview(file.bytes, previewPage - 1, opt);
        previewWorker ??= createPdfWorker();
        const doc = await openPdf(pdf, { worker: previewWorker });
        const page = await doc.getPage(1);
        const scale = Math.min(2, 700 / Math.max(page.view[2] - page.view[0], page.view[3] - page.view[1]));
        const { blob } = await renderPage(doc, 1, { scale, format: 'image/png' });
        await closePdf(doc);
        if (cancelled) return;
        if (previewRef.current) URL.revokeObjectURL(previewRef.current.url);
        setPreview({ url: URL.createObjectURL(blob) });
        setError('');
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setPreviewBusy(false);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [file, previewPage, mark, text, size, color, opacity, angle, pos, img, imgWidth, range, numOn, format, numPos, numSize, start, skipFirst]);

  const save = async () => {
    if (!file) return;
    setBusy(true);
    setDone('');
    setError('');
    try {
      const { stampPdf } = await import('@/lib/pdfStamp');
      const out = await stampPdf(file.bytes, buildOptions());
      downloadBlob(out, `${stripExt(file.name)}_stamped.pdf`, 'application/pdf');
      setDone(`${file.pages}쪽 PDF를 저장했어요 (${formatBytes(file.bytes.length)} → ${formatBytes(out.length)})`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const nothing = mark === 'none' && !numOn;

  return (
    <div className="stack">
      <Dropzone accept="application/pdf,.pdf" onFiles={([f]) => openFile(f)} title={file ? `📄 ${file.name}` : 'PDF를 끌어다 놓거나 클릭해서 선택'} hint={file ? `${file.pages}쪽 · ${formatBytes(file.bytes.length)} · 다른 파일을 고르려면 다시 클릭` : '파일은 업로드되지 않아요'} />
      {loadError && <div className="alert error">{loadError}</div>}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="stack">
          <section className="card stack">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>워터마크</h2>
              <Segmented<MarkKind> value={mark} onChange={setMark} options={[{ value: 'text', label: '글자' }, { value: 'image', label: '이미지' }, { value: 'none', label: '안 넣음' }]} />
            </div>
            {mark === 'text' && (
              <>
                <label className="field">
                  글자
                  <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="대외비, 사본, DRAFT, 회사 이름…" />
                </label>
                <div className="row">
                  <label className="field">크기 {size}pt<input type="range" min={12} max={160} value={size} onChange={(e) => setSize(Number(e.target.value))} /></label>
                  <label className="field">색<input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
                </div>
              </>
            )}
            {mark === 'image' && (
              <>
                <Dropzone accept="image/png,image/jpeg,image/webp,image/gif" onFiles={([f]) => openImage(f)} title={img ? `🖼 ${img.name}` : '로고·도장 이미지 선택'} hint="투명 배경 PNG가 좋아요" />
                <label className="field">너비 (쪽 가로의 {imgWidth}%)<input type="range" min={5} max={100} value={imgWidth} onChange={(e) => setImgWidth(Number(e.target.value))} /></label>
              </>
            )}
            {mark !== 'none' && (
              <>
                <div className="row">
                  <label className="field">투명도 {opacity}%<input type="range" min={5} max={100} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} /></label>
                  <label className="field">
                    기울기
                    <select className="input" value={angle} onChange={(e) => setAngle(Number(e.target.value))}>
                      {[0, 30, 45, 60, 90, -30, -45].map((a) => <option key={a} value={a}>{a}°</option>)}
                    </select>
                  </label>
                </div>
                <div className="field">
                  위치
                  <PosGrid
                    value={pos}
                    onChange={setPos}
                    extra={<label className="check"><input type="checkbox" checked={pos === 'tile'} onChange={(e) => setPos(e.target.checked ? 'tile' : 'mc')} /> 바둑판으로 가득</label>}
                  />
                </div>
                <label className="field">
                  넣을 쪽 (비우면 전체)
                  <input className="input" value={range} onChange={(e) => setRange(e.target.value)} placeholder="예: 1-3, 5, 8-" />
                </label>
              </>
            )}
          </section>

          <section className="card stack">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>페이지 번호</h2>
              <label className="check"><input type="checkbox" checked={numOn} onChange={(e) => setNumOn(e.target.checked)} /> 넣기</label>
            </div>
            {numOn && (
              <>
                <div className="row">
                  <label className="field grow">
                    모양
                    <select className="input" value={PAGE_NUMBER_FORMATS.includes(format) ? format : 'custom'} onChange={(e) => setFormat(e.target.value === 'custom' ? '{n}' : e.target.value)}>
                      {PAGE_NUMBER_FORMATS.map((f) => <option key={f} value={f}>{pageLabel(f, 3, 12)}</option>)}
                      <option value="custom">직접 입력</option>
                    </select>
                  </label>
                  <label className="field grow">
                    직접 입력 ({'{n}'} = 번호, {'{total}'} = 끝 번호)
                    <input className="input mono" value={format} onChange={(e) => setFormat(e.target.value)} />
                  </label>
                </div>
                <div className="field">
                  위치
                  <PosGrid value={numPos} onChange={setNumPos} allow={['tl', 'tc', 'tr', 'bl', 'bc', 'br']} />
                </div>
                <div className="row">
                  <label className="field">크기 {numSize}pt<input type="range" min={7} max={24} value={numSize} onChange={(e) => setNumSize(Number(e.target.value))} /></label>
                  <label className="field" style={{ width: 110 }}>시작 번호<input className="input" type="number" min={0} value={start} onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))} /></label>
                </div>
                <label className="check"><input type="checkbox" checked={skipFirst} onChange={(e) => setSkipFirst(e.target.checked)} /> 첫 쪽(표지)은 번호 없이</label>
              </>
            )}
          </section>
        </div>

        <section className="card stack" style={{ position: 'sticky', top: 80 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0 }}>미리보기</h2>
            {file && file.pages > 1 && (
              <label className="check">
                <input type="number" className="input" style={{ width: 80 }} min={1} max={file.pages} value={previewPage} onChange={(e) => setPreviewPage(Math.min(file.pages, Math.max(1, Number(e.target.value) || 1)))} /> / {file.pages}쪽
              </label>
            )}
          </div>
          {!file && <p className="muted small" style={{ margin: 0 }}>PDF를 넣으면 여기에 결과가 보여요</p>}
          {file && preview && <img src={preview.url} alt={`${previewPage}쪽 미리보기`} style={{ width: '100%', border: '1px solid var(--border)', opacity: previewBusy ? 0.6 : 1 }} />}
          {error && <div className="alert error">{error}</div>}
          <button type="button" className="btn btn-primary" disabled={!file || busy || nothing} onClick={save}>
            {busy ? '만드는 중…' : 'PDF 저장'}
          </button>
          {nothing && file && <p className="small muted" style={{ margin: 0 }}>워터마크나 페이지 번호 중 하나는 켜 주세요</p>}
          {done && <div className="alert ok">{done}</div>}
        </section>
      </div>
    </div>
  );
}
