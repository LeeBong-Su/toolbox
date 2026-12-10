// CSV·엑셀 → SQL INSERT 변환
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Dropzone from '@/components/ui/Dropzone';
import { withBase } from '@/lib/base';
import { DELIMITERS, DELIMITER_LABEL, ENCODING_LABEL, decodeTextFile, detectDelimiter, parseDelimited, type Delimiter, type TextEncodingId } from '@/lib/csv';
import {
  COL_TYPE_LABEL,
  SQLSERVER_MAX_ROWS,
  SQL_DIALECTS,
  buildSql,
  defaultSqlOptions,
  effectiveType,
  inferColumns,
  sqlType,
  toTable,
  type ColChoice,
  type ColumnInfo,
  type ColumnSetting,
  type SqlDialect,
  type SqlOptions,
} from '@/lib/csvSql';
import { downloadBlob, formatBytes, readAsBytes, stripExt } from '@/lib/download';

const STORE_KEY = 'toolbox:csv-sql';
/** 결과 칸에 보여 줄 최대 글자 수 (복사·저장은 전체) */
const SHOW_MAX = 300_000;
const fmt = (n: number) => n.toLocaleString('ko-KR');
const lineList = (xs: number[]) => xs.slice(0, 5).join(', ') + (xs.length > 5 ? ' …' : '');

const SAMPLE = `id,name,phone,joined_at,point,memo
1,홍길동,010-1234-5678,2026-01-05,1200,
2,"O'Neil, Kim",01098765432,2026-03-17 14:30:00,35.5,"여러 줄
메모"
3,김철수,,2026.12.10,0,NULL
`;

const keyOf = (c: ColumnInfo) => `${c.index}:${c.header}`;

