// PDF 비밀번호 걸기·풀기 (qpdf wasm, 브라우저 안에서 처리)
import { useEffect, useState } from 'react';
import Dropzone from '@/components/ui/Dropzone';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob, formatBytes, readAsBytes, stripExt } from '@/lib/download';
import { ALL_ALLOWED, PERM_LABEL, PRINT_LABEL, PdfCryptError, decryptPdf, encryptPdf, inspectEncryption, type EncryptionInfo, type Permissions, type PrintPerm } from '@/lib/pdfCrypt';
import { disposeQpdf, qpdfRun } from '@/lib/qpdfClient';

type Mode = 'lock' | 'unlock';
/** 파일 상태: 보통 PDF / 열기 비밀번호 있음 / 권한만 걸림 */
type State = { kind: 'plain' } | { kind: 'needsPassword' } | { kind: 'restricted'; info: EncryptionInfo };

function PermSummary({ p }: { p: Permissions }) {
  const denied = [p.print !== 'full' && PRINT_LABEL[p.print], ...(Object.keys(PERM_LABEL) as (keyof typeof PERM_LABEL)[]).filter((k) => !p[k]).map((k) => `${PERM_LABEL[k]} 금지`)].filter(Boolean);
  return <>{denied.length ? denied.join(' · ') : '제한 없음'}</>;
}

