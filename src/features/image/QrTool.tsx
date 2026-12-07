// QR코드 만들기(텍스트·URL, Wi-Fi, 연락처, 문자, 이메일)와 읽기(이미지 업로드·붙여넣기)
import { useEffect, useMemo, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Dropzone from '@/components/ui/Dropzone';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob } from '@/lib/download';
import {
  EC_LABEL, contrastRatio, mailPayload, makeQr, parseQrText, qrToRgba, qrToSvg, readQr, smsPayload, vcardPayload, wifiPayload,
  type EcLevel, type ReadResult, type WifiAuth,
} from '@/lib/qr';

type Tab = 'make' | 'read';
type Kind = 'text' | 'wifi' | 'contact' | 'sms' | 'mail';

function MakeQr() {
  const [kind, setKind] = useState<Kind>('text');
  const [text, setText] = useState('https://leebong-su.github.io/toolbox/');
  const [wifi, setWifi] = useState({ ssid: '', password: '', auth: 'WPA' as WifiAuth, hidden: false });
  const [contact, setContact] = useState({ name: '', org: '', title: '', tel: '', email: '', url: '' });
  const [sms, setSms] = useState({ tel: '', body: '' });
  const [mail, setMail] = useState({ to: '', subject: '', body: '' });
  const [ec, setEc] = useState<EcLevel>('M');
  const [scale, setScale] = useState(10);
  const [margin, setMargin] = useState(4);
  const [dark, setDark] = useState('#000000');
  const [light, setLight] = useState('#ffffff');

  const built = useMemo((): { payload: string; error?: undefined } | { error: string; payload?: undefined } => {
    try {
      const payload =
        kind === 'text' ? text
        : kind === 'wifi' ? wifiPayload(wifi)
        : kind === 'contact' ? vcardPayload(contact)
        : kind === 'sms' ? smsPayload(sms.tel, sms.body)
        : mailPayload(mail.to, mail.subject, mail.body);
      return { payload };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [kind, text, wifi, contact, sms, mail]);

  const qr = useMemo((): { m: ReturnType<typeof makeQr>; error?: undefined } | { error: string; m?: undefined } | null => {
    if (built.error !== undefined || !built.payload) return null;
    try {
      return { m: makeQr(built.payload, ec) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [built, ec]);

  const style = { scale, margin, dark, light };
  const svg = qr?.m ? qrToSvg(qr.m, style) : '';
  const contrast = contrastRatio(dark, light);
  const darkIsLighter = contrastRatio(dark, '#000000') > contrastRatio(light, '#000000');
  const px = qr?.m ? (qr.m.size + margin * 2) * scale : 0;

  const pngBlob = async (): Promise<Blob> => {
    const img = qrToRgba(qr!.m!, style);
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.getContext('2d')!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
    return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG 생성 실패'))), 'image/png'));
  };
  const [copied, setCopied] = useState('');
  const copyImage = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob() })]);
      setCopied('이미지를 복사했어요');
    } catch {
      setCopied('이 브라우저는 이미지 복사를 지원하지 않아요. PNG로 저장해 주세요');
    }
    setTimeout(() => setCopied(''), 2500);
  };

  const F = (label: string, value: string, set: (v: string) => void, opt: { placeholder?: string; type?: string } = {}) => (
    <label className="field grow">
      {label}
      <input className="input" type={opt.type ?? 'text'} value={value} placeholder={opt.placeholder} onChange={(e) => set(e.target.value)} />
    </label>
  );

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="card stack">
        <Segmented<Kind> value={kind} onChange={setKind} options={[{ value: 'text', label: 'URL·텍스트' }, { value: 'wifi', label: 'Wi-Fi' }, { value: 'contact', label: '연락처' }, { value: 'sms', label: '문자' }, { value: 'mail', label: '이메일' }]} />
        {kind === 'text' && (
          <label className="field">
            내용
            <textarea className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="https://… 또는 아무 글" />
          </label>
        )}
        {kind === 'wifi' && (
          <>
            <div className="row">{F('Wi-Fi 이름 (SSID)', wifi.ssid, (v) => setWifi({ ...wifi, ssid: v }))}</div>
            <div className="row">
              <label className="field">
                보안
                <select className="input" value={wifi.auth} onChange={(e) => setWifi({ ...wifi, auth: e.target.value as WifiAuth })}>
                  <option value="WPA">WPA/WPA2/WPA3</option>
                  <option value="WEP">WEP</option>
                  <option value="nopass">없음</option>
                </select>
              </label>
              {wifi.auth !== 'nopass' && F('비밀번호', wifi.password, (v) => setWifi({ ...wifi, password: v }))}
            </div>
            <label className="check"><input type="checkbox" checked={wifi.hidden} onChange={(e) => setWifi({ ...wifi, hidden: e.target.checked })} /> 숨긴 네트워크</label>
          </>
        )}
        {kind === 'contact' && (
          <>
            <div className="row">{F('이름', contact.name, (v) => setContact({ ...contact, name: v }))}{F('휴대폰', contact.tel, (v) => setContact({ ...contact, tel: v }), { type: 'tel' })}</div>
            <div className="row">{F('회사', contact.org, (v) => setContact({ ...contact, org: v }))}{F('직함', contact.title, (v) => setContact({ ...contact, title: v }))}</div>
            <div className="row">{F('이메일', contact.email, (v) => setContact({ ...contact, email: v }), { type: 'email' })}{F('웹사이트', contact.url, (v) => setContact({ ...contact, url: v }))}</div>
          </>
        )}
        {kind === 'sms' && (
          <>
            <div className="row">{F('받는 번호', sms.tel, (v) => setSms({ ...sms, tel: v }), { type: 'tel' })}</div>
            <label className="field">
              내용
              <textarea className="input" value={sms.body} onChange={(e) => setSms({ ...sms, body: e.target.value })} />
            </label>
          </>
        )}
        {kind === 'mail' && (
          <>
            <div className="row">{F('받는 사람', mail.to, (v) => setMail({ ...mail, to: v }), { type: 'email' })}{F('제목', mail.subject, (v) => setMail({ ...mail, subject: v }))}</div>
            <label className="field">
              본문
              <textarea className="input" value={mail.body} onChange={(e) => setMail({ ...mail, body: e.target.value })} />
            </label>
          </>
        )}

        <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '4px 0' }} />
        <div className="row">
          <label className="field">
            오류 복원
            <select className="input" value={ec} onChange={(e) => setEc(e.target.value as EcLevel)}>
              {(Object.keys(EC_LABEL) as EcLevel[]).map((k) => <option key={k} value={k}>{EC_LABEL[k]}</option>)}
            </select>
          </label>
          <label className="field">
            칸 크기 {scale}px
            <input type="range" min={2} max={30} value={scale} onChange={(e) => setScale(Number(e.target.value))} />
          </label>
          <label className="field">
            여백 {margin}칸
            <input type="range" min={0} max={10} value={margin} onChange={(e) => setMargin(Number(e.target.value))} />
          </label>
        </div>
        <div className="row">
          <label className="field">전경색<input type="color" value={dark} onChange={(e) => setDark(e.target.value)} /></label>
          <label className="field">배경색<input type="color" value={light} onChange={(e) => setLight(e.target.value)} /></label>
          <button type="button" className="btn btn-sm" onClick={() => { setDark('#000000'); setLight('#ffffff'); }}>기본색</button>
        </div>
        {contrast < 4 && <div className="alert error">전경색과 배경색 대비가 낮아요 ({contrast.toFixed(1)}:1). 휴대폰 카메라가 못 읽을 수 있어요</div>}
        {contrast >= 4 && darkIsLighter && <div className="alert info">전경색이 배경보다 밝아요. 반전된 QR은 일부 앱에서 안 읽혀요</div>}
        {margin < 2 && <div className="alert info">여백이 좁으면 인쇄물에서 잘 안 읽혀요. 4칸을 권장해요</div>}
      </section>

      <section className="card stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        {built.error !== undefined && <div className="alert error">{built.error}</div>}
        {qr?.error !== undefined && <div className="alert error">{qr.error}</div>}
        {qr?.m && (
          <>
            <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt="QR코드 미리보기" style={{ width: '100%', maxWidth: 320, imageRendering: 'pixelated', border: '1px solid var(--border)' }} />
            <p className="small muted" style={{ margin: 0 }}>
              버전 {qr.m.version} · {qr.m.size}×{qr.m.size}칸 · {new TextEncoder().encode(built.payload!).length}바이트 · 저장 크기 {px}×{px}px
            </p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary" onClick={async () => downloadBlob(await pngBlob(), 'qrcode.png')}>PNG 저장</button>
              <button type="button" className="btn" onClick={() => downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), 'qrcode.svg')}>SVG 저장</button>
              <button type="button" className="btn" onClick={copyImage}>이미지 복사</button>
            </div>
            {copied && <p className="small" style={{ margin: 0 }}>{copied}</p>}
            {kind !== 'text' && (
              <details style={{ width: '100%', textAlign: 'left' }}>
                <summary className="small muted">QR에 들어간 원문</summary>
                <pre className="mono small" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{built.payload}</pre>
              </details>
            )}
          </>
        )}
      </section>
    </div>
  );
}