export default function CsvSqlTool() {
  const [text, setText] = useState('');
  const [file, setFile] = useState<{ name: string; size: number; bytes: Uint8Array } | null>(null);
  const [encoding, setEncoding] = useState<'auto' | TextEncodingId>('auto');
  const [delim, setDelim] = useState<'auto' | Delimiter>('auto');
  const [opt, setOpt] = useState<SqlOptions>(defaultSqlOptions);
  const [colSet, setColSet] = useState<Record<string, ColumnSetting>>({});
  const loaded = useRef(false);

  // 옵션은 이 브라우저에 기억 (처음엔 기본값으로 그리고 불러온 뒤 덮어쓴다: 서버 HTML과 맞추려고)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
      if (saved && typeof saved === 'object') setOpt({ ...defaultSqlOptions, ...saved });
    } catch {
      /* 저장값이 깨졌으면 기본값 */
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(opt));
    } catch {
      /* 사생활 보호 모드 등 */
    }
  }, [opt]);

  const set = <K extends keyof SqlOptions>(k: K, v: SqlOptions[K]) => setOpt((o) => ({ ...o, [k]: v }));

  const decoded = useMemo(() => (file ? decodeTextFile(file.bytes, encoding === 'auto' ? undefined : encoding) : null), [file, encoding]);
  const source = useDeferredValue(decoded ? decoded.text : text);
  const delimiter = useMemo(() => (delim === 'auto' ? detectDelimiter(source) : delim), [source, delim]);
  const parsed = useMemo(() => parseDelimited(source, delimiter), [source, delimiter]);
  const table = useMemo(() => toTable(parsed.rows, parsed.lines, opt.header), [parsed, opt.header]);
  const cols = useMemo(
    () => inferColumns(table.headers, table.rows, { emptyAs: opt.emptyAs, nullTokens: opt.nullTokens, trim: opt.trim }),
    [table, opt.emptyAs, opt.nullTokens, opt.trim],
  );
  const settings = useMemo(() => {
    const s: ColumnSetting[] = [];
    for (const c of cols) s[c.index] = colSet[keyOf(c)] ?? { name: c.header, choice: 'auto', include: true };
    return s;
  }, [cols, colSet]);
  const result = useMemo(() => (table.rows.length ? buildSql(table, cols, settings, opt) : null), [table, cols, settings, opt]);

  const setCol = (c: ColumnInfo, patch: Partial<ColumnSetting>) =>
    setColSet((m) => ({ ...m, [keyOf(c)]: { ...(m[keyOf(c)] ?? { name: c.header, choice: 'auto', include: true }), ...patch } }));

  const openFile = async (f: File) => {
    setFile({ name: f.name, size: f.size, bytes: await readAsBytes(f) });
    setEncoding('auto');
  };
  const clearAll = () => {
    setFile(null);
    setText('');
    setColSet({});
  };
  const save = () => {
    if (!result) return;
    const base = file ? stripExt(file.name) : opt.table.trim() || 'insert';
    downloadBlob(new TextEncoder().encode(result.sql), `${base}.sql`, 'application/sql;charset=utf-8');
  };

  const d = opt.dialect;
  const hasInput = !!(file || text);
  const fallbacks = result ? Object.entries(result.fallback) : [];

  return (
    <div className="stack">
      <section className="card stack">
        {file ? (
          <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <span>
              📄 <b>{file.name}</b> <span className="muted small">· {formatBytes(file.size)} · {decoded && ENCODING_LABEL[decoded.encoding]}{decoded?.bom ? ' (BOM)' : ''}로 읽었어요</span>
            </span>
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <select className="input" style={{ width: 'auto' }} value={encoding} onChange={(e) => setEncoding(e.target.value as 'auto' | TextEncodingId)} aria-label="파일 인코딩">
                <option value="auto">인코딩 자동</option>
                {(Object.keys(ENCODING_LABEL) as TextEncodingId[]).map((k) => (
                  <option key={k} value={k}>{ENCODING_LABEL[k]}</option>
                ))}
              </select>
              <button type="button" className="btn btn-sm btn-ghost" onClick={clearAll}>파일 닫기</button>
            </div>
          </div>
        ) : (
          <label className="field">
            CSV 붙여 넣기
            <textarea className="input mono" style={{ minHeight: 180, fontWeight: 400 }} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder={'id,name,email\n1,홍길동,hong@example.com\n\n엑셀에서 셀을 복사해 붙여 넣어도 돼요 (탭으로 나뉜 표)'} />
          </label>
        )}
        {!file && (
          <Dropzone
            accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values"
            onFiles={([f]) => void openFile(f)}
            title="CSV·TSV 파일을 끌어다 놓거나 클릭해서 선택"
            hint="엑셀 파일(.xlsx)은 셀을 복사해 위 칸에 붙여 넣거나, 엑셀에서 CSV로 저장해서 넣어 주세요. 파일은 서버로 보내지 않아요."
          />
        )}
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={() => { setFile(null); setText(SAMPLE); }}>예시 넣기</button>
          {hasInput && <button type="button" className="btn btn-sm btn-ghost" onClick={clearAll}>지우기</button>}
        </div>
      </section>

      <section className="card cq-opts">
        <fieldset>
          <legend>DB와 테이블</legend>
          <label className="field">
            DB
            <select className="input" value={d} onChange={(e) => set('dialect', e.target.value as SqlDialect)}>
              {SQL_DIALECTS.map((x) => (
                <option key={x.value} value={x.value}>{x.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            테이블 이름
            <input className="input mono" value={opt.table} onChange={(e) => set('table', e.target.value)} placeholder="my_table 또는 schema.table" spellCheck={false} />
          </label>
        </fieldset>
        <fieldset>
          <legend>읽기</legend>
          <label className="check"><input type="checkbox" checked={opt.header} onChange={(e) => set('header', e.target.checked)} /> 첫 줄은 컬럼 이름</label>
          <label className="field">
            구분자
            <select className="input" value={delim} onChange={(e) => setDelim(e.target.value as 'auto' | Delimiter)}>
              <option value="auto">자동 ({hasInput ? `${DELIMITER_LABEL[delimiter]}로 봤어요` : '감지'})</option>
              {DELIMITERS.map((x) => (
                <option key={x} value={x}>{DELIMITER_LABEL[x]}</option>
              ))}
            </select>
          </label>
        </fieldset>
        <fieldset>
          <legend>값</legend>
          <label className="field">
            빈 칸
            <select className="input" value={opt.emptyAs} onChange={(e) => set('emptyAs', e.target.value as 'null' | 'empty')}>
              <option value="null">NULL로 넣기</option>
              <option value="empty">빈 문자열('')로 넣기</option>
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={opt.nullTokens} onChange={(e) => set('nullTokens', e.target.checked)} /> NULL·\N이라고 적힌 칸은 NULL로</label>
          <label className="check"><input type="checkbox" checked={opt.trim} onChange={(e) => set('trim', e.target.checked)} /> 값 앞뒤 공백 지우기</label>
          {d === 'mysql' && <label className="check"><input type="checkbox" checked={opt.backslash} onChange={(e) => set('backslash', e.target.checked)} /> 백슬래시(\)를 \\로 이스케이프</label>}
          {d === 'sqlserver' && <label className="check"><input type="checkbox" checked={opt.nPrefix} onChange={(e) => set('nPrefix', e.target.checked)} /> 한글 등이 든 문자열은 N'…'</label>}
        </fieldset>
        <fieldset>
          <legend>출력</legend>
          <label className="field">
            한 INSERT 문에 넣을 행 수
            <input className="input" type="number" min={1} max={100000} value={opt.batch} onChange={(e) => set('batch', Math.max(1, Math.floor(+e.target.value) || 1))} />
          </label>
          <label className="field">
            컬럼 이름 따옴표
            <select className="input" value={opt.quote} onChange={(e) => set('quote', e.target.value as SqlOptions['quote'])}>
              <option value="auto">필요할 때만</option>
              <option value="always">항상</option>
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={opt.columnList} onChange={(e) => set('columnList', e.target.checked)} /> INSERT에 컬럼 이름 적기</label>
          <label className="check"><input type="checkbox" checked={opt.transaction} onChange={(e) => set('transaction', e.target.checked)} /> 트랜잭션으로 감싸기</label>
          <label className="check"><input type="checkbox" checked={opt.createTable} onChange={(e) => set('createTable', e.target.checked)} /> CREATE TABLE도 만들기</label>
        </fieldset>
      </section>

      {hasInput && cols.length > 0 && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>컬럼</h2>
          <div style={{ overflowX: 'auto' }}>
            <table className="table cq-cols">
              <thead>
                <tr>
                  <th>넣기</th>
                  <th>SQL 컬럼 이름</th>
                  <th>값 처리</th>
                  {opt.createTable && <th>CREATE 타입</th>}
                  <th>첫 값</th>
                  <th>빈 값</th>
                </tr>
              </thead>
              <tbody>
                {cols.map((c) => {
                  const s = settings[c.index];
                  const t = effectiveType(c, s.choice);
                  return (
                    <tr key={keyOf(c)} className={s.include ? undefined : 'off'}>
                      <td><input type="checkbox" checked={s.include} onChange={(e) => setCol(c, { include: e.target.checked })} aria-label={`${c.header} 넣기`} /></td>
                      <td><input className="input mono" value={s.name} onChange={(e) => setCol(c, { name: e.target.value })} aria-label={`${c.header} 컬럼 이름`} spellCheck={false} /></td>
                      <td>
                        <select className="input" value={s.choice} onChange={(e) => setCol(c, { choice: e.target.value as ColChoice })} aria-label={`${c.header} 값 처리`}>
                          <option value="auto">자동: {COL_TYPE_LABEL[c.detected]}</option>
                          <option value="number">숫자</option>
                          <option value="date">날짜·시각</option>
                          <option value="text">텍스트</option>
                        </select>
                      </td>
                      {opt.createTable && <td className="mono">{sqlType(c, t, d)}</td>}
                      <td className="cq-sample">{c.sample.length > 40 ? c.sample.slice(0, 40) + '…' : c.sample}</td>
                      <td>{fmt(table.rows.length - c.filled)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {hasInput && (
        <section className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <span>
              {result ? (
                <>
                  <b>{fmt(result.rows)}</b>행 · 컬럼 {fmt(result.columns)}개 · INSERT 문 {fmt(result.statements)}개
                </>
              ) : (
                '넣을 행이 없어요'
              )}
            </span>
            {result && (
              <div className="row" style={{ gap: 6 }}>
                <CopyButton text={result.sql} />
                <button type="button" className="btn btn-sm" onClick={save}>.sql로 저장</button>
              </div>
            )}
          </div>

          <ul className="cq-warns">
            {decoded?.lossy && <li className="warn">파일에 {ENCODING_LABEL[decoded.encoding]}로 풀 수 없는 바이트가 있어 �로 바꿨어요. 위에서 인코딩을 바꿔 보세요.</li>}
            {parsed.unclosedQuoteLine !== null && <li className="warn">{fmt(parsed.unclosedQuoteLine)}번째 줄에서 연 따옴표(")가 끝까지 닫히지 않아, 그 뒤는 모두 한 칸으로 읽었어요.</li>}
            {table.renamed.length > 0 && (
              <li>
                컬럼 이름이 비었거나 겹쳐서 바꿨어요: {table.renamed.slice(0, 5).map(([a, b]) => `${a.trim() || '(빈 이름)'} → ${b}`).join(', ')}
              </li>
            )}
            {table.short.length > 0 && <li className="warn">칸이 모자란 행 {fmt(table.short.length)}개 ({lineList(table.short)}번째 줄): 모자란 칸은 NULL로 넣었어요.</li>}
            {table.long.length > 0 && <li className="warn">칸이 남는 행 {fmt(table.long.length)}개 ({lineList(table.long)}번째 줄): 컬럼 수보다 많은 칸은 뺐어요.</li>}
            {table.blank > 0 && <li>모든 칸이 빈 행 {fmt(table.blank)}개는 건너뛰었어요.</li>}
            {fallbacks.length > 0 && (
              <li className="warn">
                고른 값 처리로 읽을 수 없는 값은 문자열로 넣었어요: {fallbacks.slice(0, 5).map(([k, n]) => `${k} ${fmt(n)}개`).join(', ')}
              </li>
            )}
            {result?.batchClamped && <li>SQL Server는 INSERT … VALUES 한 문장에 {fmt(SQLSERVER_MAX_ROWS)}행까지라 {fmt(SQLSERVER_MAX_ROWS)}행씩 나눴어요.</li>}
            {d === 'mysql' && !!result?.supplementary && (
              <li className="warn">
                4바이트 글자(이모지 등)가 든 값이 {fmt(result.supplementary)}개 있어요. utf8mb3(옛 이름 utf8) 컬럼에는 안 들어가니 utf8mb4 컬럼인지 확인하세요. <a href={withBase('/dev/charset/')}>문자 인코딩 검사</a>에서 글자를 찾을 수 있어요.
              </li>
            )}
            {d === 'mysql' && opt.createTable && (result?.varcharBytes ?? 0) > 65_535 && (
              <li className="warn">VARCHAR 컬럼 길이 합이 utf8mb4 기준 {fmt(result!.varcharBytes)}바이트라 MySQL 행 크기 한도(65,535바이트)를 넘을 수 있어요. 긴 컬럼은 텍스트 타입으로 바꾸세요.</li>
            )}
            {d === 'oracle' && opt.emptyAs === 'empty' && <li>Oracle은 길이가 0인 문자열('')을 NULL로 다뤄요.</li>}
          </ul>

          {result && (
            <>
              <textarea className="input mono cq-out" style={{ minHeight: 320 }} readOnly value={result.sql.length > SHOW_MAX ? result.sql.slice(0, SHOW_MAX) : result.sql} spellCheck={false} aria-label="만든 SQL" />
              {result.sql.length > SHOW_MAX && <p className="muted small" style={{ margin: 0 }}>결과가 길어서 앞의 {fmt(SHOW_MAX)}자만 보여요. 복사·저장하면 전체({fmt(result.sql.length)}자)가 들어가요.</p>}
            </>
          )}
        </section>
      )}
    </div>
  );
}
