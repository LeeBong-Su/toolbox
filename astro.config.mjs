// Astro 설정
// - 정적 사이트로 빌드한다 (dist/에 HTML이 도구별로 생성됨)
// - 배포 주소가 정해지면 SITE_URL, 하위 경로에 올리면 BASE_PATH를 환경변수로 넘긴다
//   예) GitHub Pages: SITE_URL=https://leebong-su.github.io BASE_PATH=/toolbox npm run build
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: process.env.SITE_URL,
  base: process.env.BASE_PATH ?? '/',
  trailingSlash: 'ignore',
  integrations: [react()],
});
