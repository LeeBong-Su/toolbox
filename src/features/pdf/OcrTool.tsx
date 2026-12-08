// OCR: 이미지·스캔 PDF에서 글자 추출 (tesseract.js, 브라우저 안에서 처리)
import { useEffect, useRef, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Dropzone from '@/components/ui/Dropzone';
import Segmented from '@/components/ui/Segmented';
import { withBase } from '@/lib/base';
import { downloadBlob, formatBytes, readAsBytes, stripExt } from '@/lib/download';
import { OCR_LANG_LABEL, applyFixes, createOcrWorker, flattenWords, joinLines, recheckKorean, renderScale, statusLabel, tidyText, type OcrLang, type OcrWord } from '@/lib/ocr';
import { parsePageRanges } from '@/lib/pageRange';

type OcrWorker = Awaited<ReturnType<typeof createOcrWorker>>;
interface PageResult { key: string; label: string; text: string; confidence: number; url: string; width: number; height: number; words: OcrWord[]; fixed: number }
interface Source { id: number; file: File; kind: 'image' | 'pdf'; pages?: number; hasText?: boolean }

const ACCEPT = 'image/png,image/jpeg,image/webp,image/bmp,image/gif,application/pdf,.pdf';
const MAX_PAGES = 50;
const LOW = 70; // 이 신뢰도 미만 단어는 확인 필요로 표시
const LANG_KEY = 'toolbox:ocr-lang';
const abs = (p: string) => new URL(withBase(p), location.href).href;
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** canvas → 흰 바탕 PNG (투명 부분이 검게 인식되지 않게) */
async function canvasToPng(src: CanvasImageSource, w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(src, 0, 0, w, h);
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('이미지 변환 실패'))), 'image/png'));
  canvas.width = canvas.height = 0;
  return { blob, width: w, height: h };
}

/** 사진: EXIF 방향 반영, 긴 변 5000px 넘으면 줄임 */
async function prepareImage(file: Blob) {
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('이미지를 열 수 없어요 (HEIC는 HEIC 변환 도구로 먼저 JPG로 바꿔 주세요)');
  });
  const s = Math.min(1, 5000 / Math.max(bmp.width, bmp.height));
  const out = await canvasToPng(bmp, Math.round(bmp.width * s), Math.round(bmp.height * s));
  bmp.close();
  return out;
}

