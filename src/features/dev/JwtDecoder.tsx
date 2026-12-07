// JWT 디코더: 헤더·페이로드 보기, 시간 클레임(KST), 서명 확인
import { Fragment, useEffect, useMemo, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import { formatWallTime, relativeFromNow } from '@/lib/epoch';
import { decodeJwt, jwtValidity, timeClaims, verifyJwt } from '@/lib/jwt';

// jwt.io 기본 예제 (비밀키: your-256-bit-secret)
const SAMPLE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

const STATUS = {
  valid: { text: '유효해요', cls: 'ok' },
  expired: { text: '만료됐어요', cls: 'error' },
  'not-yet': { text: '아직 유효 기간 전이에요', cls: 'error' },
  unknown: { text: '만료 시각(exp)이 없어요', cls: 'info' },
} as const;

const pretty = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2));

export default function JwtDecoder() {
  const [token, setToken] = useState('');
  const [key, setKey] = useState('');
  const [b64, setB64] = useState(false);
  const [verify, setVerify] = useState<{ ok?: boolean; error?: string } | null>(null);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => setNow(Date.now()), []);

  const decoded = useMemo(() => {
    if (!token.trim()) return null;
    try {
      return { jwt: decodeJwt(token) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [token]);
  const jwt = decoded && 'jwt' in decoded ? decoded.jwt : null;
  const alg = jwt ? String(jwt.header.alg ?? '') : '';
  const isHmac = /^HS/.test(alg);

  // 토큰이나 키가 바뀌면 이전 확인 결과는 지운다
  useEffect(() => setVerify(null), [token, key, b64]);

  const runVerify = async () => {
    if (!jwt) return;
    try {
      setVerify({ ok: await verifyJwt(jwt, key, { secretIsBase64: b64 }) });
    } catch (e) {
      setVerify({ error: e instanceof Error ? e.message : String(e) });
    }
  };

  const status = jwt && now !== null ? STATUS[jwtValidity(jwt.payload, now)] : null;

  return (
    <div className="stack">
      <section className="card stack">
        <label className="field">
          JWT
          <textarea className="input mono" style={{ minHeight: 120 }} value={token} onChange={(e) => setToken(e.target.value)} spellCheck={false} placeholder="eyJhbGciOi... (Bearer 붙여도 돼요)" />
        </label>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={() => { setToken(SAMPLE); setKey('your-256-bit-secret'); setB64(false); }}>예시 넣기</button>
          <button type="button" className="btn btn-sm" disabled={!token} onClick={() => setToken('')}>지우기</button>
        </div>
        {decoded && 'error' in decoded && <div className="alert error">{decoded.error}</div>}
        {jwt && (
          <div className="mono small" style={{ wordBreak: 'break-all', lineHeight: 1.7 }}>
            <span style={{ color: '#e11d48' }}>{jwt.parts[0]}</span>.<span style={{ color: '#7c3aed' }}>{jwt.parts[1]}</span>.<span style={{ color: '#0284c7' }}>{jwt.parts[2]}</span>
          </div>
        )}
      </section>

      {jwt && (
        <>
          <div className="grid-2">
            <section className="card stack">
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, color: '#e11d48' }}>헤더</h2>
                <CopyButton text={pretty(jwt.header)} />
              </div>
              <pre className="mono small" style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{pretty(jwt.header)}</pre>
            </section>
            <section className="card stack">
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, color: '#7c3aed' }}>페이로드</h2>
                <CopyButton text={pretty(jwt.payload)} />
              </div>
              <pre className="mono small" style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{pretty(jwt.payload)}</pre>
            </section>
          </div>

          <section className="card stack">
            <h2>시간 정보</h2>
            {status && <div className={`alert ${status.cls}`}>{status.text}</div>}
            {timeClaims(jwt.payload).length > 0 && (
              <dl className="kv">
                {timeClaims(jwt.payload).map((c) => (
                  <Fragment key={c.name}>
                    <dt>{c.label} ({c.name})</dt>
                    <dd>{formatWallTime(c.value * 1000, 'Asia/Seoul')} KST · {now !== null && relativeFromNow(c.value * 1000, now)}</dd>
                    <span className="muted small">{c.value}</span>
                  </Fragment>
                ))}
              </dl>
            )}
          </section>

          <section className="card stack">
            <h2>서명 확인 <span className="badge">{alg || 'alg 없음'}</span></h2>
            {isHmac ? (
              <>
                <label className="field">
                  비밀키
                  <input className="input mono" value={key} onChange={(e) => setKey(e.target.value)} placeholder="your-256-bit-secret" spellCheck={false} />
                </label>
                <label className="check"><input type="checkbox" checked={b64} onChange={(e) => setB64(e.target.checked)} /> 비밀키가 base64로 인코딩돼 있어요</label>
              </>
            ) : (
              <label className="field">
                공개키 (PEM)
                <textarea className="input mono" style={{ minHeight: 120 }} value={key} onChange={(e) => setKey(e.target.value)} placeholder={'-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----'} spellCheck={false} />
              </label>
            )}
            <div>
              <button type="button" className="btn btn-primary" disabled={!key} onClick={runVerify}>서명 확인</button>
            </div>
            {verify?.ok === true && <div className="alert ok">✓ 서명이 맞아요</div>}
            {verify?.ok === false && <div className="alert error">✗ 서명이 맞지 않아요 (키가 다르거나 토큰이 바뀌었어요)</div>}
            {verify?.error && <div className="alert error">{verify.error}</div>}
          </section>
        </>
      )}
    </div>
  );
}
