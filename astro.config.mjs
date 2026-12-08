// Astro 설정
// - 정적 사이트로 빌드한다 (dist/에 HTML이 도구별로 생성됨)
// - 배포 주소는 SITE_URL, 하위 경로에 올릴 때만 BASE_PATH를 환경변수로 넘긴다
//   예) Cloudflare: SITE_URL=https://toolbox.bun-s.com npm run build   (scripts/deploy-cloudflare.sh)
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';

// 배포 주소 기본값. Cloudflare Workers Builds에 변수를 안 넣어도 canonical·sitemap이 빠지지 않게 한다
// (다른 주소로 빌드할 때만 SITE_URL로 덮어쓴다)
const site = process.env.SITE_URL ?? 'https://toolbox.bun-s.com';

export default defineConfig({
  site,
  base: process.env.BASE_PATH ?? '/',
  trailingSlash: 'ignore',
  integrations: [
    react(),
    ...(site ? [sitemap({ filter: (page) => !page.includes('/404') })] : []),
  ],
});
