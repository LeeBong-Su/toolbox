// og:image PNG 생성 (빌드 시점, Node 전용). satori로 JSX → SVG, resvg로 SVG → PNG.
// 브라우저 코드에서 import하지 않는다 (fs·네이티브 모듈을 쓴다).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import type { ReactNode } from 'react';
import { OgCard, OG_HEIGHT, OG_WIDTH, type OgCardProps } from './OgCard';

// 빌드·테스트 모두 레포 루트에서 실행된다 (번들 후 import.meta.url 위치는 dist 쪽이라 쓰지 않는다)
const ROOT = process.cwd();
let assets: { font: Buffer; logo: string } | undefined;

function loadAssets() {
  if (!assets) {
    // satori는 TTF·OTF·WOFF를 읽는다 (WOFF2는 못 읽음)
    const font = readFileSync(join(ROOT, 'public/fonts/ToolboxKR-SemiBold.woff'));
    const svg = readFileSync(join(ROOT, 'public/favicon.svg'));
    assets = { font, logo: `data:image/svg+xml;base64,${svg.toString('base64')}` };
  }
  return assets;
}

export async function renderOgPng(card: Omit<OgCardProps, 'logo'>): Promise<Uint8Array> {
  const { font, logo } = loadAssets();
  const svg = await satori(OgCard({ ...card, logo }) as ReactNode, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: [{ name: 'ToolboxKR', data: font, weight: 600, style: 'normal' }],
  });
  return new Resvg(svg, { fitTo: { mode: 'width', value: OG_WIDTH } }).render().asPng();
}