export default function PdfPassword() {
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [mode, setMode] = useState<Mode>('lock');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [restrict, setRestrict] = useState(false);
  const [perms, setPerms] = useState<Permissions>({ ...ALL_ALLOWED, copy: false, modify: false });
  const [ownerPw, setOwnerPw] = useState('');
  const [bits, setBits] = useState<'256' | '128'>('256');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => () => disposeQpdf(), []);

  const load = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError('');
    setDone('');
    setPw('');
    setPw2('');
    setBusy(true);
    try {
      const bytes = await readAsBytes(f);
      setFile({ name: f.name, bytes });
      try {
        const info = await inspectEncryption(qpdfRun, bytes);
        if (info.encrypted) {
          setState({ kind: 'restricted', info });
          setMode('unlock');
        } else {
          setState({ kind: 'plain' });
          setMode('lock');
        }
      } catch (e) {
        if (e instanceof PdfCryptError && e.kind === 'password') {
          setState({ kind: 'needsPassword' });
          setMode('unlock');
        } else throw e;
      }
    } catch (e) {
      setFile(null);
      setState(null);
      setError(`${f.name}: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const lock = async () => {
    if (!file) return;
    setError('');
    setDone('');
    if (pw !== pw2) return setError('비밀번호 확인이 달라요');
    setBusy(true);
    try {
      const r = await encryptPdf(qpdfRun, file.bytes, { userPassword: pw, ownerPassword: restrict ? ownerPw : undefined, bits: Number(bits) as 256 | 128, permissions: restrict ? perms : ALL_ALLOWED });
      // 결과 확인: 비밀번호 없이 열리지 않는지(열기 비밀번호를 건 경우), 암호화 방식
      const check = await inspectEncryption(qpdfRun, r.bytes, pw || undefined);
      downloadBlob(r.bytes, `${stripExt(file.name)}-protected.pdf`, 'application/pdf');
      setDone(`${check.method}으로 암호화해서 저장했어요 (${formatBytes(r.bytes.length)}). ${pw ? '열 때 비밀번호를 물어요.' : '열 때 비밀번호는 묻지 않고 권한만 제한돼요.'}${r.warnings ? ` 참고: ${r.warnings}` : ''}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const unlock = async () => {
    if (!file) return;
    setError('');
    setDone('');
    setBusy(true);
    try {
      const r = await decryptPdf(qpdfRun, file.bytes, pw);
      downloadBlob(r.bytes, `${stripExt(file.name)}-unlocked.pdf`, 'application/pdf');
      setDone(`비밀번호와 제한을 없애고 저장했어요 (${formatBytes(r.bytes.length)}). 이제 비밀번호 없이 열려요.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const pwType = show ? 'text' : 'password';
  const short = pw.length > 0 && pw.length < 6;

  return (
    <div className="stack">
      <section className="card stack">
        <Dropzone accept="application/pdf,.pdf" onFiles={(f) => void load(f)} title={file ? '다른 PDF로 바꾸기' : 'PDF를 끌어다 놓으세요'} hint="파일은 서버로 보내지 않고 브라우저 안에서 처리해요" />
        {error && <div className="alert error">{error}</div>}
        {file && state && (
          <>
            <div className="row" style={{ alignItems: 'center' }}>
              <span className="grow">
                <b>{file.name}</b> <span className="muted small">{formatBytes(file.bytes.length)}</span>{' '}
                {state.kind === 'plain' && <span className="badge">비밀번호 없음</span>}
                {state.kind === 'needsPassword' && <span className="badge warn">열기 비밀번호 있음</span>}
                {state.kind === 'restricted' && <span className="badge warn">권한 제한 ({state.info.method})</span>}
              </span>
              <Segmented<Mode> value={mode} onChange={(m) => { setMode(m); setDone(''); setError(''); }} options={[{ value: 'lock', label: '비밀번호 걸기' }, { value: 'unlock', label: '비밀번호 풀기' }]} />
            </div>
            {state.kind === 'restricted' && state.info.permissions && (
              <p className="small muted" style={{ margin: 0 }}>열 때 비밀번호는 없고, 다음이 제한돼 있어요: <PermSummary p={state.info.permissions} /></p>
            )}
          </>
        )}
      </section>

      {file && state && mode === 'lock' && (
        <section className="card stack">
          {state.kind !== 'plain' ? (
            <div className="alert info">이미 암호화된 PDF예요. '비밀번호 풀기'로 먼저 푼 다음, 그 파일에 새 비밀번호를 걸어 주세요.</div>
          ) : (
            <>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <label className="field grow">
                  열기 비밀번호
                  <input className="input" type={pwType} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={restrict ? '비우면 권한만 제한' : ''} />
                  <span className="small" style={{ fontWeight: 400, color: short ? 'var(--danger)' : 'var(--text-muted)' }}>{short ? '6자 이상을 권해요' : '한글·특수문자도 돼요'}</span>
                </label>
                <label className="field grow">
                  비밀번호 확인
                  <input className="input" type={pwType} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
                  <span className="small" style={{ fontWeight: 400, color: pw2 && pw !== pw2 ? 'var(--danger)' : 'var(--text-muted)' }}>{pw2 && pw !== pw2 ? '위와 달라요' : ' '}</span>
                </label>
              </div>
              <div className="row" style={{ alignItems: 'center', gap: 16 }}>
                <label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> 비밀번호 보이기</label>
                <label className="check"><input type="checkbox" checked={restrict} onChange={(e) => setRestrict(e.target.checked)} /> 인쇄·복사 등 권한도 제한하기</label>
                <span className="grow" />
                <div className="field">
                  암호화
                  <Segmented<'256' | '128'> value={bits} onChange={setBits} options={[{ value: '256', label: 'AES-256 (권장)' }, { value: '128', label: 'AES-128' }]} />
                </div>
              </div>
              {restrict && (
                <div className="stack perm-box">
                  <div className="row" style={{ gap: 6 }}>
                    {(['full', 'low', 'none'] as PrintPerm[]).map((v) => (
                      <label key={v} className="check"><input type="radio" name="print" checked={perms.print === v} onChange={() => setPerms({ ...perms, print: v })} /> {PRINT_LABEL[v]}</label>
                    ))}
                  </div>
                  <div className="row" style={{ gap: 14 }}>
                    {(Object.keys(PERM_LABEL) as (keyof typeof PERM_LABEL)[]).map((k) => (
                      <label key={k} className="check"><input type="checkbox" checked={perms[k]} onChange={(e) => setPerms({ ...perms, [k]: e.target.checked })} /> {PERM_LABEL[k]} 허용</label>
                    ))}
                  </div>
                  <label className="field" style={{ maxWidth: 360 }}>
                    권한 비밀번호 (제한을 풀 때 쓰는 것, 비우면 무작위)
                    <input className="input" type={pwType} autoComplete="new-password" value={ownerPw} onChange={(e) => setOwnerPw(e.target.value)} />
                  </label>
                  <p className="small muted" style={{ margin: 0 }}>권한 제한은 Acrobat·브라우저 같은 대부분의 프로그램이 지키지만, 지키지 않는 프로그램도 있어서 강제력은 약해요. 내용을 지키려면 열기 비밀번호를 거세요.</p>
                </div>
              )}
              <div className="row">
                <button type="button" className="btn btn-primary" disabled={busy || (!pw && !restrict) || pw !== pw2} onClick={() => void lock()}>{busy ? '처리 중…' : '비밀번호 걸고 저장'}</button>
              </div>
            </>
          )}
          {done && <div className="alert ok">{done}</div>}
        </section>
      )}

      {file && state && mode === 'unlock' && (
        <section className="card stack">
          {state.kind === 'plain' ? (
            <div className="alert info">이 PDF에는 비밀번호나 제한이 없어요.</div>
          ) : (
            <>
              {state.kind === 'needsPassword' ? (
                <div className="row" style={{ alignItems: 'flex-end' }}>
                  <label className="field grow">
                    비밀번호 (열기 또는 권한 비밀번호)
                    <input className="input" type={pwType} autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && pw && void unlock()} />
                  </label>
                  <label className="check" style={{ paddingBottom: 10 }}><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> 보이기</label>
                </div>
              ) : (
                <p className="small muted" style={{ margin: 0 }}>열기 비밀번호가 없는 파일이라 비밀번호 없이 제한을 풀 수 있어요.</p>
              )}
              <div className="row">
                <button type="button" className="btn btn-primary" disabled={busy || (state.kind === 'needsPassword' && !pw)} onClick={() => void unlock()}>{busy ? '처리 중…' : state.kind === 'needsPassword' ? '비밀번호 풀고 저장' : '제한 풀고 저장'}</button>
              </div>
              <p className="small muted" style={{ margin: 0 }}>본인 문서이거나 풀 권한이 있는 문서에만 쓰세요. 비밀번호를 모르는 파일을 여는 기능(추측·대입)은 없어요.</p>
            </>
          )}
          {done && <div className="alert ok">{done}</div>}
        </section>
      )}
    </div>
  );
}
