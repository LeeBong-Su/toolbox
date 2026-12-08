# 로드맵

`src/tools/registry.ts`에 `status: 'planned'`로 등록된 도구가 사이트의 '준비 중' 카드로 보여요.
아래 목록과 registry를 같이 고쳐 주세요.

## 1단계: 브라우저만으로 가능한 것 (서버 불필요)

처음 계획한 항목은 모두 만들었어요. 새 아이디어가 생기면 여기에 적어 주세요.

| 분류 | 도구 | 구현 메모 |
|---|---|---|
| (비어 있음) | | |

## 2단계: 서버가 필요한 것

| 도구 | 이유 | 후보 |
|---|---|---|
| Office → PDF | Word/Excel/PPT 렌더링 엔진이 필요 | Gotenberg (LibreOffice + Chromium을 API로 감싼 Docker 이미지) |
| PDF 압축 | 이미지 재압축·폰트 정리에 Ghostscript가 필요 | Ghostscript (`-dPDFSETTINGS=/ebook`) |
| PDF → Word | 레이아웃 복원 품질 문제 | LibreOffice 또는 상용 API |
| HWP → PDF | 국내 수요가 많지만 오픈소스 지원이 약함 | hwp.js(뷰어), LibreOffice H2Orestart 확장 검토 |

자세한 서버 구성 계획은 [server/README.md](../server/README.md)에 있어요.

## 사이트 공통 개선

- [ ] 초성 검색 (Ctrl+K에서 "ㅁㄴㅇ" → 만 나이)
- [ ] 입력값을 URL 쿼리에 담아 결과 공유 (Epoch 변환기의 `?ts=`처럼 다른 도구에도 적용)
- [ ] PWA (오프라인에서도 동작)
- [x] 도구별 OG 이미지 (빌드 때 `src/og/`가 쪽마다 1200×630 PNG 생성, `/og/<분류>/<slug>.png`)
- [x] 검색용 제목·설명 (`src/tools/seo.ts`), 구조화 데이터 (WebApplication·BreadcrumbList·CollectionPage·WebSite)
- [ ] 도구별 본문: 사용법·자주 묻는 질문·주의사항 (`src/tools/content.ts`). 1차 10개 완료(PDF 합치기·나누기, HEIC→JPG, 연봉 실수령액, 만 나이, 글자 수 세기, 이미지 변환·압축, PDF→이미지, 이미지→PDF, 날짜 계산기). 나머지 도구도 같은 형식으로. 구글 FAQ 리치 결과는 2026-05-07에 없어져서 FAQPage 마크업은 넣지 않음
- [x] sitemap.xml + robots.txt (`@astrojs/sitemap`, https://toolbox.bun-s.com)
- [ ] GitHub Actions CI (test + build) + main push 시 Cloudflare 자동 배포. 지금은 `npm run deploy`로 수동 배포. fine-grained 토큰에 Workflows 권한이 있어야 workflow 파일을 push할 수 있음
- [ ] 구글 서치콘솔·네이버 서치어드바이저 등록, 방문자 분석 붙이기
