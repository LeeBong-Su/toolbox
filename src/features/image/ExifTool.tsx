// 사진 정보(EXIF) 보기·지우기: 위치·기기·촬영 시각 확인 후 화질 손실 없이 제거
import { useState } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import { withBase } from '@/lib/base';
import { downloadBlob, formatBytes, readAsBytes, zipFiles } from '@/lib/download';
import { ORIENTATION_LABEL, inspectMeta, stripMeta, type MetaReport } from '@/lib/imageMeta';

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
type Tags = Record<string, unknown>;

interface Item {
  id: number;
  file: File;
  bytes: Uint8Array;
  url: string;
  report?: MetaReport;
  tags?: Tags | null;
  error?: string;
  result?: { size: number; removed: string[]; remaining: string };
}

const pad = (n: number) => String(n).padStart(2, '0');
/** EXIF 시각에는 시간대가 없어서 exifr이 브라우저 시간대로 만든 Date를 그대로 벽시계 값으로 읽는다 */
const wall = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

function show(v: unknown): string {
  if (v instanceof Date) return wall(v);
  if (v instanceof Uint8Array) return `(${v.length}바이트)`;
  const l = asList(v);
  if (l) return l.length > 8 ? `[${l.slice(0, 8).join(', ')}, …]` : `[${l.join(', ')}]`;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(6)));
  return String(v);
}

/** 유리수가 [분자, 분모] 배열로 저장된 파일도 있다 */
// exifr은 이런 값을 Uint16Array·Uint32Array 같은 typed array로 줄 때가 있다
const asList = (v: unknown): number[] | null => (Array.isArray(v) ? v : ArrayBuffer.isView(v) && !(v instanceof DataView) ? Array.from(v as unknown as ArrayLike<number>) : null);
const num = (v: unknown): number | undefined => {
  if (typeof v === 'number') return v;
  const l = asList(v);
  return l && l.length === 2 && l[1] ? l[0] / l[1] : undefined;
};

/** 사람이 볼 만한 항목만 골라 한국어로 */
function keyFacts(t: Tags, r: MetaReport): [string, string, boolean?][] {
  const s = (k: string) => (t[k] === undefined || t[k] === '' ? undefined : show(t[k]));
  const rows: [string, string | undefined, boolean?][] = [];
  if (typeof t.latitude === 'number' && typeof t.longitude === 'number') rows.push(['촬영 위치', `${t.latitude.toFixed(6)}, ${t.longitude.toFixed(6)}${typeof t.GPSAltitude === 'number' ? ` · 고도 ${t.GPSAltitude.toFixed(0)}m` : ''}`, true]);
  const when = s('DateTimeOriginal') ?? s('CreateDate') ?? s('ModifyDate');
  rows.push(['촬영 시각', when && `${when}${t.OffsetTimeOriginal ? ` (UTC${t.OffsetTimeOriginal})` : ''}`]);
  rows.push(['기기', [s('Make'), s('Model')].filter(Boolean).join(' ') || undefined]);
  rows.push(['렌즈', s('LensModel')]);
  rows.push(['일련번호', [s('BodySerialNumber') ?? s('SerialNumber'), s('LensSerialNumber') && `렌즈 ${s('LensSerialNumber')}`].filter(Boolean).join(' · ') || undefined, true]);
  rows.push(['기기 이름', s('HostComputer'), true]);
  rows.push(['작성자', [s('Artist'), s('Copyright')].filter(Boolean).join(' · ') || undefined, true]);
  rows.push(['설명', s('ImageDescription') ?? s('UserComment')]);
  rows.push(['프로그램', s('Software')]);
  const et = num(t.ExposureTime);
  const fn = num(t.FNumber);
  const fl = num(t.FocalLength);
  const exp = et ? (et >= 1 ? `${Number(et.toFixed(1))}초` : `1/${Math.round(1 / et)}초`) : undefined;
  const settings = [exp, fn && `f/${Number(fn.toFixed(1))}`, t.ISO && `ISO ${t.ISO}`, fl && `${Number(fl.toFixed(1))}mm`].filter(Boolean).join(' · ');
  rows.push(['촬영 설정', settings || undefined]);
  if (r.orientation !== 1) rows.push(['방향', `${ORIENTATION_LABEL[r.orientation]} (${r.orientation})`]);
  return rows.filter((x): x is [string, string, boolean?] => !!x[1]);
}

