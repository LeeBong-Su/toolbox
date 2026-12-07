// HEIC → JPG·PNG·WebP (아이폰 사진). 여러 장, 크기 줄이기, zip 저장
import { useEffect, useRef, useState } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob, formatBytes, readAsBytes, stripExt, zipFiles } from '@/lib/download';
import { HEIC_ACCEPT, sniffImage, type SniffedImage } from '@/lib/fileTypes';
import { EXT, type OutFormat } from '@/lib/image';

interface Item {
  id: string;
  file: File;
  kind?: SniffedImage;
  out?: { blob: Blob; url: string; width: number; height: number; srcWidth: number; srcHeight: number; ms: number };
  error?: string;
  working?: boolean;
}

const KIND_LABEL: Partial<Record<SniffedImage, string>> = { heif: 'HEIC', avif: 'AVIF', jpeg: '속은 JPG', png: '속은 PNG', webp: '속은 WebP' };
const SIZES = [
  { value: '0', label: '원본 크기' },
  { value: '3000', label: '긴 변 3000px' },
  { value: '2048', label: '긴 변 2048px' },
  { value: '1280', label: '긴 변 1280px' },
];

export default function HeicConvert() {
  const [items, setItems] = useState<Item[]>([]);
  const [format, setFormat] = useState<OutFormat>('image/jpeg');
  const [quality, setQuality] = useState(90);
  const [maxSide, setMaxSide] = useState('0');
  const [busy, setBusy] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(
    () => () => {
      itemsRef.current.forEach((it) => it.out && URL.revokeObjectURL(it.out.url));
      import('@/lib/heic').then((m) => m.disposeHeicWorker());
    },
    [],
  );

  const update = (id: string, patch: Partial<Item>) => setItems((p) => p.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const add = async (files: File[]) => {
    const added = files.map((file) => ({ id: crypto.randomUUID(), file }));
    setItems((p) => [...p, ...added]);
    for (const it of added) {
      const head = await readAsBytes(it.file.slice(0, 64));
      update(it.id, { kind: sniffImage(head) });
    }
  };

  const clear = () => {
    items.forEach((it) => it.out && URL.revokeObjectURL(it.out.url));
    setItems([]);
  };

  const convertAll = async () => {
    setBusy(true);
    const { convertHeic } = await import('@/lib/heic');
    const opt = { type: format, quality: quality / 100, maxSide: Number(maxSide) };
    for (const it of itemsRef.current) {
      update(it.id, { working: true, error: undefined });
      const t0 = performance.now();
      try {
        const r = await convertHeic(it.file, opt);
        setItems((p) =>
          p.map((x) => {
            if (x.id !== it.id) return x;
            if (x.out) URL.revokeObjectURL(x.out.url);
            return { ...x, working: false, out: { blob: r.blob, url: URL.createObjectURL(r.blob), width: r.width, height: r.height, srcWidth: r.srcWidth, srcHeight: r.srcHeight, ms: performance.now() - t0 } };
          }),
        );
      } catch (e) {
        update(it.id, { working: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    setBusy(false);
  };

  const outName = (it: Item) => `${stripExt(it.file.name)}.${EXT[format]}`;
  const converted = items.filter((it) => it.out);
  const downloadAll = async () => {
    if (converted.length === 1) return downloadBlob(converted[0].out!.blob, outName(converted[0]));
    const files = await Promise.all(converted.map(async (it) => ({ name: outName(it), data: new Uint8Array(await it.out!.blob.arrayBuffer()) })));
    downloadBlob(zipFiles(files), 'heic-converted.zip');
  };
  const before = converted.reduce((s, it) => s + it.file.size, 0);
  const after = converted.reduce((s, it) => s + it.out!.blob.size, 0);
  const done = items.filter((it) => it.out || it.error).length;

  return (
    <div className="stack">
      <Dropzone accept={HEIC_ACCEPT} multiple onFiles={add} title="HEIC 사진들을 끌어다 놓거나 클릭해서 선택" hint="아이폰 사진(.heic·.heif) · 여러 장 한꺼번에 · 사진은 업로드되지 않아요" />

      <section className="card stack">
        <div className="row" style={{ gap: 16, alignItems: 'center' }}>
          <Segmented<OutFormat> value={format} onChange={setFormat} options={[{ value: 'image/jpeg', label: 'JPG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WebP' }]} />
          <label className="check" style={{ opacity: format === 'image/png' ? 0.4 : 1 }}>
            화질 {quality}
            <input type="range" min={40} max={100} value={quality} disabled={format === 'image/png'} onChange={(e) => setQuality(Number(e.target.value))} />
          </label>
          <label className="check">
            크기
            <select className="input" style={{ width: 'auto' }} value={maxSide} onChange={(e) => setMaxSide(e.target.value)}>
              {SIZES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
        </div>
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={!items.length || busy} onClick={convertAll}>
            {busy ? `변환 중… (${done}/${items.length})` : `${items.length}장 변환`}
          </button>
          <button type="button" className="btn" disabled={!converted.length || busy} onClick={downloadAll}>
            {converted.length > 1 ? `${converted.length}장 zip으로 저장` : '저장'}
          </button>
          <button type="button" className="btn btn-sm" disabled={!items.length || busy} onClick={clear}>목록 비우기</button>
        </div>
        {converted.length > 0 && (
          <p className="small muted" style={{ margin: 0 }}>
            {formatBytes(before)} → {formatBytes(after)} · 위치(GPS) 같은 촬영 정보는 결과 파일에 남지 않아요
          </p>
        )}
      </section>

      {items.length > 0 && (
        <div className="preview-grid">
          {items.map((it) => (
            <figure key={it.id}>
              {it.out ? (
                <a href={it.out.url} download={outName(it)} title="이 사진만 저장">
                  <img src={it.out.url} alt={it.file.name} />
                </a>
              ) : (
                <div className="heic-placeholder">{it.working ? '변환 중…' : it.error ? '실패' : '대기'}</div>
              )}
              <figcaption className="small">
                <div style={{ wordBreak: 'break-all' }}>{it.file.name}</div>
                <div className="muted">
                  {it.kind && KIND_LABEL[it.kind] && <span className="badge" style={{ marginRight: 4 }}>{KIND_LABEL[it.kind]}</span>}
                  {it.out ? `${it.out.width}×${it.out.height} · ${formatBytes(it.out.blob.size)} · ${(it.out.ms / 1000).toFixed(1)}초` : formatBytes(it.file.size)}
                </div>
                {it.error && <div style={{ color: 'var(--danger)' }}>{it.error}</div>}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
