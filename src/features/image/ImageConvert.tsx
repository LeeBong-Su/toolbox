// 이미지 변환·압축: 크기 조절, 화질, 포맷 변환
import { useEffect, useRef, useState } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob, formatBytes, stripExt, zipFiles } from '@/lib/download';
import { HEIC_ACCEPT, TIFF_ACCEPT, isHeicFile, isTiffFile } from '@/lib/fileTypes';
import { EXT, type OutFormat } from '@/lib/image';
import { withBase } from '@/lib/base';

interface Item {
  id: string;
  file: File;
  url: string;
  out?: { blob: Blob; url: string; width: number; height: number; srcWidth: number; srcHeight: number };
  error?: string;
}

export default function ImageConvert() {
  const [items, setItems] = useState<Item[]>([]);
  const [format, setFormat] = useState<OutFormat>('image/webp');
  const [quality, setQuality] = useState(80);
  const [maxW, setMaxW] = useState('1920');
  const [maxH, setMaxH] = useState('');
  const [busy, setBusy] = useState(false);
  const [tiffSkipped, setTiffSkipped] = useState(0);
  const [heicSkipped, setHeicSkipped] = useState(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(
    () => () =>
      itemsRef.current.forEach((it) => {
        URL.revokeObjectURL(it.url);
        if (it.out) URL.revokeObjectURL(it.out.url);
      }),
    [],
  );

  const add = (files: File[]) => {
    // TIFF는 브라우저가 직접 못 그려서 전용 도구(여러 쪽·팩스 지원)로 안내한다
    // HEIC는 크롬·엣지가 못 열어서 전용 도구(libheif)로 안내한다
    setTiffSkipped(files.filter(isTiffFile).length);
    setHeicSkipped(files.filter(isHeicFile).length);
    const rest = files.filter((f) => !isTiffFile(f) && !isHeicFile(f));
    setItems((p) => [...p, ...rest.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }))]);
  };

  const clear = () => {
    items.forEach((it) => {
      URL.revokeObjectURL(it.url);
      if (it.out) URL.revokeObjectURL(it.out.url);
    });
    setItems([]);
  };

  const convertAll = async () => {
    setBusy(true);
    const { convertImage } = await import('@/lib/image');
    const opt = { format, quality: quality / 100, maxWidth: Number(maxW) || undefined, maxHeight: Number(maxH) || undefined };
    for (const it of itemsRef.current) {
      try {
        const r = await convertImage(it.file, opt);
        setItems((p) =>
          p.map((x) => {
            if (x.id !== it.id) return x;
            if (x.out) URL.revokeObjectURL(x.out.url);
            return { ...x, error: undefined, out: { ...r, url: URL.createObjectURL(r.blob) } };
          }),
        );
      } catch (e) {
        setItems((p) => p.map((x) => (x.id === it.id ? { ...x, error: e instanceof Error ? e.message : String(e) } : x)));
      }
    }
    setBusy(false);
  };

  const outName = (it: Item) => `${stripExt(it.file.name)}.${EXT[format]}`;
  const converted = items.filter((it) => it.out);
  const downloadAll = async () => {
    const files = await Promise.all(converted.map(async (it) => ({ name: outName(it), data: new Uint8Array(await it.out!.blob.arrayBuffer()) })));
    downloadBlob(zipFiles(files), 'images.zip');
  };
  const before = converted.reduce((s, it) => s + it.file.size, 0);
  const after = converted.reduce((s, it) => s + it.out!.blob.size, 0);

  return (
    <div className="stack">
      <Dropzone accept={`image/*,${HEIC_ACCEPT},${TIFF_ACCEPT}`} multiple onFiles={add} title="이미지들을 끌어다 놓거나 클릭해서 선택" hint="JPG, PNG, WebP, GIF, BMP, AVIF" />
      {heicSkipped > 0 && (
        <div className="alert info">
          HEIC {heicSkipped}개는 빼 뒀어요. 아이폰 사진은 <a href={withBase('/image/heic/')}>HEIC → JPG</a> 도구에서 변환할 수 있어요.
        </div>
      )}
      {tiffSkipped > 0 && (
        <div className="alert info">
          TIFF {tiffSkipped}개는 빼 뒀어요. TIFF는 <a href={withBase('/image/tiff-to-image/')}>TIFF → PNG·JPG</a> 도구에서 여러 쪽까지 변환할 수 있어요.
        </div>
      )}

      <section className="card stack">
        <div className="row" style={{ gap: 16, alignItems: 'center' }}>
          <Segmented<OutFormat> value={format} onChange={setFormat} options={[{ value: 'image/webp', label: 'WebP' }, { value: 'image/jpeg', label: 'JPG' }, { value: 'image/png', label: 'PNG' }]} />
          <label className="check" style={{ opacity: format === 'image/png' ? 0.4 : 1 }}>
            화질 {quality}
            <input type="range" min={10} max={100} value={quality} disabled={format === 'image/png'} onChange={(e) => setQuality(Number(e.target.value))} />
          </label>
        </div>
        <div className="row">
          <label className="field" style={{ width: 160 }}>최대 너비(px)<input className="input" type="number" min={1} value={maxW} onChange={(e) => setMaxW(e.target.value)} placeholder="제한 없음" /></label>
          <label className="field" style={{ width: 160 }}>최대 높이(px)<input className="input" type="number" min={1} value={maxH} onChange={(e) => setMaxH(e.target.value)} placeholder="제한 없음" /></label>
          <span className="muted small" style={{ paddingBottom: 10 }}>비율은 유지되고, 원본보다 크게 늘리지는 않아요. PNG는 무손실이라 화질 설정이 없어요.</span>
        </div>
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={busy || items.length === 0} onClick={convertAll}>{busy ? '변환 중…' : `변환하기 (${items.length}개)`}</button>
          {converted.length > 1 && !busy && <button type="button" className="btn" onClick={downloadAll}>전체 zip으로 받기</button>}
          {items.length > 0 && <button type="button" className="btn btn-ghost" onClick={clear}>모두 지우기</button>}
        </div>
        {converted.length > 0 && (
          <div className="alert info">
            {formatBytes(before)} → {formatBytes(after)} ({before ? Math.round(((after - before) / before) * 100) : 0}%)
          </div>
        )}
      </section>

      {items.length > 0 && (
        <ul className="file-list">
          {items.map((it) => (
            <li key={it.id} className="file-item">
              <img className="thumb" src={it.out?.url ?? it.url} alt="" />
              <div className="meta">
                <div className="fname">{it.file.name}</div>
                <div className="finfo">
                  {it.error ? (
                    <span style={{ color: 'var(--danger)' }}>{it.error}</span>
                  ) : it.out ? (
                    <>
                      {it.out.srcWidth}×{it.out.srcHeight} → {it.out.width}×{it.out.height} · {formatBytes(it.file.size)} → <strong>{formatBytes(it.out.blob.size)}</strong>
                    </>
                  ) : (
                    formatBytes(it.file.size)
                  )}
                </div>
              </div>
              {it.out && <button type="button" className="btn btn-sm" onClick={() => downloadBlob(it.out!.blob, outName(it))}>저장</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
