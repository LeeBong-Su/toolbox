// Ctrl+K(⌘K) 또는 / 로 여는 도구 검색 창
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SearchItem {
  key: string;
  name: string;
  description: string;
  keywords: string[];
  category: string;
  href: string;
}

const isTypingTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

export default function CommandPalette({ items }: { items: SearchItem[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [isMac, setIsMac] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === '/' && !isTypingTarget(e.target)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) {
      setQ('');
      setSel(0);
    }
  }, [open]);

  // 이름 앞부분 일치 > 이름 포함 > 설명·키워드 포함 순으로 정렬
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    const terms = s.split(/\s+/);
    return items
      .map((it) => {
        const hay = [it.name, it.description, it.category, ...it.keywords].join(' ').toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return null;
        const name = it.name.toLowerCase();
        return { it, score: name.startsWith(s) ? 0 : name.includes(s) ? 1 : 2 };
      })
      .filter((x): x is { it: SearchItem; score: number } => x !== null)
      .sort((a, b) => a.score - b.score)
      .map((x) => x.it);
  }, [q, items]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && results[sel]) {
      window.location.href = results[sel].href;
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <>
      <button type="button" className="btn palette-trigger" onClick={() => setOpen(true)} aria-label="도구 검색">
        <span>🔍 <span className="label-text">도구 검색</span></span>
        <kbd>{isMac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      {/* 헤더에 backdrop-filter가 있어 fixed 요소가 헤더 안에 갇히므로 body로 portal */}
      {open && createPortal(
        <div className="palette-backdrop" onMouseDown={() => setOpen(false)}>
          <div className="palette" role="dialog" aria-label="도구 검색" onMouseDown={(e) => e.stopPropagation()}>
            <input
              ref={inputRef}
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onInputKey}
              placeholder="무엇을 찾나요? (예: pdf, 나이, epoch)"
              aria-label="검색어"
            />
            <ul ref={listRef} role="listbox">
              {results.length === 0 && <li className="empty">검색 결과가 없어요</li>}
              {results.map((it, i) => (
                <li key={it.key} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)}>
                  <a href={it.href}>
                    <span className="cat">{it.category}</span>
                    <span>
                      <strong>{it.name}</strong>
                      <div className="pdesc">{it.description}</div>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
