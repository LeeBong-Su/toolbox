// 홈 화면: 즐겨찾기·최근 사용 도구 (localStorage 기반이라 클라이언트에서만 그린다)
import { useEffect, useState } from 'react';
import { getFavorites, getRecent, STORAGE_EVENT } from '@/lib/storage';
import type { SearchItem } from './CommandPalette';

export default function HomeShortcuts({ items }: { items: SearchItem[] }) {
  const [fav, setFav] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    const load = () => {
      setFav(getFavorites());
      setRecent(getRecent());
    };
    load();
    window.addEventListener(STORAGE_EVENT, load);
    return () => window.removeEventListener(STORAGE_EVENT, load);
  }, []);

  const byKey = new Map(items.map((i) => [i.key, i]));
  const section = (title: string, keys: string[]) => {
    const list = keys.map((k) => byKey.get(k)).filter((x): x is SearchItem => !!x);
    if (list.length === 0) return null;
    return (
      <>
        <h2 className="section-title">{title}</h2>
        <div className="tool-grid">
          {list.map((t) => (
            <a key={t.key} className="tool-card" href={t.href}>
              <span className="name">{t.name}</span>
              <span className="desc">{t.description}</span>
            </a>
          ))}
        </div>
      </>
    );
  };

  return (
    <>
      {section('⭐ 즐겨찾기', fav)}
      {section('🕘 최근 사용', recent.filter((k) => !fav.includes(k)).slice(0, 4))}
    </>
  );
}
