// 공유 미리보기 이미지 목록과 주소. 레이아웃(og:image)과 이미지 생성 엔드포인트가 같이 쓴다.
import { categories, getCategory, readyTools, type CategoryId, type Tool } from '@/tools/registry';
import { site } from '@/config/site';
import type { OgCardProps } from './OgCard';

/** base 경로를 붙이기 전의 이미지 주소 */
export const ogImagePath = {
  home: '/og/index.png',
  category: (id: CategoryId) => `/og/${id}.png`,
  tool: (t: Pick<Tool, 'category' | 'slug'>) => `/og/${t.category}/${t.slug}.png`,
};

export type OgCardData = Omit<OgCardProps, 'logo' | 'host'>;

const BASE_BADGES = ['무료', '설치 없이', '회원가입 없이'];

export function toolCard(t: Tool): OgCardData {
  return {
    eyebrow: getCategory(t.category).name,
    title: t.name,
    description: t.description,
    badges: ['무료', '설치 없이', t.fileBased ? '파일 업로드 없음' : '회원가입 없이'],
  };
}

/** getStaticPaths용: [...path].png → 카드 내용 */
export function ogPages(): { path: string; card: OgCardData }[] {
  return [
    {
      path: 'index',
      card: {
        title: site.tagline,
        description: `PDF·이미지 변환, 날짜·연봉 계산, 개발자 도구까지 ${readyTools.length}가지를 브라우저에서 바로`,
        badges: BASE_BADGES,
      },
    },
    ...categories.map((c) => ({
      path: c.id,
      card: {
        eyebrow: '도구 모음',
        title: c.name,
        description: readyTools.filter((t) => t.category === c.id).map((t) => t.name).join(' · '),
        badges: BASE_BADGES,
      },
    })),
    ...readyTools.map((t) => ({ path: `${t.category}/${t.slug}`, card: toolCard(t) })),
  ];
}
