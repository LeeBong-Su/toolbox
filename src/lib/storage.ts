// 즐겨찾기·최근 사용 도구 (localStorage). 서버 없이 브라우저에만 저장된다.
const KEY_RECENT = 'toolbox.recent';
const KEY_FAV = 'toolbox.favorites';
const MAX_RECENT = 8;
export const STORAGE_EVENT = 'toolbox:storage';

function read(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function write(key: string, list: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
    window.dispatchEvent(new Event(STORAGE_EVENT));
  } catch {
    /* 사생활 보호 모드 등에서 저장 실패는 무시 */
  }
}

export const getRecent = () => read(KEY_RECENT);
export const getFavorites = () => read(KEY_FAV);

export function pushRecent(key: string) {
  write(KEY_RECENT, [key, ...getRecent().filter((k) => k !== key)].slice(0, MAX_RECENT));
}

export function toggleFavorite(key: string): boolean {
  const fav = getFavorites();
  const on = !fav.includes(key);
  write(KEY_FAV, on ? [...fav, key] : fav.filter((k) => k !== key));
  return on;
}
