// PDF 합치기
import { useState } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import FileRow, { moveItem } from '@/components/ui/FileRow';
import { downloadBlob, formatBytes, readAsBytes } from '@/lib/download';

interface Item {
  id: string;
  file: File;
  pages?: number;
  error?: string;
}

export default function PdfMerge() {
  const [items, setItems] = useState<Item[]>([]);
  const [outName, setOutName] = useState('merged.pdf');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ bytes: Uint8Array; pages: number } | null>(null);

  const addFiles = async (files: File[]) => {
    setResult(null);
    const added = files.map((file) => ({ id: crypto.randomUUID(), file }));
    setItems((prev) => [...prev, ...added]);
    // 페이지 수는 비동기로 채운다 (암호 걸린 파일 등은 여기서 걸러짐)
    const { getPageCount } = await import('@/lib/pdf');
    for (const it of added) {
      try {
        const pages = await getPageCount(await readAsBytes(it.file), it.file.name);
        setItems((prev) => prev.map((p) => (p.id === it.id ? { ...p, pages } : p)));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setItems((prev) => prev.map((p) => (p.id === it.id ? { ...p, error: msg } : p)));
      }
    }
  };

  const merge = async () => {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const { mergePdfs } = await import('@/lib/pdf');
      const inputs = await Promise.all(items.map(async (it) => ({ name: it.file.name, bytes: await readAsBytes(it.file) })));
      const bytes = await mergePdfs(inputs);
      const pages = items.reduce((s, it) => s + (it.pages ?? 0), 0);
      setResult({ bytes, pages });
      downloadBlob(bytes, outName || 'merged.pdf', 'application/pdf');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const hasError = items.some((it) => it.error);
  const totalPages = items.reduce((s, it) => s + (it.pages ?? 0), 0);

  return (
    <div className="stack">
      <Dropzone accept="application/pdf,.pdf" multiple onFiles={addFiles} title="PDF 파일들을 끌어다 놓거나 클릭해서 선택" hint="여러 개를 한 번에 골라도 돼요. 순서는 아래에서 바꿀 수 있어요." />

      {items.length > 0 && (
        <section className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{items.length}개 파일 · 총 {totalPages}쪽</strong>
            <div className="row">
              <button type="button" className="btn btn-sm" onClick={() => setItems((p) => [...p].sort((a, b) => a.file.name.localeCompare(b.file.name, 'ko', { numeric: true })))}>이름순 정렬</button>
              <button type="button" className="btn btn-sm" onClick={() => { setItems([]); setResult(null); }}>모두 지우기</button>
            </div>
          </div>
          <ul className="file-list">
            {items.map((it, i) => (
              <FileRow
                key={it.id}
                index={i}
                total={items.length}
                name={it.file.name}
                info={it.error ? <span style={{ color: 'var(--danger)' }}>{it.error}</span> : `${formatBytes(it.file.size)} · ${it.pages ?? '…'}쪽`}
                onMove={(a, b) => setItems((p) => moveItem(p, a, b))}
                onRemove={(idx) => setItems((p) => p.filter((_, j) => j !== idx))}
              />
            ))}
          </ul>
          <div className="row">
            <label className="field grow">저장할 파일 이름<input className="input" value={outName} onChange={(e) => setOutName(e.target.value)} /></label>
            <button type="button" className="btn btn-primary" disabled={busy || items.length < 2 || hasError} onClick={merge}>
              {busy ? '합치는 중…' : 'PDF 합치기'}
            </button>
          </div>
          {items.length < 2 && <p className="muted small" style={{ margin: 0 }}>2개 이상 넣어야 합칠 수 있어요</p>}
          {hasError && <div className="alert error">열 수 없는 파일을 빼고 다시 시도해 주세요</div>}
          {error && <div className="alert error">{error}</div>}
          {result && (
            <div className="alert ok row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span>완료! {result.pages}쪽 · {formatBytes(result.bytes.length)}</span>
              <button type="button" className="btn btn-sm" onClick={() => downloadBlob(result.bytes, outName || 'merged.pdf', 'application/pdf')}>다시 받기</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
