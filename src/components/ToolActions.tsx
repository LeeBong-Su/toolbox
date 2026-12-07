// 도구 페이지 우측 상단: 즐겨찾기 버튼 + 최근 사용 기록
import { useEffect, useState } from 'react';
import { getFavorites, pushRecent, toggleFavorite } from '@/lib/storage';

export default function ToolActions({ toolKey }: { toolKey: string }) {
  const [fav, setFav] = useState(false);

  useEffect(() => {
    pushRecent(toolKey);
    setFav(getFavorites().includes(toolKey));
  }, [toolKey]);

  return (
    <button type="button" className="btn btn-sm" aria-pressed={fav} onClick={() => setFav(toggleFavorite(toolKey))}>
      {fav ? '★ 즐겨찾기됨' : '☆ 즐겨찾기'}
    </button>
  );
}
