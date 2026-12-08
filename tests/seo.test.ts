// 검색용 문구(seo.ts)·구조화 데이터·공유 미리보기 이미지 검사
import { describe, expect, it } from 'vitest';
import { categories, readyTools, toolKey, tools } from '@/tools/registry';
import { appCategoryOf, categorySeo, getToolSeo, homeSeo, toolSeo } from '@/tools/seo';
import { site } from '@/config/site';
import { breadcrumbLd, collectionPageLd, serializeJsonLd, webApplicationLd, websiteLd } from '@/lib/structuredData';
import { ogPages } from '@/og/pages';
import { ogText, titleFontSize } from '@/og/OgCard';

const SUFFIX = ` | ${site.name}`;
/** 검색 결과 제목 폭 근사: 한글·전각 1, 나머지 0.5 (구글 PC 기준 약 30자 안팎에서 잘린다) */
const width = (s: string) => [...s].reduce((w, ch) => w + (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 1 : 0.5), 0);

const allPages = [
  { key: 'home', title: homeSeo.title, description: homeSeo.description },
  ...categories.map((c) => ({ key: c.id, title: categorySeo[c.id].title + SUFFIX, description: categorySeo[c.id].description })),
  ...readyTools.map((t) => ({ key: toolKey(t), title: getToolSeo(t).title + SUFFIX, description: getToolSeo(t).description })),
];