export default function ExifTool() {
  const [items, setItems] = useState<Item[]>([]);
  const [keepOrientation, setKeepOrientation] = useState(true);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  const add = async (files: File[]) => {
    const next: Item[] = [];
    for (const file of files) {
      const bytes = await readAsBytes(file);
      const it: Item = { id: Math.random(), file, bytes, url: URL.createObjectURL(file) };
      try {
        it.report = inspectMeta(bytes);
        if (it.report.exif) {
          const exifr = (await import('exifr')).default;
          it.tags = (await exifr.parse(it.report.exif, { tiff: true, exif: true, gps: true, interop: false, ifd1: false, translateValues: false, reviveValues: true })) ?? null;
        }
      } catch (e) {
        it.error = (e as Error).message;
      }
      next.push(it);
    }
    setItems((prev) => [...prev, ...next]);
    if (files.length === 1 && next[0]?.report) setOpen(next[0].id);
  };

  const remove = (id: number) => {
    setItems((prev) => {
      const it = prev.find((x) => x.id === id);
      if (it) URL.revokeObjectURL(it.url);
      return prev.filter((x) => x.id !== id);
    });
  };

  const clean = () => {
    setBusy(true);
    try {
      const outs: { name: string; data: Uint8Array; type: string }[] = [];
      const updated = items.map((it) => {
        if (!it.report) return it;
        const r = stripMeta(it.bytes, { keepOrientation });
        const after = inspectMeta(r.bytes);
        outs.push({ name: it.file.name, data: r.bytes, type: it.file.type });
        return { ...it, result: { size: r.bytes.length, removed: r.removed, remaining: after.exif ? `방향 정보만 (${ORIENTATION_LABEL[after.orientation]})` : '없음' } };
      });
      setItems(updated);
      if (outs.length === 1) downloadBlob(outs[0].data, outs[0].name, outs[0].type);
      else if (outs.length > 1) downloadBlob(zipFiles(outs), '사진-정보-지움.zip', 'application/zip');
    } finally {
      setBusy(false);
    }
  };

  const ready = items.filter((it) => it.report);
  const withGps = ready.filter((it) => it.report!.hasGps).length;
  const nothing = ready.filter((it) => it.report!.found.length === 0).length;

  return (
    <div className="stack">
      <section className="card stack">
        <Dropzone
          accept={ACCEPT}
          multiple
          onFiles={(f) => void add(f)}
          title="사진을 끌어다 놓으세요"
          hint={<>JPG·PNG·WebP, 여러 장 가능 · HEIC는 <a href={withBase('/image/heic/')}>HEIC 변환</a>으로 바꾸면 위치 정보가 같이 빠져요</>}
        />
        {items.length > 0 && (
          <>
            <div className="row" style={{ alignItems: 'center', gap: 8 }}>
              <span className="grow">
                {items.length}장
                {withGps > 0 && <> · <span className="badge warn">위치 정보 있는 사진 {withGps}장</span></>}
                {nothing > 0 && <> · <span className="muted small">지울 정보 없는 사진 {nothing}장</span></>}
              </span>
              <label className="check" title="방향 태그가 없으면 일부 프로그램에서 사진이 옆으로 누워 보여요">
                <input type="checkbox" checked={keepOrientation} onChange={(e) => setKeepOrientation(e.target.checked)} /> 방향 정보는 남기기 (권장)
              </label>
              <button type="button" className="btn btn-primary" disabled={busy || ready.length === 0} onClick={clean}>
                정보 지우고 저장{ready.length > 1 ? ` (${ready.length}장, zip)` : ''}
              </button>
              <button type="button" className="btn" onClick={() => { items.forEach((it) => URL.revokeObjectURL(it.url)); setItems([]); }}>모두 빼기</button>
            </div>
            <ul className="file-list">
              {items.map((it) => {
                const facts = it.report && it.tags ? keyFacts(it.tags, it.report) : [];
                const isOpen = open === it.id;
                return (
                  <li key={it.id} className="file-item exif-item">
                    <img className="thumb" src={it.url} alt="" />
                    <div className="meta">
                      <div className="fname" title={it.file.name}>{it.file.name}</div>
                      <div className="finfo">
                        {formatBytes(it.file.size)}
                        {it.result && <> → <b>{formatBytes(it.result.size)}</b> · 남은 정보: {it.result.remaining}</>}
                      </div>
                      {it.error && <div className="small" style={{ color: 'var(--danger)' }}>{it.error}</div>}
                      {it.report && (
                        <div className="row" style={{ gap: 4, marginTop: 4 }}>
                          {it.report.hasGps && <span className="badge warn">위치</span>}
                          {it.report.found.length === 0 && <span className="badge ok">지울 정보 없음</span>}
                          {it.report.found.map((f) => <span key={f} className="badge">{f}</span>)}
                        </div>
                      )}
                    </div>
                    <div className="actions">
                      {it.report && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(isOpen ? null : it.id)}>{isOpen ? '접기' : '자세히'}</button>}
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => remove(it.id)} aria-label="빼기">✕</button>
                    </div>
                    {isOpen && it.report && (
                      <div className="stack exif-detail" style={{ gap: 8 }}>
                        {facts.length > 0 ? (
                          <dl className="kv kv-2">
                            {facts.map(([k, v, sensitive]) => (
                              <div key={k} style={{ display: 'contents' }}>
                                <dt>{k}{sensitive && <span style={{ color: 'var(--danger)' }}> ●</span>}</dt>
                                <dd>
                                  {v}
                                  {k === '촬영 위치' && typeof it.tags?.latitude === 'number' && (
                                    <> · <a href={`https://www.openstreetmap.org/?mlat=${it.tags.latitude}&mlon=${it.tags.longitude}#map=17/${it.tags.latitude}/${it.tags.longitude}`} target="_blank" rel="noopener noreferrer">지도에서 보기</a></>
                                  )}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          <p className="small muted" style={{ margin: 0 }}>EXIF 촬영 정보는 없어요.</p>
                        )}
                        {it.report.trailing > 0 && <p className="small muted" style={{ margin: 0 }}>사진 뒤에 {formatBytes(it.report.trailing)}가 더 붙어 있어요 (움직이는 사진의 영상, 깊이 지도 같은 부가 이미지일 수 있어요). 지우면 같이 빠져요.</p>}
                        {it.tags && (
                          <details>
                            <summary className="small">모든 EXIF 태그 ({Object.keys(it.tags).length}개)</summary>
                            <dl className="kv kv-2" style={{ marginTop: 8 }}>
                              {Object.entries(it.tags).map(([k, v]) => (
                                <div key={k} style={{ display: 'contents' }}>
                                  <dt>{k}</dt>
                                  <dd>{show(v)}</dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                        )}
                        {it.result && it.result.removed.length > 0 && <p className="small muted" style={{ margin: 0 }}>지운 것: {it.result.removed.join(', ')}</p>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
