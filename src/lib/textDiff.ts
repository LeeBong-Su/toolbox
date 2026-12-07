// 텍스트 비교 (jsdiff). 줄 단위는 diffArrays + 직접 만든 비교 함수로 공백·대소문자 무시를 지원한다.
import { diffArrays, diffChars, diffWordsWithSpace } from 'diff';

export type DiffMode = 'line' | 'word' | 'char';

export interface DiffOptions {
  /** 공백 차이 무시 (연속 공백을 하나로, 앞뒤 공백 제거) */
  ignoreWhitespace?: boolean;
  ignoreCase?: boolean;
}

export interface InlinePart {
  value: string;
  type: 'same' | 'added' | 'removed';
}

export interface SideRow {
  type: 'same' | 'removed' | 'added' | 'changed';
  left?: { no: number; text: string };
  right?: { no: number; text: string };
}

export const splitLines = (s: string) => (s === '' ? [] : s.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n'));

function normalizer(o: DiffOptions) {
  return (s: string) => {
    let v = s;
    if (o.ignoreWhitespace) v = v.trim().replace(/\s+/g, ' ');
    if (o.ignoreCase) v = v.toLowerCase();
    return v;
  };
}

/** 줄 단위 비교 → 좌우 나란히 보기용 행. 지워진 줄 묶음 바로 뒤의 추가 묶음은 한 줄씩 짝지어 'changed'로 */
export function diffLinesSideBySide(a: string, b: string, o: DiffOptions = {}): SideRow[] {
  const norm = normalizer(o);
  const parts = diffArrays(splitLines(a), splitLines(b), { comparator: (x: string, y: string) => norm(x) === norm(y) });
  const rows: SideRow[] = [];
  let ln = 1;
  let rn = 1;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p.added && !p.removed) {
      // 같다고 본 줄도 원문은 다를 수 있다(공백 무시 등) → 오른쪽 원문은 b에서 꺼낸다
      const rightLines = splitLines(b).slice(rn - 1, rn - 1 + p.value.length);
      p.value.forEach((t, k) => rows.push({ type: 'same', left: { no: ln++, text: t }, right: { no: rn++, text: rightLines[k] ?? t } }));
    } else if (p.removed) {
      const next = parts[i + 1];
      const added = next?.added ? next.value : [];
      const n = Math.max(p.value.length, added.length);
      for (let k = 0; k < n; k++) {
        const l = p.value[k];
        const r = added[k];
        rows.push({
          type: l !== undefined && r !== undefined ? 'changed' : l !== undefined ? 'removed' : 'added',
          left: l !== undefined ? { no: ln++, text: l } : undefined,
          right: r !== undefined ? { no: rn++, text: r } : undefined,
        });
      }
      if (next?.added) i++;
    } else {
      p.value.forEach((t) => rows.push({ type: 'added', right: { no: rn++, text: t } }));
    }
  }
  return rows;
}

/** 단어·글자 단위 인라인 비교 */
export function diffInline(a: string, b: string, mode: 'word' | 'char', o: DiffOptions = {}): InlinePart[] {
  const parts = mode === 'word' ? diffWordsWithSpace(a, b, { ignoreCase: o.ignoreCase }) : diffChars(a, b, { ignoreCase: o.ignoreCase });
  return parts.map((p) => ({ value: p.value, type: p.added ? 'added' : p.removed ? 'removed' : 'same' }));
}

export function lineStats(rows: SideRow[]) {
  let added = 0;
  let removed = 0;
  let changed = 0;
  for (const r of rows) {
    if (r.type === 'added') added++;
    else if (r.type === 'removed') removed++;
    else if (r.type === 'changed') changed++;
  }
  return { added, removed, changed, same: rows.length - added - removed - changed };
}
