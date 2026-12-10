// PDF 페이지 정리: 쪽 회전·삭제·순서 바꾸기, 여러 PDF 쪽 섞기 (미리보기 격자)
import { useEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import { downloadBlob, formatBytes, readAsBytes, stripExt } from '@/lib/download';
import { dropItem, idsBetween, idsByParity, itemsForFile, moveItem, removeItems, reverseItems, rotateItems, summarize, type PageItem } from '@/lib/pageOrganize';

type PdfWorker = ReturnType<typeof import('@/lib/pdfRender').createPdfWorker>;
/** 미리보기용 pdf.js 워커는 하나만 띄워 두고 같이 쓴다 (파일마다 띄우면 느리다) */
let thumbWorker: PdfWorker | null = null;

interface Source {
  file: File;
  pages: number;
}

interface Thumb {
  url: string;
}

interface Doc {
  items: PageItem[];
  /** 되돌리기용 이전 상태들 (최근 50개) */
  past: PageItem[][];
}

/** 미리보기 긴 변 (px). 화면에는 140px 안팎으로 보이는데 고해상도 화면을 생각해 넉넉히 */
const THUMB_PX = 260;

const fileLetter = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `F${i + 1}`);
const thumbKey = (it: Pick<PageItem, 'src' | 'index'>) => `${it.src}:${it.index}`;

