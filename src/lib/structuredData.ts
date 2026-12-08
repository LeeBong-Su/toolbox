// 검색엔진용 구조화 데이터(JSON-LD, schema.org). DOM 없는 순수 함수라 테스트로 확인한다.
// - 주소는 모두 절대 URL로 받는다 (구글은 상대 주소를 페이지 기준으로 풀지만, 네이버 등은 보장이 없다)
// - 별점(aggregateRating)·리뷰는 넣지 않는다. 실제 평가 데이터 없이 넣으면 구글 정책 위반이다.
//   그래서 WebApplication은 '소프트웨어 앱' 리치 결과 대상이 아니고, 페이지 성격을 알려 주는 용도다.
// - FAQPage는 구글이 2026-05-07부터 리치 결과를 보여 주지 않아서 넣지 않는다.

export type JsonLd = Record<string, unknown>;

export interface Crumb {
  name: string;
  url: string;
}

/** 경로 표시 (홈 › PDF › PDF 합치기). 마지막 항목도 url을 넣는다 (구글은 생략 가능, 넣어도 무방) */
export function breadcrumbLd(crumbs: Crumb[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: c.url,
    })),
  };
}

export interface WebAppInput {
  name: string;
  url: string;
  description: string;
  applicationCategory: string;
  image?: string;
  /** 사이트 이름·주소 (isPartOf) */
  site: { name: string; url: string };
}

/** 브라우저에서 바로 쓰는 무료 웹 도구 */
export function webApplicationLd(a: WebAppInput): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: a.name,
    url: a.url,
    description: a.description,
    applicationCategory: a.applicationCategory,
    operatingSystem: 'Windows, macOS, Linux, Android, iOS',
    browserRequirements: 'JavaScript를 켠 최신 웹 브라우저',
    inLanguage: 'ko-KR',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'KRW' },
    ...(a.image ? { image: a.image } : {}),
    isPartOf: { '@type': 'WebSite', name: a.site.name, url: a.site.url },
  };
}

/** 홈: 사이트 이름 (구글 검색 결과의 사이트 이름 표시에 쓰인다) */
export function websiteLd(a: { name: string; alternateName?: string[]; url: string; description: string }): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: a.name,
    ...(a.alternateName?.length ? { alternateName: a.alternateName } : {}),
    url: a.url,
    description: a.description,
    inLanguage: 'ko-KR',
  };
}

/** 분류 페이지: 도구 목록 */
export function collectionPageLd(a: { name: string; url: string; description: string; items: Crumb[] }): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: a.name,
    url: a.url,
    description: a.description,
    inLanguage: 'ko-KR',
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: a.items.length,
      itemListElement: a.items.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, url: t.url })),
    },
  };
}

/**
 * <script type="application/ld+json"> 안에 넣을 문자열.
 * 값에 '</script>'가 들어가도 태그가 닫히지 않게 <, >, &를 유니코드 이스케이프한다 (JSON으로는 같은 값).
 */
export function serializeJsonLd(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}