/** 이미지 파일 → RGBA. 큰 사진은 줄여서도 한 번 더 시도 */
async function decodeImage(file: Blob): Promise<{ result: ReadResult | null; url: string }> {
  const bmp = await createImageBitmap(file);
  const tryAt = (maxSide: number) => {
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff'; // 투명 PNG는 흰 바탕으로
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    return readQr(ctx.getImageData(0, 0, w, h).data, w, h);
  };
  const result = tryAt(2000) ?? tryAt(1000) ?? tryAt(600);
  bmp.close();
  return { result, url: URL.createObjectURL(file) };
}

function ReadQr() {
  const [state, setState] = useState<{ url: string; result: ReadResult | null; name: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handle = async (file: Blob, name: string) => {
    setError('');
    setBusy(true);
    try {
      if (state) URL.revokeObjectURL(state.url);
      const r = await decodeImage(file);
      setState({ ...r, name });
    } catch {
      setError('이미지를 열 수 없어요. PNG·JPG·WebP·GIF를 넣어 주세요 (HEIC는 먼저 JPG로 바꿔 주세요)');
    } finally {
      setBusy(false);
    }
  };

  // Ctrl+V로 붙여 넣은 스크린샷
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'));
      const f = item?.getAsFile();
      if (f) {
        e.preventDefault();
        handle(f, '붙여 넣은 이미지');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const parsed = state?.result ? parseQrText(state.result.text) : null;

  return (
    <div className="stack">
      <Dropzone accept="image/*" onFiles={([f]) => handle(f, f.name)} title="QR코드가 있는 이미지를 끌어다 놓거나 클릭해서 선택" hint="스크린샷은 Ctrl+V로 붙여 넣어도 돼요. 이미지는 업로드되지 않아요" />
      {busy && <p className="muted small">읽는 중…</p>}
      {error && <div className="alert error">{error}</div>}
      {state && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <section className="card" style={{ textAlign: 'center' }}>
            <img src={state.url} alt={state.name} style={{ maxWidth: '100%', maxHeight: 320 }} />
            <p className="small muted" style={{ margin: '8px 0 0' }}>{state.name}</p>
          </section>
          <section className="card stack">
            {!state.result && <div className="alert error">QR코드를 찾지 못했어요. QR이 화면에 크게, 반듯하게 나온 이미지로 다시 시도해 주세요</div>}
            {state.result && (
              <>
                <div className="alert ok">QR코드를 읽었어요{state.result.charset === 'euc-kr' ? ' (EUC-KR 한글)' : ''}</div>
                {parsed?.kind === 'url' && (
                  <dl className="kv kv-2">
                    <dt>주소</dt>
                    <dd><b>{parsed.host}</b></dd>
                    <dt>열기</dt>
                    <dd><a href={parsed.url} target="_blank" rel="noopener noreferrer nofollow">{parsed.url}</a></dd>
                  </dl>
                )}
                {parsed?.kind === 'url' && <p className="small muted" style={{ margin: 0 }}>낯선 QR이면 도메인({parsed.host})이 맞는지 먼저 확인하고 여세요.</p>}
                {parsed?.kind === 'wifi' && (
                  <dl className="kv">
                    <dt>Wi-Fi</dt><dd>{parsed.ssid}</dd><CopyButton text={parsed.ssid} />
                    <dt>비밀번호</dt><dd>{parsed.password || '(없음)'}</dd>{parsed.password ? <CopyButton text={parsed.password} /> : <span />}
                    <dt>보안</dt><dd>{parsed.auth}{parsed.hidden ? ' · 숨긴 네트워크' : ''}</dd><span />
                  </dl>
                )}
                {parsed?.kind === 'vcard' && (
                  <dl className="kv kv-2">
                    <dt>이름</dt><dd>{parsed.name}</dd>
                    {parsed.org && (<><dt>회사</dt><dd>{parsed.org}</dd></>)}
                    {parsed.tel && (<><dt>전화</dt><dd>{parsed.tel}</dd></>)}
                    {parsed.email && (<><dt>이메일</dt><dd>{parsed.email}</dd></>)}
                  </dl>
                )}
                {parsed && (parsed.kind === 'tel' || parsed.kind === 'sms' || parsed.kind === 'mail') && (
                  <dl className="kv kv-2"><dt>{{ tel: '전화', sms: '문자', mail: '이메일' }[parsed.kind]}</dt><dd>{parsed.value}</dd></dl>
                )}
                <label className="field">
                  원문
                  <textarea className="input mono" readOnly value={state.result.text} style={{ minHeight: 100 }} />
                </label>
                <div><CopyButton text={state.result.text} label="원문 복사" /></div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default function QrTool() {
  const [tab, setTab] = useState<Tab>('make');
  return (
    <div className="stack">
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'make', label: 'QR코드 만들기' }, { value: 'read', label: 'QR코드 읽기' }]} />
      {tab === 'make' ? <MakeQr /> : <ReadQr />}
    </div>
  );
}
