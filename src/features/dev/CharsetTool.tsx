// 문자 인코딩 검사·깨진 한글 복구
import { useDeferredValue, useMemo, useState } from 'react';
import CopyButton from '@/components/ui/CopyButton';
import { FLAG_LABEL, RECOVERY_LABEL, cleanInvisible, inspectText, recoverText, type CharFlag, type CharInfo } from '@/lib/charset';

const fmt = (n: number) => n.toLocaleString('ko-KR');
const hex = (b: number[] | Uint8Array | null) => (b ? Array.from(b, (x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ') : '—');
const uplus = (cp: number) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;

/** 예시: 깨진 모양은 tests/charset.test.ts가 실제 깨뜨리기 함수로 만든 값과 같다 */
const EXAMPLES: { label: string; text: string }[] = [
  { label: 'ì•ˆë…•í•˜ì„¸ìš”', text: 'ì•ˆë…•í•˜ì„¸ìš”' },
  { label: '¾È³çÇÏ¼¼¿ä', text: '¾È³çÇÏ¼¼¿ä' },
  { label: '誘몃━蹂닿린', text: '誘몃━蹂닿린' },
  { label: 'MySQL 오류 메시지', text: "Incorrect string value: '\\xF0\\x9F\\x98\\x80' for column 'name' at row 1" },
];

/** 표에 보여 줄 글자 모양 */
function shown(c: CharInfo): string {
  if (c.name) return `[${c.name}]`;
  if (c.flags.includes('control') || c.flags.includes('c1')) return `[제어 ${uplus(c.cp)}]`;
  if (c.flags.includes('nfd-jamo') && c.cp >= 0x1160) return `◌${c.ch}`;
  return c.ch;
}

/** 4바이트(보조 평면) 글자 수 */
const supplementaryIn = (s: string) => [...s].filter((ch) => ch.codePointAt(0)! > 0xffff).length;

const WARN_FLAGS: CharFlag[] = ['supplementary', 'replacement', 'c1', 'control', 'invisible', 'nfd-jamo', 'not-euckr', 'cp949-only'];

export default function CharsetTool() {
  const [text, setText] = useState('');
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const deferred = useDeferredValue(text);
  const r = useMemo(() => inspectText(deferred), [deferred]);
  const rec = useMemo(() => recoverText(deferred), [deferred]);
  const rows = onlyFlagged ? r.chars.filter((c) => c.flags.length) : r.chars;
  const at = (f: CharFlag) => r.positions[f].slice(0, 5).map((i) => i + 1).join(', ') + (r.counts[f] > 5 ? ' …' : '');

  return (
    <div className="stack">
      <section className="card stack">
        <label className="field">
          검사하거나 되살릴 글
          <textarea className="input mono" style={{ minHeight: 140, fontWeight: 400 }} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder="글자를 붙여 넣으세요. 깨진 글(ì•ˆë…•, ¾È³ç), 바이트 표기(\xEC\x95\x88, %EC%95%88), MySQL 오류 메시지도 돼요" />
        </label>
        <div className="row" style={{ alignItems: 'center', gap: 6 }}>
          <span className="muted small">예시</span>
          {EXAMPLES.map((e) => (
            <button key={e.label} type="button" className="btn btn-sm" onClick={() => setText(e.text)}>{e.label}</button>
          ))}
          {text && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setText('')}>지우기</button>}
        </div>
      </section>

      {deferred && (rec.candidates.length > 0 || rec.lossy) && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>되살린 글</h2>
          {rec.notation && (
            <p className="muted small" style={{ margin: 0 }}>
              바이트 표기 {rec.notation.bytes.length}바이트를 찾았어요: <code>{hex(rec.notation.bytes)}</code>
              {rec.notation.truncated && ' (뒤가 잘려 있어요)'}
            </p>
          )}
          {rec.candidates.map((c, i) => (
            <div key={c.kind} className={`cs-cand${i === 0 ? ' best' : ''}`}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="small">
                  {i === 0 && <span className="badge ok" style={{ marginRight: 6 }}>가장 그럴듯해요</span>}
                  {RECOVERY_LABEL[c.kind]}
                  {c.partial && ' · 끝 글자는 바이트가 모자라 � 로 남았어요'}
                </span>
                <div className="row" style={{ gap: 6 }}>
                  <CopyButton text={c.text} />
                  <button type="button" className="btn btn-sm" onClick={() => setText(c.text)} title="이 결과를 위 칸에 넣고 다시 검사">이걸로 검사</button>
                </div>
              </div>
              <div className="cs-text">{c.text}</div>
              {supplementaryIn(c.text) > 0 && (
                <p className="small" style={{ margin: '6px 0 0', color: 'var(--danger)' }}>
                  4바이트 글자(이모지 등)가 {supplementaryIn(c.text)}개 있어요. MySQL utf8mb3(옛 이름 utf8) 컬럼에는 저장할 수 없어서 utf8mb4 컬럼이어야 해요.
                </p>
              )}
            </div>
          ))}
          {rec.lossy && (
            <div className="alert info">
              대체 문자(�)가 {fmt(r.counts.replacement)}개 있어요. 이 자리는 원래 바이트가 이미 사라져서 되살릴 수 없어요. 원본 파일이나 DB에서 바이트가 살아 있는 값을 다시 가져와야 해요.
            </div>
          )}
        </section>
      )}

      {deferred && (
        <section className="card stack">
          <div className="stat-grid">
            <div className="stat"><div className="label">화면 글자 수</div><div className="value">{fmt(r.graphemes)}</div></div>
            <div className="stat"><div className="label">코드 포인트 (CHAR_LENGTH)</div><div className="value">{fmt(r.codePoints)}</div></div>
            <div className="stat"><div className="label">UTF-8 바이트 (utf8mb4 LENGTH)</div><div className="value">{fmt(r.utf8Bytes)}</div></div>
            <div className="stat"><div className="label">UTF-16 길이 (JS·Java length)</div><div className="value">{fmt(r.utf16Units)}</div></div>
            <div className="stat"><div className="label">EUC-KR·CP949 바이트</div><div className="value">{r.cp949Bytes === null ? '표현 못 함' : fmt(r.cp949Bytes)}</div></div>
          </div>

          <ul className="cs-warns">
            {r.counts.supplementary > 0 && (
              <li className="warn">4바이트 글자(이모지 등) {fmt(r.counts.supplementary)}개 ({at('supplementary')}번째): MySQL utf8mb3(옛 이름 utf8) 컬럼에는 저장할 수 없어요. utf8mb4 컬럼이어야 해요.</li>
            )}
            {r.counts['not-euckr'] > 0 && <li className="warn">EUC-KR·CP949로 표현할 수 없는 글자 {fmt(r.counts['not-euckr'])}개 ({at('not-euckr')}번째)</li>}
            {r.counts['cp949-only'] > 0 && <li>EUC-KR(완성형 2,350자)에는 없고 CP949(확장 완성형)에만 있는 한글 {fmt(r.counts['cp949-only'])}개 ({at('cp949-only')}번째)</li>}
            {r.counts.c1 > 0 && <li className="warn">C1 제어 문자 {fmt(r.counts.c1)}개 ({at('c1')}번째): 바이트를 ISO 8859-1로 잘못 읽었을 때 자주 생겨요.</li>}
            {r.counts.control > 0 && <li className="warn">제어 문자 {fmt(r.counts.control)}개 ({at('control')}번째)</li>}
            {r.counts.invisible > 0 && (
              <li className="warn">
                보이지 않는 문자 {fmt(r.counts.invisible)}개 ({at('invisible')}번째){' '}
                <button type="button" className="btn btn-sm" onClick={() => setText(cleanInvisible(text))}>정리하기</button>
              </li>
            )}
            {r.notNfc && (
              <li className="warn">
                자모가 나뉜 한글(NFD)이 있어요. 화면에는 같아 보여도 검색·비교에서 다른 글자로 취급돼요.{' '}
                <button type="button" className="btn btn-sm" onClick={() => setText(text.normalize('NFC'))}>NFC로 합치기</button>
              </li>
            )}
            {!WARN_FLAGS.some((f) => r.counts[f] > 0) && !r.notNfc && <li className="ok">특이한 글자가 없어요. utf8mb3·utf8mb4·EUC-KR 모두 그대로 저장할 수 있어요.</li>}
          </ul>
        </section>
      )}

      {deferred && (
        <section className="card stack">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0 }}>글자별 바이트</h2>
            <label className="check"><input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} /> 표시가 있는 글자만</label>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table cs-table">
              <thead>
                <tr><th>#</th><th>글자</th><th>코드 포인트</th><th>UTF-8</th><th>EUC-KR·CP949</th><th>표시</th></tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.index} className={c.flags.length ? 'flagged' : undefined}>
                    <td>{c.index + 1}</td>
                    <td className="cs-ch">{shown(c)}</td>
                    <td className="mono">{uplus(c.cp)}</td>
                    <td className="mono">{hex(c.utf8)}</td>
                    <td className="mono">{hex(c.cp949)}</td>
                    <td>{c.flags.map((f) => <span key={f} className="badge warn" style={{ marginRight: 4 }}>{FLAG_LABEL[f]}</span>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.codePoints > r.chars.length && <p className="muted small" style={{ margin: 0 }}>표에는 앞의 {fmt(r.chars.length)}글자만 보여요. 위 요약은 전체 {fmt(r.codePoints)}글자로 셌어요.</p>}
        </section>
      )}
    </div>
  );
}
