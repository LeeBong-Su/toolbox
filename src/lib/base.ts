// 배포 하위 경로(BASE_PATH)를 붙인 URL을 만든다.
// registry와 분리해 둔 이유: pdfRender 같은 무거운 청크에 도구 목록 전체가 딸려 들어가지 않게.

/** '/date/epoch/' → '/toolbox/date/epoch/' (BASE_PATH가 없으면 그대로) */
export function withBase(path: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}
