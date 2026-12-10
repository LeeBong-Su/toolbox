// YAML ↔ JSON 변환
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import { downloadBlob } from '@/lib/download';
import { describeValue, jsonToYaml, yamlToJson, type JsonIndent, type YamlVersion } from '@/lib/yamlJson';

type Dir = 'y2j' | 'j2y';
interface Opts {
  dir: Dir;
  version: YamlVersion;
  jsonIndent: '2' | '4' | 'tab' | 'min';
  yamlIndent: '2' | '4';
  sortKeys: boolean;
  safe: boolean;
  splitDocs: boolean;
}
const DEFAULTS: Opts = { dir: 'y2j', version: '1.2', jsonIndent: '2', yamlIndent: '2', sortKeys: false, safe: true, splitDocs: false };
const STORE_KEY = 'toolbox:yaml-json';
const fmt = (n: number) => n.toLocaleString('ko-KR');

const SAMPLE_YAML = `# DB 서버 설정 예시
server:
  host: db1.example.com
  port: 3306
  country: NO      # 노르웨이 국가 코드
  ssl: on
  mode: 0755
replica:
  lag_limit: 1:30
defaults: &defaults
  charset: utf8mb4
  timeout: 30
app:
  <<: *defaults
  timeout: 60
`;
const SAMPLE_JSON = '{"name":"toolbox","id":12345678901234567890,"flags":{"enabled":"yes","region":"NO"},"versions":["1.10","2026-12-10"],"memo":"여러 줄\\n메모"}';

