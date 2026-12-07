// 해시 생성: 텍스트·파일, MD5·SHA 계열 한 번에, HMAC, 기대값 비교
import { useEffect, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Dropzone from '@/components/ui/Dropzone';
import Segmented from '@/components/ui/Segmented';
import { formatBytes, readAsBytes } from '@/lib/download';
import { HASH_ALGS, HMAC_ALGS, digest, hmac, matchesHash, toBase64, toHex, type HashAlg } from '@/lib/hash';

type Source = 'text' | 'file';
type Format = 'hex' | 'HEX' | 'base64';

export default function HashTool() {
  const [source, setSource] = useState<Source>('text');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [useHmac, setUseHmac] = useState(false);
  const [key, setKey] = useState('');
  const [format, setFormat] = useState<Format>('hex');
  const [expected, setExpected] = useState('');
  const [results, setResults] = useState<{ alg: HashAlg; bytes: Uint8Array }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // 입력이 바뀌면 다시 계산 (늦게 끝난 이전 계산 결과는 버린다)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setError('');
      if (source === 'text' ? text === '' : !file) return setResults([]);
      setBusy(true);
      try {
        const data = source === 'text' ? new TextEncoder().encode(text) : await readAsBytes(file!);
        const k = new TextEncoder().encode(key);
        const algs = useHmac ? HMAC_ALGS : HASH_ALGS;
        const out = [];
        for (const alg of algs) out.push({ alg, bytes: useHmac ? await hmac(alg as (typeof HMAC_ALGS)[number], k, data) : await digest(alg, data) });
        if (!cancelled) setResults(out);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source, text, file, useHmac, key]);

  const show = (b: Uint8Array) => (format === 'base64' ? toBase64(b) : toHex(b, format === 'HEX'));
  const matched = expected.trim() ? results.find((r) => matchesHash(expected, r.bytes)) : undefined;

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'center', gap: 16 }}>
        <Segmented<Source> value={source} onChange={setSource} options={[{ value: 'text', label: '텍스트' }, { value: 'file', label: '파일' }]} />
        <label className="check"><input type="checkbox" checked={useHmac} onChange={(e) => setUseHmac(e.target.checked)} /> HMAC (키 사용)</label>
        <Segmented<Format> value={format} onChange={setFormat} options={[{ value: 'hex', label: 'hex' }, { value: 'HEX', label: 'HEX' }, { value: 'base64', label: 'base64' }]} />
      </div>

      {source === 'text' ? (
        <textarea className="input mono" value={text} onChange={(e) => setText(e.target.value)} placeholder="해시할 텍스트 (UTF-8)" spellCheck={false} aria-label="입력 텍스트" />
      ) : (
        <Dropzone accept="" onFiles={([f]) => setFile(f)} title={file ? `📄 ${file.name}` : '파일을 끌어다 놓거나 클릭해서 선택'} hint={file ? `${formatBytes(file.size)} · 다른 파일을 고르려면 다시 클릭` : '파일은 업로드되지 않고 브라우저에서 계산돼요'} />
      )}
      {useHmac && (
        <label className="field">
          HMAC 키 (UTF-8)
          <input className="input mono" value={key} onChange={(e) => setKey(e.target.value)} spellCheck={false} />
        </label>
      )}

      <section className="card stack">
        {busy && <p className="muted small" style={{ margin: 0 }}>계산 중…</p>}
        {error && <div className="alert error">{error}</div>}
        {results.length > 0 ? (
          <dl className="kv">
            {results.map((r) => (
              <div key={r.alg} style={{ display: 'contents' }}>
                <dt>
                  {useHmac ? `HMAC-${r.alg}` : r.alg}
                  {matched?.alg === r.alg && <span style={{ color: 'var(--success)' }}> ✓ 일치</span>}
                </dt>
                <dd>{show(r.bytes)}</dd>
                <CopyButton text={show(r.bytes)} />
              </div>
            ))}
          </dl>
        ) : (
          !busy && <p className="muted small" style={{ margin: 0 }}>{source === 'text' ? '텍스트를 입력하면 바로 계산돼요' : '파일을 고르면 계산돼요'}</p>
        )}
        <label className="field">
          기대값과 비교 (배포 페이지의 체크섬 등, hex·base64)
          <input className="input mono" value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="예: sha256:ba7816bf…" spellCheck={false} />
        </label>
        {expected.trim() && results.length > 0 && (
          <div className={`alert ${matched ? 'ok' : 'error'}`}>{matched ? `${useHmac ? 'HMAC-' : ''}${matched.alg} 값과 일치해요` : '어떤 결과와도 일치하지 않아요'}</div>
        )}
      </section>
    </div>
  );
}