describe('seo 문구', () => {
  it('사용 가능한 도구마다 문구가 있고, 없는 도구의 문구는 없다', () => {
    const ready = new Set(readyTools.map(toolKey));
    for (const k of ready) expect(toolSeo[k], k).toBeDefined();
    for (const k of Object.keys(toolSeo)) expect(ready.has(k), `${k}는 registry에 ready로 없음`).toBe(true);
    // planned 도구는 페이지가 없으니 문구도 없다
    for (const t of tools.filter((x) => x.status === 'planned')) expect(toolSeo[toolKey(t)]).toBeUndefined();
  });

  it('41쪽(홈 + 분류 6 + 도구)의 제목·설명이 모두 다르다', () => {
    expect(allPages.length).toBe(1 + categories.length + readyTools.length);
    expect(new Set(allPages.map((p) => p.title)).size).toBe(allPages.length);
    expect(new Set(allPages.map((p) => p.description)).size).toBe(allPages.length);
  });

  it('설명은 70~150자', () => {
    for (const p of allPages) {
      const n = [...p.description].length;
      expect(n, `${p.key}: ${n}자`).toBeGreaterThanOrEqual(70);
      expect(n, `${p.key}: ${n}자`).toBeLessThanOrEqual(150);
    }
  });

  it('제목은 검색 결과에서 크게 잘리지 않을 길이 (폭 34 이하)', () => {
    for (const p of allPages) expect(width(p.title), `${p.key}: ${p.title}`).toBeLessThanOrEqual(34);
  });

  it('도구 제목에 화면의 도구 이름 핵심어가 들어 있다', () => {
    // 예: 'PDF 합치기 - …'. 이름에 괄호·화살표가 있으면 첫 단어만 본다
    // ('워터마크·페이지 번호'처럼 검색어를 앞에 붙인 'PDF 워터마크…'도 허용)
    for (const t of readyTools) {
      const head = t.name.split(/[\s(→↔·]/)[0];
      expect(getToolSeo(t).title.includes(head), `${toolKey(t)}: ${getToolSeo(t).title}`).toBe(true);
    }
  });

  it('applicationCategory 기본값', () => {
    expect(appCategoryOf({ category: 'dev', slug: 'json' })).toBe('DeveloperApplication');
    expect(appCategoryOf({ category: 'calc', slug: 'salary' })).toBe('FinanceApplication');
    expect(appCategoryOf({ category: 'pdf', slug: 'merge' })).toBe('UtilitiesApplication');
  });
});

describe('구조화 데이터', () => {
  const site = { name: 'Toolbox', url: 'https://toolbox.example/' };

  it('BreadcrumbList: 1부터 차례로, 절대 주소', () => {
    const ld = breadcrumbLd([
      { name: '홈', url: 'https://toolbox.example/' },
      { name: 'PDF', url: 'https://toolbox.example/pdf/' },
      { name: 'PDF 합치기', url: 'https://toolbox.example/pdf/merge/' },
    ]) as { itemListElement: { position: number; item: string; name: string }[] };
    expect(ld.itemListElement.map((x) => x.position)).toEqual([1, 2, 3]);
    expect(ld.itemListElement[2]).toMatchObject({ name: 'PDF 합치기', item: 'https://toolbox.example/pdf/merge/' });
  });

  it('WebApplication: 무료(price 0), 별점은 넣지 않는다', () => {
    const ld = webApplicationLd({ name: 'PDF 합치기', url: 'https://toolbox.example/pdf/merge/', description: 'd', applicationCategory: 'UtilitiesApplication', site });
    expect(ld).toMatchObject({ '@type': 'WebApplication', offers: { price: 0, priceCurrency: 'KRW' }, isAccessibleForFree: true });
    expect(ld).not.toHaveProperty('aggregateRating');
    expect(ld).not.toHaveProperty('image');
  });

  it('WebSite·CollectionPage', () => {
    expect(websiteLd({ name: 'Toolbox', alternateName: ['툴박스'], url: site.url, description: 'd' })).toMatchObject({ '@type': 'WebSite', alternateName: ['툴박스'] });
    const c = collectionPageLd({ name: 'PDF 도구', url: 'https://toolbox.example/pdf/', description: 'd', items: [{ name: 'a', url: 'u1' }, { name: 'b', url: 'u2' }] });
    expect(c).toMatchObject({ mainEntity: { numberOfItems: 2, itemListElement: [{ position: 1, url: 'u1' }, { position: 2, url: 'u2' }] } });
  });

  it('script 태그를 닫는 글자가 값에 있어도 이스케이프된다', () => {
    const s = serializeJsonLd({ name: '</script><b>&' });
    expect(s).not.toContain('</script>');
    expect(s).not.toMatch(/[<>&]/);
    expect(JSON.parse(s)).toEqual({ name: '</script><b>&' });
  });
});

describe('공유 미리보기 이미지', () => {
  it('홈 + 분류 + 도구마다 하나씩, 주소가 겹치지 않는다', () => {
    const pages = ogPages();
    expect(pages.length).toBe(1 + categories.length + readyTools.length);
    expect(new Set(pages.map((p) => p.path)).size).toBe(pages.length);
    expect(pages.find((p) => p.path === 'pdf/merge')?.card.badges).toContain('파일 업로드 없음');
    expect(pages.find((p) => p.path === 'text/count')?.card.badges).not.toContain('파일 업로드 없음');
  });

  it('제목 글자 크기: 짧으면 크게, 길면 줄이되 60 이상', () => {
    expect(titleFontSize('PDF 합치기')).toBe(96);
    expect(titleFontSize('사진 정보(EXIF) 지우기')).toBeLessThan(96);
    expect(titleFontSize('아주아주아주아주아주아주아주아주아주아주 긴 이름')).toBe(60);
  });

  it('카드의 모든 글자가 ToolboxKR 글꼴에 있다 (없으면 빈 네모로 그려진다)', async () => {
    const fontkit = (await import('@pdf-lib/fontkit')).default;
    const { readFileSync } = await import('node:fs');
    const font = fontkit.create(readFileSync('public/fonts/ToolboxKR-SemiBold.woff'));
    const missing = new Set<string>();
    for (const { card } of ogPages()) {
      const text = [card.eyebrow ?? '', ogText(card.title), ogText(card.description), ...card.badges, 'Toolbox', 'toolbox.bun-s.com'].join('');
      for (const ch of text) if (ch.trim() && !font.hasGlyphForCodePoint(ch.codePointAt(0)!)) missing.add(ch);
    }
    expect([...missing]).toEqual([]);
  });

  it('PNG 1200×630으로 그려진다', async () => {
    const { renderOgPng } = await import('@/og/render');
    const png = await renderOgPng({ eyebrow: 'PDF', title: 'PDF 합치기', description: '여러 PDF를 순서대로 하나로 합치기', badges: ['무료'], host: 'toolbox.example' });
    const b = Buffer.from(png);
    expect(b.subarray(1, 4).toString()).toBe('PNG');
    expect(b.readUInt32BE(16)).toBe(1200);
    expect(b.readUInt32BE(20)).toBe(630);
    // 그라데이션 배경은 장당 170KB였다. 단색 배경이면 훨씬 작다
    expect(b.length).toBeLessThan(120_000);
  }, 30_000);
});