export default function YamlJsonTool() {
  const [input, setInput] = useState('');
  const [o, setO] = useState<Opts>(DEFAULTS);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
      if (saved && typeof saved === 'object') setO({ ...DEFAULTS, ...saved });
    } catch {
      /* 기본값 */
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(o));
    } catch {
      /* 사생활 보호 모드 등 */
    }
  }, [o]);
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setO((p) => ({ ...p, [k]: v }));

  const src = useDeferredValue(input);
  const y2j = useMemo(() => (o.dir === 'y2j' && src.trim() ? yamlToJson(src, o.version, (o.jsonIndent === 'tab' || o.jsonIndent === 'min' ? o.jsonIndent : Number(o.jsonIndent)) as JsonIndent) : null), [src, o.dir, o.version, o.jsonIndent]);
  const j2y = useMemo(
    () => (o.dir === 'j2y' && src.trim() ? jsonToYaml(src, { indent: Number(o.yamlIndent) as 2 | 4, sortKeys: o.sortKeys, safe: o.safe, splitDocs: o.splitDocs }) : null),
    [src, o.dir, o.yamlIndent, o.sortKeys, o.safe, o.splitDocs],
  );
  // JSON → YAML인데 JSON이 아니고 YAML로는 읽히면 방향을 바꾸라고 알려 준다
  const looksYaml = useMemo(() => !!(j2y && !j2y.ok && !/^\s*[[{"]/.test(src) && yamlToJson(src, '1.2', 2).ok), [j2y, src]);

  const output = y2j?.ok ? y2j.text : j2y?.ok ? j2y.yaml : '';
  const flip = () => {
    setO((p) => ({ ...p, dir: p.dir === 'y2j' ? 'j2y' : 'y2j' }));
    if (output) setInput(output);
  };

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'center', gap: 12 }}>
        <Segmented<Dir> value={o.dir} onChange={(v) => set('dir', v)} options={[{ value: 'y2j', label: 'YAML → JSON' }, { value: 'j2y', label: 'JSON → YAML' }]} />
        <button type="button" className="btn btn-sm" onClick={flip} disabled={!output} title="결과를 입력 칸으로 옮기고 방향을 바꿔요">⇄ 결과를 입력으로</button>
        <button type="button" className="btn btn-sm" onClick={() => setInput(o.dir === 'y2j' ? SAMPLE_YAML : SAMPLE_JSON)}>예시 넣기</button>
        <button type="button" className="btn btn-sm" disabled={!input} onClick={() => setInput('')}>지우기</button>
      </div>

      <div className="row yj-opts" style={{ alignItems: 'center', gap: 16 }}>
        {o.dir === 'y2j' ? (
          <>
            <span className="small">YAML 버전</span>
            <Segmented<YamlVersion> value={o.version} onChange={(v) => set('version', v)} options={[{ value: '1.2', label: '1.2 (기본)' }, { value: '1.1', label: '1.1' }]} />
            <Segmented value={o.jsonIndent} onChange={(v) => set('jsonIndent', v)} options={[{ value: '2', label: '들여쓰기 2' }, { value: '4', label: '4' }, { value: 'tab', label: '탭' }, { value: 'min', label: '한 줄' }]} />
          </>
        ) : (
          <>
            <Segmented value={o.yamlIndent} onChange={(v) => set('yamlIndent', v)} options={[{ value: '2', label: '들여쓰기 2' }, { value: '4', label: '4' }]} />
            <label className="check"><input type="checkbox" checked={o.sortKeys} onChange={(e) => set('sortKeys', e.target.checked)} /> 키 정렬</label>
            <label className="check"><input type="checkbox" checked={o.safe} onChange={(e) => set('safe', e.target.checked)} /> YAML 1.1 파서에서도 같은 값으로 (따옴표)</label>
            <label className="check"><input type="checkbox" checked={o.splitDocs} onChange={(e) => set('splitDocs', e.target.checked)} /> 최상위 배열을 --- 문서로 나누기</label>
          </>
        )}
      </div>

      <div className="grid-2">
        <label className="field">
          {o.dir === 'y2j' ? 'YAML' : 'JSON'}
          <textarea className="input mono" style={{ minHeight: 360, fontWeight: 400 }} value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} placeholder={o.dir === 'y2j' ? 'key: value\nlist:\n  - a\n  - b' : '{"key": "value"}'} />
        </label>
        <label className="field">
          {o.dir === 'y2j' ? 'JSON' : 'YAML'}
          <textarea className="input mono" style={{ minHeight: 360, fontWeight: 400 }} value={output} readOnly spellCheck={false} aria-label="변환 결과" />
        </label>
      </div>

      {y2j && !y2j.ok && (
        <div className="alert error stack" style={{ gap: 4 }}>
          {y2j.errors.slice(0, 5).map((e, i) => (
            <div key={i}>
              {e.line ? `${e.line}번째 줄 ${e.col}번째 칸: ` : ''}
              {e.hint} <span className="muted small">({e.code})</span>
            </div>
          ))}
        </div>
      )}
      {j2y && !j2y.ok && (
        <div className="alert error">
          올바른 JSON이 아니에요{j2y.line ? ` (${j2y.line}번째 줄, ${j2y.column}번째 칸)` : ''}: {j2y.message}
          {looksYaml && <> · YAML처럼 보여요. 위에서 'YAML → JSON'을 고르세요.</>}
        </div>
      )}

      {output && (
        <div className="row" style={{ alignItems: 'center' }}>
          <CopyButton text={output} label="결과 복사" />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => downloadBlob(new Blob([output], { type: o.dir === 'y2j' ? 'application/json' : 'application/yaml' }), o.dir === 'y2j' ? 'converted.json' : 'converted.yaml')}
          >
            {o.dir === 'y2j' ? '.json 저장' : '.yaml 저장'}
          </button>
        </div>
      )}

      {(y2j?.ok || j2y?.ok) && (
        <ul className="yj-notes">
          {y2j?.ok && y2j.docs > 1 && <li>문서 {fmt(y2j.docs)}개(---)를 JSON 배열 하나로 묶었어요.</li>}
          {y2j?.ok && y2j.nonFinite > 0 && <li className="warn">.inf·.nan 값 {fmt(y2j.nonFinite)}개는 JSON에 없어서 null로 바꿨어요.</li>}
          {y2j?.ok && y2j.binary > 0 && <li>!!binary 값 {fmt(y2j.binary)}개는 Base64 문자열로 넣었어요.</li>}
          {y2j?.ok && y2j.warnings.slice(0, 3).map((w) => <li key={w} className="warn">{w}</li>)}
          {j2y?.ok && o.safe && j2y.quoted > 0 && <li>1.1과 1.2 어느 쪽으로 읽어도 같은 값이 되게 문자열 {fmt(j2y.quoted)}개를 따옴표로 감쌌어요.</li>}
          {j2y?.ok && j2y.docs > 1 && <li>배열 항목 {fmt(j2y.docs)}개를 --- 문서로 나눴어요.</li>}
        </ul>
      )}

      {y2j?.ok && y2j.diffs.length > 0 && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>YAML 1.1과 1.2에서 다르게 읽히는 값 {fmt(y2j.diffs.length)}{y2j.diffs.length >= 30 ? '+' : ''}개</h2>
          <p className="muted small" style={{ margin: 0 }}>
            같은 YAML이라도 1.1 규칙을 따르는 파서(PyYAML 등)는 yes·no·on·off를 불리언으로, 0으로 시작하는 숫자를 8진수로, 1:30을 60진수로 읽어요. 위 결과는 {o.version}로 읽은 값이에요.
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table className="table yj-diff">
              <thead>
                <tr><th>위치</th><th>1.2로 읽으면</th><th>1.1로 읽으면</th></tr>
              </thead>
              <tbody>
                {y2j.diffs.map((d) => (
                  <tr key={d.path + describeValue(d.v12)}>
                    <td className="mono">{d.path}</td>
                    <td>{describeValue(d.v12)}</td>
                    <td>{describeValue(d.v11)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small" style={{ margin: 0 }}>어느 쪽으로 읽어도 같게 하려면 값을 따옴표로 감싸세요 (예: country: "NO"). JSON → YAML 변환은 기본으로 이렇게 감싸요.</p>
        </section>
      )}
    </div>
  );
}