export default function PdfOrganize() {
  const [sources, setSources] = useState<Source[]>([]);
  const [doc, setDoc] = useState<Doc>({ items: [], past: [] });
  const [initial, setInitial] = useState<PageItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [thumbs, setThumbs] = useState<Record<string, Thumb>>({});
  const [rendering, setRendering] = useState<{ done: number; total: number } | null>(null);
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [outName, setOutName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ bytes: Uint8Array; name: string; pages: number; mode: 'in-place' | 'copy' } | null>(null);

  const lastClick = useRef<number | null>(null);
  const thumbsRef = useRef(thumbs);
  thumbsRef.current = thumbs;
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  /** 미리보기 그리기를 차례로 줄 세운다 (파일을 연달아 넣어도 한 번에 하나씩) */
  const renderQueue = useRef(Promise.resolve());
  const alive = useRef(true);

  const { items } = doc;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const t of Object.values(thumbsRef.current)) URL.revokeObjectURL(t.url);
    };
  }, []);

  /** 목록을 바꾸고 이전 상태를 되돌리기용으로 쌓는다. 바뀐 게 없으면 쌓지 않는다 */
  const commit = (fn: (items: PageItem[]) => PageItem[]) => {
    setDone(null);
    setDoc((d) => {
      const next = fn(d.items);
      return next === d.items ? d : { items: next, past: [...d.past.slice(-49), d.items] };
    });
  };

  const undo = () => {
    setDone(null);
    setDoc((d) => (d.past.length ? { items: d.past[d.past.length - 1], past: d.past.slice(0, -1) } : d));
  };

  // Ctrl+Z 되돌리기, Delete 선택한 쪽 지우기 (입력 칸에 있을 때는 그 칸의 기능을 쓴다)
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (!items.length && !doc.past.length) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
    } else if (e.key === 'Delete' && selected.size) {
      e.preventDefault();
      removeSelected();
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const renderThumbs = (src: number, file: File, pages: number) => {
    renderQueue.current = renderQueue.current.then(async () => {
      if (!alive.current) return;
      setRendering((r) => ({ done: r?.done ?? 0, total: (r?.total ?? 0) + pages }));
      const { openPdf, renderPage, closePdf, createPdfWorker } = await import('@/lib/pdfRender');
      thumbWorker ??= createPdfWorker();
      let pdf: Awaited<ReturnType<typeof openPdf>> | null = null;
      try {
        pdf = await openPdf(await readAsBytes(file), { worker: thumbWorker });
        for (let n = 1; n <= pages && alive.current; n++) {
          const page = await pdf.getPage(n);
          const vp = page.getViewport({ scale: 1 });
          const { blob } = await renderPage(pdf, n, { scale: THUMB_PX / Math.max(vp.width, vp.height), format: 'image/jpeg', quality: 0.8 });
          const url = URL.createObjectURL(blob);
          if (!alive.current) {
            URL.revokeObjectURL(url);
            break;
          }
          setThumbs((t) => ({ ...t, [`${src}:${n - 1}`]: { url } }));
          setRendering((r) => (r ? { ...r, done: r.done + 1 } : r));
        }
      } catch {
        // 미리보기를 못 그려도 정리·저장은 된다 (pdf-lib로 이미 열어 봤다). 그리지 못한 쪽은 번호만 보인다
        setRendering((r) => (r ? { ...r, done: r.done + pages } : r));
      } finally {
        if (pdf) await closePdf(pdf).catch(() => {});
      }
      setRendering((r) => (r && r.done >= r.total ? null : r));
    });
  };

  const addFiles = async (files: File[]) => {
    setError('');
    setDone(null);
    const { getPageCount } = await import('@/lib/pdf');
    const bad: string[] = [];
    for (const file of files) {
      let pages: number;
      try {
        pages = await getPageCount(await readAsBytes(file), file.name);
      } catch (e) {
        bad.push(e instanceof Error ? e.message : String(e));
        continue;
      }
      if (pages === 0) {
        bad.push(`${file.name}: 쪽이 없는 PDF예요`);
        continue;
      }
      const src = sourcesRef.current.length;
      sourcesRef.current = [...sourcesRef.current, { file, pages }];
      setSources(sourcesRef.current);
      const added = itemsForFile(src, pages);
      // 파일을 넣는 것도 되돌릴 수 있게 commit으로
      commit((list) => [...list, ...added]);
      setInitial((list) => [...list, ...added]);
      setOutName((n) => n || `${stripExt(file.name)}_정리.pdf`);
      renderThumbs(src, file, pages);
    }
    if (bad.length) setError(bad.join('\n'));
  };

  const clearAll = () => {
    for (const t of Object.values(thumbsRef.current)) URL.revokeObjectURL(t.url);
    sourcesRef.current = [];
    setSources([]);
    setDoc({ items: [], past: [] });
    setInitial([]);
    setSelected(new Set());
    setThumbs({});
    setOutName('');
    setError('');
    setDone(null);
    lastClick.current = null;
  };

  // ── 선택 ──
  const clickPage = (i: number, e: MouseEvent) => {
    const id = items[i].id;
    // 업데이터는 나중에 실행되므로, 아래에서 바꾸기 전의 마지막 클릭 위치를 미리 잡아 둔다
    const last = lastClick.current;
    const range = e.shiftKey && last !== null && last < items.length ? idsBetween(items, last, i) : null;
    setSelected((prev) => {
      const next = new Set(prev);
      if (range) for (const x of range) next.add(x);
      else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    lastClick.current = i;
  };
  const selectWhere = (ids: Iterable<string>) => {
    setSelected(new Set(ids));
    lastClick.current = null;
  };

  // ── 바꾸기 ──
  /** 고른 쪽이 있으면 그 쪽만, 없으면 전체 */
  const targets = () => (selected.size ? selected : new Set(items.map((it) => it.id)));
  const rotate = (delta: number, ids: ReadonlySet<string> = targets()) => commit((list) => rotateItems(list, ids, delta));
  const removeSelected = () => {
    if (!selected.size) return;
    const ids = selected;
    commit((list) => removeItems(list, ids));
    setSelected(new Set());
    lastClick.current = null;
  };
  const removeOne = (id: string) => {
    commit((list) => removeItems(list, new Set([id])));
    setSelected((s) => {
      if (!s.has(id)) return s;
      const next = new Set(s);
      next.delete(id);
      return next;
    });
  };
  const resetAll = () => {
    commit(() => initial);
    setSelected(new Set());
  };

  // ── 끌어다 놓기 ──
  const onDragStart = (e: DragEvent, id: string) => {
    setDragId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id); // Firefox는 데이터가 있어야 끌기가 시작된다
  };
  const isFileDrag = (e: DragEvent) => Array.from(e.dataTransfer.types).includes('Files');
  const onDragOver = (e: DragEvent, id: string) => {
    if (!dragId) {
      if (isFileDrag(e)) e.preventDefault(); // 바깥 파일은 격자 어디에 놓아도 맨 뒤에 붙는다
      return;
    }
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const after = e.clientX > r.left + r.width / 2;
    setDrop((d) => (d && d.id === id && d.after === after ? d : { id, after }));
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const target = drop;
    const from = dragId;
    setDrop(null);
    setDragId(null);
    // 바깥에서 PDF 파일을 격자에 떨어뜨리면 추가
    if (!from && e.dataTransfer.files.length) {
      const pdfs = Array.from(e.dataTransfer.files).filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
      if (pdfs.length) addFiles(pdfs);
      return;
    }
    if (!from || !target) return;
    commit((list) => {
      const a = list.findIndex((it) => it.id === from);
      const b = list.findIndex((it) => it.id === target.id);
      return a < 0 || b < 0 ? list : dropItem(list, a, b, target.after);
    });
  };
  const onDragEnd = () => {
    setDragId(null);
    setDrop(null);
  };

  // ── 저장 ──
  const sum = summarize(items, sources.map((s) => s.pages));
  const usedSrc = new Set(items.map((it) => it.src));
  const keepsDocData = usedSrc.size === 1 && sum.pages === sources[[...usedSrc][0]]?.pages && new Set(items.map((it) => it.index)).size === items.length;

  const save = async () => {
    setBusy(true);
    setError('');
    setDone(null);
    try {
      const { organizePdf } = await import('@/lib/pdf');
      const srcs = await Promise.all(sources.map(async (s) => ({ name: s.file.name, bytes: await readAsBytes(s.file) })));
      const r = await organizePdf(srcs, items.map(({ src, index, rotate }) => ({ src, index, rotate })));
      const name = (outName.trim() || 'organized.pdf').replace(/(\.pdf)?$/i, '.pdf');
      downloadBlob(r.bytes, name, 'application/pdf');
      setDone({ bytes: r.bytes, name, pages: items.length, mode: r.mode });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const multi = sources.length > 1;
  // rotateItems는 돌린 쪽만 새 객체로 만들어서, 객체가 같은 순서로 같으면 처음 상태다
  const pristine = items.length === initial.length && items.every((it, i) => it === initial[i]);
  const scope = selected.size ? `선택한 ${selected.size}쪽` : '전체';
  const changes = [sum.removed > 0 && `${sum.removed}쪽 지움`, sum.rotated > 0 && `${sum.rotated}쪽 돌림`, sum.reordered && '순서 바뀜'].filter(Boolean);

  return (
    <div className="stack">
      <Dropzone
        accept="application/pdf,.pdf"
        multiple
        onFiles={addFiles}
        title={sources.length ? 'PDF를 더 넣으려면 끌어다 놓거나 클릭' : 'PDF 파일을 끌어다 놓거나 클릭해서 선택'}
        hint={sources.length ? '더 넣은 PDF의 쪽은 맨 뒤에 붙어요. 끌어다 원하는 자리로 옮기세요.' : '여러 개를 넣으면 쪽이 차례로 이어져요. 파일은 업로드되지 않아요.'}
      />
      {error && <div className="alert error" style={{ whiteSpace: 'pre-line' }}>{error}</div>}

      {sources.length > 0 && (
        <section className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <span>
              <strong>{sum.pages}쪽</strong>
              <span className="muted small"> · 원본 {sum.original}쪽{changes.length ? ` · ${changes.join(' · ')}` : ''}</span>
            </span>
            <div className="row">
              <button type="button" className="btn btn-sm" onClick={undo} disabled={!doc.past.length} title="Ctrl+Z">되돌리기</button>
              <button type="button" className="btn btn-sm" onClick={resetAll} disabled={pristine}>처음 상태로</button>
              <button type="button" className="btn btn-sm" onClick={clearAll}>모두 지우기</button>
            </div>
          </div>

          {multi && (
            <div className="row po-files" style={{ alignItems: 'center' }}>
              {sources.map((s, i) => (
                <button key={i} type="button" className="btn btn-sm" title="이 파일의 쪽만 고르기" onClick={() => selectWhere(items.filter((it) => it.src === i).map((it) => it.id))}>
                  <span className="po-src">{fileLetter(i)}</span> {s.file.name} · {s.pages}쪽
                </button>
              ))}
            </div>
          )}

          <div className="row po-tools" style={{ alignItems: 'center' }}>
            <span className="muted small">고르기</span>
            <button type="button" className="btn btn-sm" onClick={() => selectWhere(items.map((it) => it.id))}>전체</button>
            <button type="button" className="btn btn-sm" onClick={() => selectWhere(idsByParity(items, 'odd'))}>홀수 번째</button>
            <button type="button" className="btn btn-sm" onClick={() => selectWhere(idsByParity(items, 'even'))}>짝수 번째</button>
            <button type="button" className="btn btn-sm" onClick={() => selectWhere([])} disabled={!selected.size}>선택 해제</button>
          </div>
          <div className="row po-tools" style={{ alignItems: 'center' }}>
            <span className="muted small">{scope}</span>
            <button type="button" className="btn btn-sm" onClick={() => rotate(-90)}>⟲ 왼쪽 90°</button>
            <button type="button" className="btn btn-sm" onClick={() => rotate(90)}>⟳ 오른쪽 90°</button>
            <button type="button" className="btn btn-sm" onClick={() => rotate(180)}>180°</button>
            <button type="button" className="btn btn-sm" onClick={removeSelected} disabled={!selected.size} title="Delete">지우기</button>
            <button type="button" className="btn btn-sm" onClick={() => commit(reverseItems)} disabled={items.length < 2}>순서 뒤집기</button>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            쪽을 눌러 고르고(Shift+클릭은 범위), 끌어다 놓아 순서를 바꿔요. 쪽 아래 ◀ ▶로도 옮길 수 있어요.
            {rendering && ` 미리보기 그리는 중 ${rendering.done}/${rendering.total}`}
          </p>

          {items.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>남은 쪽이 없어요. 되돌리기나 처음 상태로를 누르세요.</p>
          ) : (
            <ol className="po-grid" onDragOver={(e) => isFileDrag(e) && e.preventDefault()} onDrop={onDrop}>
              {items.map((it, i) => {
                const sel = selected.has(it.id);
                const th = thumbs[thumbKey(it)];
                const label = `${multi ? fileLetter(it.src) : ''}${it.index + 1}`;
                const cls = ['po-item', sel && 'sel', dragId === it.id && 'dragging', drop?.id === it.id && (drop.after ? 'drop-after' : 'drop-before')].filter(Boolean).join(' ');
                return (
                  <li key={it.id} className={cls} draggable onDragStart={(e) => onDragStart(e, it.id)} onDragOver={(e) => onDragOver(e, it.id)} onDragEnd={onDragEnd} data-page={label}>
                    {/* button 안에서는 Firefox가 끌기를 시작하지 않아서 div에 버튼 역할을 준다 */}
                    <div
                      role="button"
                      tabIndex={0}
                      className="po-thumb"
                      aria-pressed={sel}
                      aria-label={`${i + 1}번째: ${sources[it.src]?.file.name} ${it.index + 1}쪽${it.rotate ? `, ${it.rotate}° 돌림` : ''}`}
                      onClick={(e) => clickPage(i, e)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          clickPage(i, e as unknown as MouseEvent);
                        }
                      }}
                    >
                      {th ? <img src={th.url} alt="" draggable={false} style={{ transform: it.rotate ? `rotate(${it.rotate}deg)` : undefined }} /> : <span className="muted small">…</span>}
                      <span className="po-check" aria-hidden="true">{sel ? '✓' : ''}</span>
                      {it.rotate !== 0 && <span className="po-rot">{it.rotate}°</span>}
                    </div>
                    <div className="po-bar">
                      <button type="button" className="btn btn-ghost" aria-label="앞으로" title="앞으로" disabled={i === 0} onClick={() => commit((l) => moveItem(l, i, i - 1))}>◀</button>
                      <button type="button" className="btn btn-ghost" aria-label="왼쪽으로 돌리기" title="왼쪽으로 돌리기" onClick={() => rotate(-90, new Set([it.id]))}>⟲</button>
                      <span className="po-no" title={`${sources[it.src]?.file.name} ${it.index + 1}쪽`}>{label}</span>
                      <button type="button" className="btn btn-ghost" aria-label="오른쪽으로 돌리기" title="오른쪽으로 돌리기" onClick={() => rotate(90, new Set([it.id]))}>⟳</button>
                      <button type="button" className="btn btn-ghost" aria-label="뒤로" title="뒤로" disabled={i === items.length - 1} onClick={() => commit((l) => moveItem(l, i, i + 1))}>▶</button>
                    </div>
                    <button type="button" className="po-del" aria-label="이 쪽 지우기" title="이 쪽 지우기" onClick={() => removeOne(it.id)}>✕</button>
                  </li>
                );
              })}
            </ol>
          )}

          <div className="row">
            <label className="field grow">
              저장할 파일 이름
              <input className="input" value={outName} onChange={(e) => setOutName(e.target.value)} />
            </label>
            <button type="button" className="btn btn-primary" disabled={busy || items.length === 0} onClick={save}>
              {busy ? '저장 중…' : 'PDF 저장'}
            </button>
          </div>
          {items.length > 0 && (
            <p className="muted small" style={{ margin: 0 }}>
              {keepsDocData
                ? '지운 쪽이 없어서 원본 파일을 그대로 고쳐 저장해요. 책갈피·입력 양식·문서 정보가 남아요.'
                : '쪽을 지웠거나 여러 파일을 섞어서 남길 쪽만 새 PDF로 옮겨 담아요. 지운 쪽 내용은 파일에 남지 않고, 책갈피·입력 양식은 빠져요.'}
            </p>
          )}
          {done && (
            <div className="alert ok row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{done.pages}쪽 PDF를 저장했어요 ({formatBytes(done.bytes.length)})</span>
              <button type="button" className="btn btn-sm" onClick={() => downloadBlob(done.bytes, done.name, 'application/pdf')}>다시 받기</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
