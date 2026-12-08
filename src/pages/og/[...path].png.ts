// 공유 미리보기 이미지 (/og/index.png, /og/pdf.png, /og/pdf/merge.png ...)
// 빌드 때 쪽마다 PNG 파일로 만들어진다. 목록은 src/og/pages.ts
import type { APIRoute, GetStaticPaths } from 'astro';
import { ogPages, type OgCardData } from '@/og/pages';
import { renderOgPng } from '@/og/render';

export const getStaticPaths = (() =>
  ogPages().map((p) => ({ params: { path: p.path }, props: { card: p.card } }))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props, site }) => {
  const png = await renderOgPng({ ...(props.card as OgCardData), host: site?.host });
  return new Response(png as BodyInit, { headers: { 'Content-Type': 'image/png' } });
};
