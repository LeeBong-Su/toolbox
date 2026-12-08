// 이미지 자르기·회전: 비율 프리셋(증명사진 포함), 회전·뒤집기, 형식·화질·출력 크기
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import Segmented from '@/components/ui/Segmented';
import { withBase } from '@/lib/base';
import { ASPECTS, IDENTITY, applyAspect, applyOp, compose, dragRect, exportMatrix, fitAspect, normalizeRect, transformRect, type Handle, type Op, type Rect, type View } from '@/lib/crop';
import { downloadBlob, formatBytes, stripExt } from '@/lib/download';
import { EXT, canvasToBlob, type OutFormat } from '@/lib/image';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif';
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const PREVIEW_MAX = 1600;

interface Source {
  bmp: ImageBitmap;
  name: string;
  type: string;
  size: number;
}

export default function ImageCrop() {
  const [src, setSrc] = useState<Source | null>(null);
  const [view, setView] = useState<View>({ m: IDENTITY, W: 1, H: 1 });
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const [aspectId, setAspectId] = useState('free');
  const [ratio, setRatio] = useState<number | undefined>(undefined);
  const [format, setFormat] = useState<OutFormat>('image/jpeg');
  const [quality, setQuality] = useState(92);
  const [outW, setOutW] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ handle: Handle; start: Rect; px: number; py: number; scale: number } | null>(null);

  const load = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError('');
    setSaved('');
    try {
      // createImageBitmap은 EXIF 방향을 적용해서 연다 (사진이 바로 선 상태)
      const bmp = await createImageBitmap(file);
      src?.bmp.close();
      setSrc({ bmp, name: file.name, type: file.type, size: file.size });
      const v = { m: IDENTITY, W: bmp.width, H: bmp.height };
      setView(v);
      const preset = ASPECTS.find((a) => a.id === aspectId);
      const r = preset?.ratio === 0 ? bmp.width / bmp.height : preset?.ratio;
      setRatio(r);
      setRect(fitAspect(v.W, v.H, r));
      setFormat(file.type === 'image/png' || file.type === 'image/webp' ? file.type : file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
    } catch {
      setError(`${file.name}: 이미지를 열 수 없어요${/\.hei[cf]$/i.test(file.name) ? ' (HEIC는 HEIC 변환으로 먼저 바꿔 주세요)' : ''}`);
    }
  };

  // 미리보기: 원본 비트맵을 지금 변환(회전·뒤집기)으로 작게 그린다
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !src) return;
    const s = Math.min(1, PREVIEW_MAX / Math.max(view.W, view.H));
    c.width = Math.round(view.W * s);
    c.height = Math.round(view.H * s);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(...compose([s, 0, 0, s, 0, 0], view.m));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src.bmp, 0, 0);
  }, [src, view]);

  useEffect(() => () => src?.bmp.close(), [src]);

  const chooseAspect = (id: string) => {
    setAspectId(id);
    const p = ASPECTS.find((a) => a.id === id)!;
    const r = p.ratio === 0 ? view.W / view.H : p.ratio;
    setRatio(r);
    setRect((cur) => (r ? applyAspect(cur, r, view.W, view.H) : cur));
    setOutW(p.out ? String(p.out.w) : '');
  };

  const transform = (op: Op) => {
    const nextRect = transformRect(rect, view, op);
    const next = applyOp(view, op);
    setView(next);
    setRect(ratio ? applyAspect(nextRect, ratio, next.W, next.H) : nextRect);
    setSaved('');
  };

  const reset = () => {
    if (!src) return;
    const v = { m: IDENTITY, W: src.bmp.width, H: src.bmp.height };
    setView(v);
    setRect(fitAspect(v.W, v.H, ratio));
  };

  // ── 끌기 ──
  const onDown = (handle: Handle) => (e: RPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const stage = stageRef.current!.getBoundingClientRect();
    try {
      // 상자 밖으로 끌어도 이벤트를 계속 받게 (일부 환경에서는 실패할 수 있어 무시)
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* 캡처 없이도 stage의 pointermove로 동작 */
    }
    dragRef.current = { handle, start: rect, px: e.clientX, py: e.clientY, scale: view.W / stage.width };
  };
  const onMove = (e: RPointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setRect(dragRect(d.start, d.handle, (e.clientX - d.px) * d.scale, (e.clientY - d.py) * d.scale, view.W, view.H, ratio));
  };
  const onUp = () => {
    dragRef.current = null;
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const dd = delta[e.key];
    if (!dd) return;
    e.preventDefault();
    setRect(dragRect(rect, 'move', dd[0], dd[1], view.W, view.H));
  };

  /** 숫자 칸으로 상자 고치기 (비율이 있으면 너비·높이를 서로 맞춘다) */
  const setField = (k: keyof Rect, v: number) => {
    if (!Number.isFinite(v)) return;
    let r = { ...rect, [k]: v };
    if (ratio && k === 'w') r.h = v / ratio;
    if (ratio && k === 'h') r.w = v * ratio;
    if (ratio && (k === 'w' || k === 'h')) {
      const s = Math.min(1, view.W / r.w, view.H / r.h);
      r = { ...r, w: r.w * s, h: r.h * s };
    }
    setRect(normalizeRect(r, view.W, view.H));
  };

  const ow = Math.max(1, Math.round(Number(outW) || rect.w));
  const oh = Math.max(1, Math.round(outW ? (ow * rect.h) / rect.w : rect.h));

  const save = async () => {
    if (!src) return;
    setError('');
    try {
      const c = document.createElement('canvas');
      c.width = ow;
      c.height = oh;
      const ctx = c.getContext('2d')!;
      if (format === 'image/jpeg') {
        ctx.fillStyle = '#fff'; // 투명 부분이 검게 저장되지 않게
        ctx.fillRect(0, 0, ow, oh);
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.setTransform(...exportMatrix(view, rect, ow, oh));
      ctx.drawImage(src.bmp, 0, 0);
      const blob = await canvasToBlob(c, format, format === 'image/png' ? undefined : quality / 100);
      c.width = c.height = 0;
      downloadBlob(blob, `${stripExt(src.name)}-crop.${EXT[format]}`, format);
      setSaved(`${ow.toLocaleString()} × ${oh.toLocaleString()}px · ${formatBytes(blob.size)}로 저장했어요`);
    } catch (e) {
      setError(`저장하지 못했어요: ${(e as Error).message}. 출력 크기를 줄여 보세요`);
    }
  };

  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const preset = ASPECTS.find((a) => a.id === aspectId)!;

  return (
    <div className="stack">
      <section className="card stack">
        <Dropzone accept={ACCEPT} onFiles={(f) => void load(f)} title={src ? '다른 이미지로 바꾸기' : '자를 이미지를 끌어다 놓으세요'} hint={<>JPG·PNG·WebP·GIF·BMP · HEIC는 <a href={withBase('/image/heic/')}>HEIC 변환</a> 먼저</>} />
        {error && <div className="alert error">{error}</div>}
        {src && (
          <>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }} role="radiogroup" aria-label="비율">
              {ASPECTS.map((a) => (
                <button key={a.id} type="button" role="radio" aria-checked={aspectId === a.id} className={`btn btn-sm${aspectId === a.id ? ' btn-primary' : ''}`} onClick={() => chooseAspect(a.id)}>{a.label}</button>
              ))}
            </div>
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <button type="button" className="btn btn-sm" onClick={() => transform('ccw')} title="반시계 방향 90도">⟲ 왼쪽으로</button>
              <button type="button" className="btn btn-sm" onClick={() => transform('cw')} title="시계 방향 90도">⟳ 오른쪽으로</button>
              <button type="button" className="btn btn-sm" onClick={() => transform('flipH')}>↔ 좌우 뒤집기</button>
              <button type="button" className="btn btn-sm" onClick={() => transform('flipV')}>↕ 상하 뒤집기</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={reset}>처음으로</button>
              <span className="grow" />
              <span className="small muted">원본 {src.bmp.width.toLocaleString()} × {src.bmp.height.toLocaleString()}px · {formatBytes(src.size)}</span>
            </div>

            <div className="crop-wrap">
              <div className="crop-stage" ref={stageRef} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
                <canvas ref={canvasRef} />
                <div
                  className="crop-box"
                  role="slider"
                  aria-label="자를 영역 (방향키로 이동, Shift는 10px씩)"
                  aria-valuetext={`${rect.x}, ${rect.y}, ${rect.w}×${rect.h}`}
                  tabIndex={0}
                  onKeyDown={onKey}
                  onPointerDown={onDown('move')}
                  style={{ left: pct(rect.x, view.W), top: pct(rect.y, view.H), width: pct(rect.w, view.W), height: pct(rect.h, view.H) }}
                >
                  <span className="crop-size">{rect.w} × {rect.h}</span>
                  {HANDLES.map((h) => <span key={h} className={`crop-h crop-h-${h}`} onPointerDown={onDown(h)} />)}
                </div>
              </div>
            </div>

            <div className="row" style={{ alignItems: 'flex-end' }}>
              {(['x', 'y', 'w', 'h'] as const).map((k) => (
                <label key={k} className="field">
                  {{ x: '왼쪽 X', y: '위쪽 Y', w: '너비', h: '높이' }[k]} (px)
                  <input className="input" type="number" min={0} value={rect[k]} onChange={(e) => setField(k, Number(e.target.value))} style={{ width: 110 }} />
                </label>
              ))}
            </div>
          </>
        )}
      </section>

      {src && (
        <section className="card stack">
          <div className="row" style={{ alignItems: 'flex-end', gap: 16 }}>
            <div className="field">
              형식
              <Segmented<OutFormat> value={format} onChange={setFormat} options={[{ value: 'image/jpeg', label: 'JPG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WebP' }]} />
            </div>
            <label className="check" style={{ opacity: format === 'image/png' ? 0.4 : 1, paddingBottom: 10 }}>
              화질 {quality}
              <input type="range" min={40} max={100} value={quality} disabled={format === 'image/png'} onChange={(e) => setQuality(Number(e.target.value))} />
            </label>
            <label className="field">
              출력 가로 (px, 비우면 자른 크기)
              <input className="input" type="number" min={1} value={outW} placeholder={String(rect.w)} onChange={(e) => setOutW(e.target.value)} style={{ width: 150 }} />
            </label>
            <span className="small muted" style={{ paddingBottom: 10 }}>→ {ow.toLocaleString()} × {oh.toLocaleString()}px{preset.out && outW === String(preset.out.w) ? ' (300dpi 기준 추천 크기)' : ''}</span>
            <span className="grow" />
            <button type="button" className="btn btn-primary" onClick={() => void save()}>잘라서 저장</button>
          </div>
          {saved && <div className="alert ok">{saved}</div>}
          <p className="small muted" style={{ margin: 0 }}>새로 그려서 저장하기 때문에 촬영 위치 같은 사진 정보(EXIF)는 빠져요. GIF는 첫 장면만 저장돼요.</p>
        </section>
      )}
    </div>
  );
}
