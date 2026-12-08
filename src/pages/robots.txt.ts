// robots.txt: 모든 크롤러 허용 + sitemap 위치 안내
// SITE_URL 없이 빌드하면(로컬 미리보기) sitemap 줄을 뺀다
import type { APIRoute } from 'astro';

export const GET: APIRoute = ({ site }) => {
  const lines = ['User-agent: *', 'Allow: /'];
  if (site) {
    const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
    lines.push('', `Sitemap: ${new URL(`${base}sitemap-index.xml`, site).href}`);
  }
  return new Response(lines.join('\n') + '\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
