// chmod 계산기: 8진수 ↔ rwx ↔ 체크박스, 기호 모드 적용, umask
import { useEffect, useRef, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import {
  S_ISGID,
  S_ISUID,
  S_ISVTX,
  applyMode,
  describeMode,
  parseOctal,
  parseRwx,
  parseUmask,
  toOctal,
  toRwx,
  toSymbolicMode,
  umaskResult,
} from '@/lib/chmod';

const STORE_KEY = 'toolbox:chmod';

/** 자주 쓰는 권한 (근거: chmod(1)·ssh(1)·MySQL·PostgreSQL 공식 문서) */
const PRESETS: { mode: number; dir: boolean; label: string }[] = [
  { mode: 0o644, dir: false, label: '일반 파일' },
  { mode: 0o755, dir: false, label: '실행 파일·스크립트' },
  { mode: 0o755, dir: true, label: '일반 디렉터리' },
  { mode: 0o600, dir: false, label: 'SSH 개인 키·~/.my.cnf·~/.pgpass' },
  { mode: 0o700, dir: true, label: '~/.ssh·PostgreSQL 데이터 디렉터리' },
  { mode: 0o750, dir: true, label: 'PostgreSQL 데이터 디렉터리(그룹 읽기)' },
  { mode: 0o640, dir: false, label: '그룹만 읽는 설정 파일' },
  { mode: 0o2775, dir: true, label: '공유 디렉터리(setgid)' },
  { mode: 0o1777, dir: true, label: '/tmp (sticky)' },
];

const WHO = [
  { key: 'u', label: '소유자', shift: 6, special: S_ISUID, specialLabel: 'setuid' },
  { key: 'g', label: '그룹', shift: 3, special: S_ISGID, specialLabel: 'setgid' },
  { key: 'o', label: '기타', shift: 0, special: S_ISVTX, specialLabel: 'sticky' },
] as const;
const PERMS = [
  { bit: 4, label: '읽기', letter: 'r' },
  { bit: 2, label: '쓰기', letter: 'w' },
  { bit: 1, label: '실행', letter: 'x' },
] as const;

export default function ChmodTool() {
  const [mode, setMode] = useState(0o755);
  const [isDir, setIsDir] = useState(false);
  const [octText, setOctText] = useState('755');
  const [rwxText, setRwxText] = useState('rwxr-xr-x');
  const [spec, setSpec] = useState('g+w,o-rwx');
  const [umaskText, setUmaskText] = useState('022');
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
      if (Number.isInteger(s?.mode) && s.mode >= 0 && s.mode <= 0o7777) setMode(s.mode);
      if (typeof s?.isDir === 'boolean') setIsDir(s.isDir);
      if (typeof s?.spec === 'string') setSpec(s.spec);
      if (typeof s?.umask === 'string') setUmaskText(s.umask);
    } catch {
      /* 기본값 */
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ mode, isDir, spec, umask: umaskText }));
    } catch {
      /* 사생활 보호 모드 등 */
    }
  }, [mode, isDir, spec, umaskText]);

  // 다른 곳에서 모드가 바뀌면 입력 칸을 맞춘다 (치는 중인 값이 같은 모드면 그대로 둔다)
  useEffect(() => {
    setOctText((t) => (parseOctal(t) === mode ? t : toOctal(mode)));
    setRwxText((t) => (parseRwx(t)?.mode === mode ? t : toRwx(mode)));
  }, [mode]);

  const octOk = parseOctal(octText) !== null;
  const rwxParsed = parseRwx(rwxText);
  const toggle = (bit: number) => setMode((m) => m ^ bit);

  const typeChar = isDir ? 'd' : '-';
  const octal = toOctal(mode);
  const symbolic = toSymbolicMode(mode);
  const target = isDir ? '디렉터리' : '파일';

  const umask = parseUmask(umaskText);
  const applied = umask === null ? null : applyMode(mode, spec, isDir, umask);
  const created = umask === null ? null : umaskResult(umask);

  return (
    <div className="stack">
      <section className="card stack">
        <div className="row" style={{ alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Segmented
            value={isDir ? 'dir' : 'file'}
            options={[
              { value: 'file', label: '파일' },
              { value: 'dir', label: '디렉터리' },
            ]}
            onChange={(v) => setIsDir(v === 'dir')}
          />
          <label className="field cm-field">
            8진수
            <input
              className={`input mono${octOk ? '' : ' invalid'}`}
              value={octText}
              inputMode="numeric"
              aria-label="8진수 권한"
              onChange={(e) => {
                setOctText(e.target.value);
                const n = parseOctal(e.target.value);
                if (n !== null) setMode(n);
              }}
            />
          </label>
          <label className="field cm-field cm-rwx">
            rwx 또는 ls -l 첫 칸
            <input
              className={`input mono${rwxParsed ? '' : ' invalid'}`}
              value={rwxText}
              aria-label="rwx 권한"
              spellCheck={false}
              onChange={(e) => {
                setRwxText(e.target.value);
                const p = parseRwx(e.target.value);
                if (p) {
                  setMode(p.mode);
                  if (p.type === 'd') setIsDir(true);
                  else if (p.type) setIsDir(false);
                }
              }}
            />
          </label>
        </div>
        {(!octOk || !rwxParsed) && (
          <p className="small muted" style={{ margin: 0 }}>
            {!octOk ? '8진수는 0~7로 1~4자리예요 (예: 644, 2775). ' : ''}
            {!rwxParsed ? 'rwx는 9글자예요 (예: rwxr-xr-x, ls -l에서 복사한 drwxr-x---. 도 돼요).' : ''}
          </p>
        )}

        <div className="cm-grid-wrap">
          <table className="table cm-grid">
            <thead>
              <tr>
                <th />
                {PERMS.map((p) => (
                  <th key={p.bit}>
                    {p.label} <span className="muted cm-letter">{p.letter}</span>
                  </th>
                ))}
                <th>특수</th>
                <th>합</th>
              </tr>
            </thead>
            <tbody>
              {WHO.map((w) => (
                <tr key={w.key}>
                  <th scope="row">
                    {w.label} <span className="muted cm-letter">{w.key}</span>
                  </th>
                  {PERMS.map((p) => (
                    <td key={p.bit}>
                      <input type="checkbox" checked={!!(mode & (p.bit << w.shift))} onChange={() => toggle(p.bit << w.shift)} aria-label={`${w.label} ${p.label} (${p.letter})`} />
                    </td>
                  ))}
                  <td>
                    <label className="check cm-special">
                      <input type="checkbox" checked={!!(mode & w.special)} onChange={() => toggle(w.special)} /> {w.specialLabel}
                    </label>
                  </td>
                  <td className="mono">{(mode >> w.shift) & 7}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack">
        <dl className="kv">
          <dt>숫자로</dt>
          <dd>chmod {octal} {target}</dd>
          <dd><CopyButton text={`chmod ${octal} `} /></dd>
          <dt>기호로</dt>
          <dd>chmod {symbolic} {target}</dd>
          <dd><CopyButton text={`chmod ${symbolic} `} /></dd>
          <dt>ls -l</dt>
          <dd>{typeChar + toRwx(mode)}</dd>
          <dd />
        </dl>
        <ul className="cm-desc">
          {describeMode(mode, isDir).map((l) => (
            <li key={l} className={l.startsWith('주의') ? 'cm-warn' : undefined}>
              {l}
            </li>
          ))}
        </ul>
        {isDir && mode & (S_ISUID | S_ISGID) ? (
          <p className="small muted" style={{ margin: 0 }}>
            디렉터리의 setuid·setgid는 <code>chmod {toOctal(mode & 0o1777)}</code>처럼 숫자 4자리로는 지워지지 않아요. <code>chmod 0{toOctal(mode & 0o1777).padStart(4, '0')}</code>(0을 하나 더)이나 <code>chmod u-s,g-s</code>로 지우세요.
          </p>
        ) : null}
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>자주 쓰는 권한</h2>
        <div className="cm-presets">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="btn btn-sm"
              aria-pressed={mode === p.mode && isDir === p.dir}
              onClick={() => {
                setMode(p.mode);
                setIsDir(p.dir);
              }}
            >
              <b className="mono">{toOctal(p.mode)}</b> {p.label}
            </button>
          ))}
        </div>
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>chmod 모드 적용해 보기</h2>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="field cm-field cm-rwx">
            chmod 다음에 쓸 모드
            <input className={`input mono${typeof applied === 'number' || applied === null ? '' : ' invalid'}`} value={spec} onChange={(e) => setSpec(e.target.value)} spellCheck={false} placeholder="예: g+w,o-rwx  a+X  u=rwx,go=  =644" aria-label="chmod 모드" />
          </label>
          <label className="field cm-field">
            umask
            <input className={`input mono${umask === null ? ' invalid' : ''}`} value={umaskText} onChange={(e) => setUmaskText(e.target.value)} inputMode="numeric" aria-label="umask" />
          </label>
        </div>
        {umask === null ? (
          <div className="alert error">umask는 0~7로 1~4자리예요 (예: 022, 0027).</div>
        ) : typeof applied === 'number' ? (
          <div className="cm-apply">
            <span className="mono">{typeChar + toRwx(mode)} ({octal})</span>
            <span className="muted">→ chmod {spec.trim()} →</span>
            <b className="mono">{typeChar + toRwx(applied)} ({toOctal(applied)})</b>
            {applied !== mode && (
              <button type="button" className="btn btn-sm" onClick={() => setMode(applied)}>
                이 결과를 위에 반영
              </button>
            )}
          </div>
        ) : (
          applied && <div className="alert error">chmod가 받지 않는 모드예요: {applied.error}</div>
        )}
        <p className="small muted" style={{ margin: 0 }}>
          GNU chmod 규칙 그대로예요. <code>+x</code>처럼 대상(u g o a)을 빼면 umask에 켜진 비트는 안 바뀌고, <code>X</code>는 디렉터리이거나 이미 누군가 실행 권한이 있을 때만 실행 권한을 줘요.
        </p>
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>umask로 새로 만들 때 권한</h2>
        {created && umask !== null ? (
          <dl className="kv kv-2">
            <dt>umask</dt>
            <dd>{umask.toString(8).padStart(3, '0')} ({toRwx(umask)} 을 끔)</dd>
            <dt>새 파일 (0666 요청)</dt>
            <dd>-{toRwx(created.file)} ({toOctal(created.file)})</dd>
            <dt>새 디렉터리 (0777 요청)</dt>
            <dd>d{toRwx(created.dir)} ({toOctal(created.dir)})</dd>
          </dl>
        ) : (
          <div className="alert error">umask는 0~7로 1~4자리예요 (예: 022, 0027).</div>
        )}
      </section>
    </div>
  );
}