export default function OcrTool() {
  const [lang, setLang] = useState<OcrLang>('kor+eng');
  const [sources, setSources] = useState<Source[]>([]);
  const [range, setRange] = useState('');
  const [results, setResults] = useState<PageResult[]>([]);
  const [current, setCurrent] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ label: '', value: 0 });
  const [error, setError] = useState('');
  const [merge, setMerge] = useState(false);
  const [mark, setMark] = useState(true);
  const workerRef = useRef<{ lang: OcrLang; w: Promise<OcrWorker> } | null>(null);
  const korRef = useRef<Promise<OcrWorker> | null>(null); // 한글 보정용 (kor 단독, 한 줄 모드)
  const cancelRef = useRef(false);
  // tesseract.js의 terminate()는 진행 중인 작업을 끝내지(reject) 않아서, 멈추기는 이 약속과 경주시켜 빠져나온다
  const stopRef = useRef<() => void>(() => {});
  const onProgressRef = useRef<(status: string, p: number) => void>(() => {});
  const nextId = useRef(1);

  useEffect(() => {
    const saved = localStorage.getItem(LANG_KEY) as OcrLang | null;
    if (saved && saved in OCR_LANG_LABEL) setLang(saved);
    return () => {
      workerRef.current?.w.then((w) => w.terminate()).catch(() => {});
      korRef.current?.then((w) => w.terminate()).catch(() => {});
    };
  }, []);

  const paths = () => ({ workerPath: abs('/ocr/worker.min.js'), corePath: abs('/ocr/core'), langPath: abs('/ocr/lang') });
  const getKor = () => {
    if (korRef.current) return korRef.current;
    const w = createOcrWorker('kor', { paths: paths() }).then(async (k) => {
      await k.setParameters({ tessedit_pageseg_mode: '7' as never });
      return k;
    });
    korRef.current = w;
    w.catch(() => {
      if (korRef.current === w) korRef.current = null;
    });
    return w;
  };

  const getWorker = (l: OcrLang) => {
    if (workerRef.current?.lang === l) return workerRef.current.w;
    workerRef.current?.w.then((w) => w.terminate()).catch(() => {});
    const w = createOcrWorker(l, {
      paths: paths(),
      onProgress: (p) => onProgressRef.current(p.status, p.progress),
    });
    workerRef.current = { lang: l, w };
    w.catch(() => {
      if (workerRef.current?.w === w) workerRef.current = null;
    });
    return w;
  };

  const clearResults = () => {
    results.forEach((r) => URL.revokeObjectURL(r.url));
    setResults([]);
    setCurrent(0);
  };

  const addFiles = async (files: File[], autoRun = false) => {
    setError('');
    const added: Source[] = [];
    for (const file of files) {
      const s: Source = { id: nextId.current++, file, kind: isPdf(file) ? 'pdf' : 'image' };
      if (s.kind === 'pdf') {
        try {
          const { openPdf, closePdf } = await import('@/lib/pdfRender');
          const doc = await openPdf(await readAsBytes(file));
          s.pages = doc.numPages;
          for (let p = 1; p <= Math.min(3, doc.numPages) && !s.hasText; p++) {
            const tc = await (await doc.getPage(p)).getTextContent();
            s.hasText = tc.items.some((i) => 'str' in i && /\S/.test(i.str));
          }
          await closePdf(doc);
        } catch (e) {
          setError(`${file.name}: PDF를 열 수 없어요 (${(e as Error).message})`);
          continue;
        }
      }
      added.push(s);
    }
    const next = [...sources, ...added];
    setSources(next);
    const pdf = next.find((s) => s.kind === 'pdf');
    if (pdf && !range) setRange(pdf.pages! > MAX_PAGES ? `1-${MAX_PAGES}` : '');
    if (autoRun && added.length) void run(next);
  };

  // 스크린샷 붙여 넣기 (Ctrl+V): 바로 인식 시작
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy) return;
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA)$/.test(target.tagName)) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
      void addFiles(files.map((f, i) => new File([f], `붙여넣기-${stamp}${files.length > 1 ? `-${i + 1}` : ''}.png`, { type: f.type })), true);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  /** 인식할 쪽 목록 만들기 (PDF는 범위 적용) */
  const plan = (list: Source[]) => {
    const jobs: { src: Source; page?: number }[] = [];
    for (const s of list) {
      if (s.kind === 'image') jobs.push({ src: s });
      else {
        const pages = range.trim() ? parsePageRanges(range, s.pages!).flat() : Array.from({ length: s.pages! }, (_, i) => i);
        for (const p of pages) jobs.push({ src: s, page: p + 1 });
      }
    }
    if (jobs.length > MAX_PAGES) throw new Error(`한 번에 ${MAX_PAGES}쪽까지 할 수 있어요 (지금 ${jobs.length}쪽). 쪽 범위를 줄여 주세요`);
    return jobs;
  };

  const run = async (list = sources) => {
    setError('');
    let jobs: ReturnType<typeof plan>;
    try {
      jobs = plan(list);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    if (!jobs.length) return;
    clearResults();
    setBusy(true);
    cancelRef.current = false;
    const stopped = new Promise<never>((_, reject) => {
      stopRef.current = () => reject(new Error('stopped'));
    });
    stopped.catch(() => {});
    const guard = <T,>(p: Promise<T>) => Promise.race([p, stopped]);
    const out: PageResult[] = [];
    const pdfDocs = new Map<number, Awaited<ReturnType<typeof import('@/lib/pdfRender')['openPdf']>>>();
    const pdfLib = list.some((s) => s.kind === 'pdf') ? await import('@/lib/pdfRender') : null;
    try {
      setProgress({ label: 'OCR 엔진 준비 중', value: 0 });
      let done = 0;
      onProgressRef.current = (status, p) => {
        const label = statusLabel(status);
        setProgress({ label: status.startsWith('recognizing') ? `${label} (${done + 1}/${jobs.length})` : label, value: status.startsWith('recognizing') ? (done + p) / jobs.length : 0 });
      };
      const worker = await guard(getWorker(lang));
      for (const job of jobs) {
        if (cancelRef.current) break;
        const multiPage = job.src.kind === 'pdf';
        setProgress({ label: `${multiPage ? `${job.page}쪽 그리는 중` : '이미지 준비 중'} (${done + 1}/${jobs.length})`, value: done / jobs.length });
        let img: { blob: Blob; width: number; height: number };
        if (job.src.kind === 'image') img = await prepareImage(job.src.file);
        else {
          let doc = pdfDocs.get(job.src.id);
          if (!doc) pdfDocs.set(job.src.id, (doc = await pdfLib!.openPdf(await readAsBytes(job.src.file))));
          const vp = (await doc.getPage(job.page!)).getViewport({ scale: 1 });
          img = await pdfLib!.renderPage(doc, job.page!, { scale: renderScale(vp.width, vp.height), format: 'image/png' });
        }
        if (cancelRef.current) break;
        const { data } = await guard(worker.recognize(img.blob, {}, { text: true, blocks: true }));
        const words = flattenWords(data.blocks);
        let fixed = 0;
        if (lang === 'kor+eng' && !cancelRef.current) {
          setProgress((p) => ({ ...p, label: `한글 보정 중 (${done + 1}/${jobs.length})` }));
          fixed = await guard(recheckKorean(img.blob, words, getKor, img));
        }
        out.push({
          key: `${job.src.id}-${job.page ?? 0}`,
          label: list.length > 1 || multiPage ? `${job.src.file.name}${multiPage ? ` ${job.page}쪽` : ''}` : job.src.file.name,
          text: tidyText(applyFixes(data.text, words)),
          confidence: data.confidence,
          url: URL.createObjectURL(img.blob),
          width: img.width,
          height: img.height,
          words,
          fixed,
        });
        setResults([...out]);
        done++;
      }
    } catch (e) {
      if (!cancelRef.current) setError(`인식하지 못했어요: ${(e as Error).message ?? e}`);
    } finally {
      if (cancelRef.current) setError(`멈췄어요. ${out.length}/${jobs.length}개까지 인식했어요`);
      stopRef.current = () => {};
      for (const d of pdfDocs.values()) await pdfLib?.closePdf(d).catch(() => {});
      onProgressRef.current = () => {};
      setBusy(false);
    }
  };

  const cancel = () => {
    cancelRef.current = true;
    stopRef.current();
    // 인식 중인 쪽은 워커를 끝내야 멈춘다 (다음 실행 때 새로 만든다)
    workerRef.current?.w.then((w) => w.terminate()).catch(() => {});
    workerRef.current = null;
    korRef.current?.then((w) => w.terminate()).catch(() => {});
    korRef.current = null;
  };

  const changeLang = (l: OcrLang) => {
    setLang(l);
    localStorage.setItem(LANG_KEY, l);
  };

  const pageText = (r: PageResult) => (merge ? joinLines(r.text) : r.text);
  const allText = results.length > 1 ? results.map((r) => `--- ${r.label} ---\n${pageText(r)}`).join('\n\n') : results[0] ? pageText(results[0]) : '';
  const isLow = (w: OcrWord) => w.original === undefined && w.confidence < LOW && !!w.text.trim();
  const lowWords = results.reduce((n, r) => n + r.words.filter(isLow).length, 0);
  const fixedWords = results.reduce((n, r) => n + r.fixed, 0);
  const avg = results.length ? results.reduce((n, r) => n + r.confidence, 0) / results.length : 0;
  const view = results[Math.min(current, results.length - 1)];
  const textPdf = sources.find((s) => s.hasText);
  const totalPdfPages = sources.filter((s) => s.kind === 'pdf').reduce((n, s) => n + (s.pages ?? 0), 0);

  return (
    <div className="stack">
      <section className="card stack">
        <Dropzone accept={ACCEPT} multiple onFiles={(f) => void addFiles(f)} title="이미지나 스캔 PDF를 끌어다 놓으세요" hint="PNG·JPG·WebP·PDF · 스크린샷은 Ctrl+V로 붙여 넣으면 바로 인식해요" />
        {sources.length > 0 && (
          <ul className="file-list">
            {sources.map((s) => (
              <li key={s.id} className="file-item">
                <div className="meta">
                  <div className="fname" title={s.file.name}>{s.file.name}</div>
                  <div className="finfo">{s.kind === 'pdf' ? `PDF ${s.pages}쪽 · ` : ''}{formatBytes(s.file.size)}</div>
                </div>
                <div className="actions">
                  <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setSources(sources.filter((x) => x.id !== s.id))}>빼기</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {textPdf && <div className="alert info">{textPdf.file.name}에는 이미 글자 정보가 들어 있어요. PDF 뷰어에서 바로 복사하는 쪽이 더 정확해요 (스캔한 쪽이 섞여 있다면 OCR도 괜찮아요).</div>}
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field">
            언어
            <Segmented<OcrLang> value={lang} onChange={changeLang} options={(Object.keys(OCR_LANG_LABEL) as OcrLang[]).map((v) => ({ value: v, label: OCR_LANG_LABEL[v] }))} />
          </div>
          {totalPdfPages > 0 && (
            <label className="field grow">
              PDF 쪽 범위 (비우면 전체, 최대 {MAX_PAGES}쪽)
              <input className="input" value={range} placeholder="예: 1-3, 5" onChange={(e) => setRange(e.target.value)} disabled={busy} />
            </label>
          )}
          {busy ? (
            <button type="button" className="btn" onClick={cancel}>멈추기</button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={!sources.length} onClick={() => void run()}>텍스트 추출</button>
          )}
          {!busy && sources.length > 0 && <button type="button" className="btn" onClick={() => { setSources([]); clearResults(); setRange(''); setError(''); }}>모두 지우기</button>}
        </div>
        {busy && (
          <div className="stack" style={{ gap: 4 }}>
            <progress max={1} value={progress.value || undefined} style={{ width: '100%' }} />
            <span className="small muted">{progress.label}</span>
          </div>
        )}
        {error && <div className="alert error">{error}</div>}
        <p className="small muted" style={{ margin: 0 }}>처음 한 번은 OCR 엔진과 언어 데이터(한국어+영어 약 6MB, 한국어만 약 3MB)를 받아요. 그다음부터는 브라우저에 저장돼서 바로 시작해요. 파일은 서버로 보내지 않아요.</p>
      </section>

      {results.length > 0 && (
        <section className="card stack">
          <div className="row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="grow">
              <b>{results.length}개</b> 인식 · 평균 신뢰도 <b>{avg.toFixed(0)}%</b>
              {fixedWords > 0 && <> · <span className="badge" title="영어로 잘못 읽힌 한글 단어를 한국어 모델로 다시 읽어 고쳤어요">한글 보정 {fixedWords}개</span></>}
              {lowWords > 0 && <> · <span className="badge warn">확인이 필요한 단어 {lowWords}개</span></>}
            </span>
            <label className="check"><input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} /> 문단 안 줄바꿈 합치기</label>
            <CopyButton text={allText} label="전체 복사" />
            <button type="button" className="btn btn-sm" onClick={() => downloadBlob(new Blob([allText], { type: 'text/plain;charset=utf-8' }), `${stripExt(sources[0]?.file.name ?? 'ocr')}.txt`)}>.txt 저장</button>
          </div>
          <div className="grid-2">
            <textarea className="input mono ocr-text" readOnly value={allText} aria-label="인식한 텍스트" />
            {view && (
              <div className="stack" style={{ gap: 8 }}>
                <div className="row" style={{ alignItems: 'center' }}>
                  {results.length > 1 ? (
                    <select className="input grow" value={Math.min(current, results.length - 1)} onChange={(e) => setCurrent(Number(e.target.value))}>
                      {results.map((r, i) => <option key={r.key} value={i}>{r.label} ({r.confidence.toFixed(0)}%)</option>)}
                    </select>
                  ) : <span className="grow small muted">{view.label} · 신뢰도 {view.confidence.toFixed(0)}%</span>}
                  <label className="check small"><input type="checkbox" checked={mark} onChange={(e) => setMark(e.target.checked)} /> 확인 필요 표시</label>
                </div>
                <div className="ocr-preview">
                  <img src={view.url} alt={view.label} />
                  {mark && (
                    <svg viewBox={`0 0 ${view.width} ${view.height}`} preserveAspectRatio="none" aria-hidden>
                      {view.words.filter((w) => isLow(w) || w.original !== undefined).map((w, i) => (
                        <rect key={i} className={w.original !== undefined ? 'fixed' : undefined} x={w.bbox.x0} y={w.bbox.y0} width={w.bbox.x1 - w.bbox.x0} height={w.bbox.y1 - w.bbox.y0}>
                          <title>{w.original !== undefined ? `${w.original} → ${w.text} (한글 보정, ${w.confidence.toFixed(0)}%)` : `${w.text} (${w.confidence.toFixed(0)}%)`}</title>
                        </rect>
                      ))}
                    </svg>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
