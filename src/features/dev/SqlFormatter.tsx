// SQL 포매터
import { useEffect, useMemo, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import Segmented from '@/components/ui/Segmented';
import { DIALECTS, formatSql, type DialectId, type KeywordCase } from '@/lib/sqlFormat';

const SAMPLE = "select e.emp_no, e.first_name, d.dept_name, count(*) as cnt from employees e inner join dept_emp de on e.emp_no = de.emp_no left join departments d on d.dept_no = de.dept_no where e.hire_date >= '2020-01-01' and d.dept_name in ('Sales','Development') group by e.emp_no, e.first_name, d.dept_name having count(*) > 1 order by cnt desc limit 10";
const STORE = 'toolbox:sql-format';

export default function SqlFormatter() {
  const [input, setInput] = useState('');
  const [dialect, setDialect] = useState<DialectId>('mysql');
  const [keywordCase, setKeywordCase] = useState<KeywordCase>('upper');
  const [indent, setIndent] = useState<'2' | '4' | 'tab'>('2');

  // 마지막으로 고른 방언·옵션 기억
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) ?? '{}');
      if (s.dialect in DIALECTS) setDialect(s.dialect);
      if (s.keywordCase) setKeywordCase(s.keywordCase);
      if (s.indent) setIndent(s.indent);
    } catch {
      /* 무시 */
    }
  }, []);
  useEffect(() => {
    localStorage.setItem(STORE, JSON.stringify({ dialect, keywordCase, indent }));
  }, [dialect, keywordCase, indent]);

  const result = useMemo((): { text: string; error?: undefined } | { error: string; text?: undefined } | null => {
    if (!input.trim()) return null;
    try {
      return { text: formatSql(input, { dialect, keywordCase, indent: indent === 'tab' ? 'tab' : (Number(indent) as 2 | 4) }) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [input, dialect, keywordCase, indent]);

  const minify = () => setInput(input.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim());

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'center', gap: 16 }}>
        <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          방언
          <select className="input" value={dialect} onChange={(e) => setDialect(e.target.value as DialectId)} style={{ width: 'auto' }}>
            {Object.entries(DIALECTS).map(([id, d]) => <option key={id} value={id}>{d.label}</option>)}
          </select>
        </label>
        <Segmented<KeywordCase> value={keywordCase} onChange={setKeywordCase} options={[{ value: 'upper', label: 'SELECT' }, { value: 'lower', label: 'select' }, { value: 'preserve', label: '그대로' }]} />
        <Segmented<'2' | '4' | 'tab'> value={indent} onChange={setIndent} options={[{ value: '2', label: '2칸' }, { value: '4', label: '4칸' }, { value: 'tab', label: '탭' }]} />
      </div>
      <div className="grid-2">
        <label className="field">
          SQL
          <textarea className="input mono" style={{ minHeight: 320 }} value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} placeholder="정리할 SQL을 붙여 넣으세요" />
        </label>
        <label className="field">
          정리된 SQL
          <textarea className="input mono" style={{ minHeight: 320 }} value={result?.text ?? ''} readOnly spellCheck={false} />
        </label>
      </div>
      {result?.error && <div className="alert error">{result.error}</div>}
      <div className="row">
        <CopyButton text={result?.text ?? ''} label="결과 복사" />
        <button type="button" className="btn btn-sm" onClick={() => setInput(SAMPLE)}>예시 넣기</button>
        <button type="button" className="btn btn-sm" disabled={!input} onClick={minify}>한 줄로 압축</button>
        <button type="button" className="btn btn-sm" disabled={!input} onClick={() => setInput('')}>지우기</button>
      </div>
    </div>
  );
}
