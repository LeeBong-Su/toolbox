# Toolbox

자주 쓰는 계산기와 변환기를 한곳에 모은 유틸리티 사이트입니다.
날짜 계산, Epoch 변환, PDF 합치기·나누기, 이미지 변환, 글자 수 세기 같은 도구를 담고 있어요.

모든 처리는 **브라우저 안에서** 끝납니다. 파일을 서버로 올리지 않아서 개인정보 걱정이 없고, 정적 호스팅만으로 운영할 수 있어요.
브라우저만으로 어려운 기능(Office → PDF, PDF 압축 등)은 나중에 `server/`로 붙일 예정입니다. 자세한 계획은 [docs/ROADMAP.md](docs/ROADMAP.md)에 있어요.

## 지금 들어 있는 도구

| 분류 | 도구 | 경로 |
|---|---|---|
| 날짜·시간 | Epoch 변환기 (초·밀리·마이크로·나노초 자동 인식, 타임존, 일/월/년 경계) | `/date/epoch/` |
| | 날짜 계산기 (기간, 초~년 단위 더하기·빼기, D-day) | `/date/calculator/` |
| | 만 나이 계산기 | `/date/age/` |
| | 영업일 계산기 (한국 공휴일·대체공휴일 반영) | `/date/workdays/` |
| | cron 표현식 해석 (다음 실행 시각, 타임존) | `/date/cron/` |
| | 타임존 변환 (세계 시각, 회의 시간 맞추기, 서머타임) | `/date/timezone/` |
| | 음력 ↔ 양력 (윤달, 간지·띠, 해마다 양력 날짜) | `/date/lunar/` |
| PDF | PDF 합치기 | `/pdf/merge/` |
| | PDF 나누기 (추출, 범위별, 낱장) | `/pdf/split/` |
| | 이미지 → PDF (TIFF 포함) | `/pdf/image-to-pdf/` |
| | TIFF → PDF (여러 쪽·팩스, 해상도 유지, 무손실) | `/pdf/tiff-to-pdf/` |
| | PDF → 이미지 | `/pdf/to-image/` |
| | 워터마크·페이지 번호 (글자·로고, 한글, 회전된 쪽 대응) | `/pdf/watermark/` |
| | OCR 텍스트 추출 (이미지·스캔 PDF·캡처 붙여넣기, 한국어+영어) | `/pdf/ocr/` |
| | PDF 비밀번호 걸기·풀기 (AES-256, 인쇄·복사 제한) | `/pdf/password/` |
| 이미지 | 이미지 변환·압축 (리사이즈, WebP/JPG/PNG) | `/image/convert/` |
| | TIFF → PNG·JPG·WebP | `/image/tiff-to-image/` |
| | HEIC → JPG·PNG·WebP (아이폰 사진, 여러 장) | `/image/heic/` |
| | QR코드 만들기·읽기 (URL·Wi-Fi·연락처, PNG·SVG) | `/image/qr/` |
| | 사진 정보(EXIF) 보기·지우기 (GPS·기종·일련번호, 무손실) | `/image/exif/` |
| | 이미지 자르기·회전 (비율·증명사진, 90도 회전·뒤집기) | `/image/crop/` |
| 텍스트 | 글자 수 세기 (공백 포함·제외, 바이트) | `/text/count/` |
| | 텍스트 비교 (줄·단어·글자, 좌우 나란히) | `/text/diff/` |
| | 한영 오타 변환 (두벌식) | `/text/ko-en/` |
| 개발자 | JSON 포매터, Base64 인코딩 | `/dev/json/`, `/dev/base64/` |
| | URL 인코딩·디코딩 (UTF-8/EUC-KR, URL 분석) | `/dev/url-encode/` |
| | JWT 디코더 (만료 시각, 서명 확인) | `/dev/jwt/` |
| | 해시 생성 (MD5·SHA·HMAC, 체크섬 비교) | `/dev/hash/` |
| | SQL 포매터 (MySQL·MariaDB·Oracle 등) | `/dev/sql/` |
| | UUID 생성·분석 (v4·v7·v1·v6·v5·v3, ULID, DB별 표기) | `/dev/uuid/` |
| | IP 대역·서브넷 계산기 (CIDR·넷마스크, 범위 ↔ CIDR, 서브넷 나누기, IPv6) | `/dev/subnet/` |
| 생활 계산기 | 평 ↔ ㎡ 변환 | `/calc/area/` |
| | 대출 이자 계산기 (원리금균등·원금균등·만기일시, 거치) | `/calc/loan/` |
| | 연봉 실수령액 (2026년 4대보험·간이세액표) | `/calc/salary/` |
| | 연말정산 환급 계산기 (2026년 귀속, 단계별 계산 내역) | `/calc/year-end-tax/` |

공통 기능으로 Ctrl+K(⌘K) 도구 검색, 즐겨찾기·최근 사용(localStorage), 다크 모드가 있어요.

## 기술 스택

- [Astro](https://astro.build) 7: 도구마다 정적 HTML 페이지를 만든다 (SEO에 유리)
- React 19: 도구 UI만 island로 hydrate
- [pdf-lib](https://pdf-lib.js.org): PDF 합치기·나누기·이미지 → PDF
- [pdf.js](https://mozilla.github.io/pdf.js/) (pdfjs-dist): PDF → 이미지 렌더링
- [fflate](https://github.com/101arrowz/fflate): 여러 파일을 zip으로 묶기, PDF 이미지 Flate 압축
- [utif2](https://github.com/photopea/UTIF.js) (UTIF.js): TIFF 디코딩 (CCITT G3/G4, LZW, PackBits, Deflate, JPEG)
- [@hyunbinseo/holidays-kr](https://github.com/hyunbinseo/holidays-kr): 한국 공휴일 데이터
- `src/data/incomeTaxTable2026.ts`: 근로소득 간이세액표 (소득세법 시행령 별표 2, 2026. 2. 27. 개정). 법령 별표 PDF 값을 그대로 옮겼다. 개정되면 새 연도 파일을 추가한다
- `src/data/yearEndTax2026.ts`: 2026년 귀속 연말정산 요율·한도. 소득세법·조세특례제한법·시행령 원문(국가법령정보센터, 2026-12-08 확인)에서 옮기고 항목마다 조문·개정일을 주석으로 달았다. 국세청 '2026년 귀속 연말정산 신고안내'는 아직 나오지 않아서(보통 1월), 나오면 [docs/ROADMAP.md](docs/ROADMAP.md)의 목록대로 다시 대조한다
- [korean-lunar-calendar](https://github.com/usingsky/korean_lunar_calendar_js): 음력 ↔ 양력 (천문연구원 데이터, 1000~2050년)
- [croner](https://github.com/hexagon/croner), [cronstrue](https://github.com/bradymholt/cRonstrue): cron 다음 실행 시각, 한국어 설명
- [diff](https://github.com/kpdecker/jsdiff) (jsdiff): 텍스트 비교
- [sql-formatter](https://github.com/sql-formatter-org/sql-formatter): SQL 정리
- [spark-md5](https://github.com/satazor/js-spark-md5): MD5 (SHA 계열은 Web Crypto)
- [qrcode](https://github.com/soldair/node-qrcode), [jsQR](https://github.com/cozmo/jsQR): QR코드 만들기·읽기
- [heic-to](https://github.com/hoppergee/heic-to) (libheif, LGPL-3.0): HEIC 디코딩. 수정 없이 별도 청크(워커)로만 불러온다
- [qpdf](https://github.com/qpdf/qpdf) 12.2 (Apache-2.0) WebAssembly 빌드 [@neslinesli93/qpdf-wasm](https://github.com/neslinesli93/qpdf-wasm) (ISC): PDF 암호화·해제. 빌드 때 `public/qpdf/`로 복사해 웹 워커에서 불러온다 (`scripts/copy-qpdf-assets.mjs`)
- [exifr](https://github.com/MikeKovarik/exifr) (MIT): EXIF 태그 해석 (보기용). 지우기는 직접 구현(`src/lib/imageMeta.ts`, JPEG 세그먼트·PNG·WebP 청크 단위 무손실)
- [uuid](https://github.com/uuidjs/uuid) (MIT): UUID 생성
- [@pdf-lib/fontkit](https://github.com/Hopding/fontkit): PDF에 한글 글꼴 넣기 (쓴 글자만 서브셋)
- [tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0): OCR. 엔진(wasm)·워커·학습 데이터(`@tesseract.js-data/kor`·`eng`, tessdata_best_int, Apache-2.0)를 빌드 때 `public/ocr/`로 복사해서 CDN 없이 같은 사이트에서 받는다 (`scripts/copy-ocr-assets.mjs`)
- 글꼴 `public/fonts/ToolboxKR-SemiBold.woff`: [Pretendard](https://github.com/orioncactus/pretendard) 1.3.9 SemiBold(TTF)를 한글 11,172자·라틴·기호만 남겨 줄인 것. SIL OFL 1.1의 예약 글꼴 이름 조건에 따라 이름을 바꿨다 (`public/fonts/OFL.txt`)
- Vitest: `src/lib`의 순수 로직 테스트

PDF 라이브러리는 버튼을 누를 때 동적 import로 불러와요. 그래서 PDF 도구 페이지도 처음 열 때는 가볍습니다.

## 시작하기

Node.js 22.12 이상이 필요해요.

```bash
npm install
npm run dev        # http://localhost:4321
npm test           # 로직 단위 테스트
npm run check      # 타입 검사 (astro sync + tsc)
npm run build      # dist/에 정적 사이트 생성
npm run preview    # 빌드 결과 미리보기
npm run deploy     # Cloudflare Workers 배포 (https://toolbox.bun-s.com)
```

`dev`와 `build` 전에 `scripts/copy-pdfjs-assets.mjs`가 자동으로 돌아요. 이 스크립트는 pdf.js가 쓰는 CJK cMap, 표준 폰트, wasm을 `public/pdfjs/`로 복사합니다. 이 폴더는 git에 올리지 않아요.

## 디렉터리 구조

```
toolbox/
├── src/
│   ├── tools/registry.ts     # ★ 도구 목록 단일 소스 (홈·검색·카테고리·title이 전부 여기서 나옴)
│   ├── config/site.ts        # 사이트 이름, 설명
│   ├── layouts/
│   │   ├── BaseLayout.astro  # <head>, 헤더, 푸터, 테마 초기화
│   │   └── ToolLayout.astro  # 도구 페이지 공통 (경로, 제목, 즐겨찾기, 개인정보 안내, 관련 도구)
│   ├── components/           # 헤더, 도구 카드, Ctrl+K 검색, 즐겨찾기
│   │   └── ui/               # Dropzone, CopyButton, Segmented, FileRow 같은 공통 UI
│   ├── features/<분류>/       # 도구별 React 컴포넌트 (화면 담당)
│   ├── lib/                  # 순수 로직 (계산·변환 담당, 테스트 대상)
│   ├── pages/
│   │   ├── index.astro       # 홈
│   │   ├── [category]/       # 분류 페이지 (/date/, /pdf/ ...)
│   │   └── <분류>/<slug>.astro  # 도구 페이지 (얇은 껍데기)
│   └── styles/global.css     # CSS 변수 기반 라이트/다크 테마
├── tests/                    # Vitest (src/lib 대상), fixtures/에 압축 방식별 작은 TIFF
├── scripts/                  # pdf.js 리소스 복사, Cloudflare 배포, 옛 주소 리다이렉트
├── server/                   # (예정) 서버가 필요한 변환 기능
└── docs/ROADMAP.md           # 추가할 도구 목록과 서버 계획
```

화면(`features/`)과 로직(`lib/`)을 나눠 둔 이유가 있어요. 날짜 계산이나 페이지 범위 파싱 같은 로직은 브라우저 없이 테스트할 수 있고, 나중에 서버 쪽에서도 같은 코드를 쓸 수 있어요.

## 새 도구 추가하기

1. `src/tools/registry.ts`의 `tools`에 항목을 추가해요. 로드맵에 있던 도구라면 `status`를 `'ready'`로 바꾸면 돼요.
2. 계산 로직은 `src/lib/<이름>.ts`에 순수 함수로 쓰고 `tests/`에 테스트를 붙여요.
3. 화면은 `src/features/<분류>/<컴포넌트>.tsx`에 React로 써요. 공통 UI는 `components/ui/`에 있어요.
4. `src/pages/<분류>/<slug>.astro`를 만들어요. 기존 페이지를 복사해서 import만 바꾸면 돼요.

```astro
---
import ToolLayout from '@/layouts/ToolLayout.astro';
import MyTool from '@/features/dev/MyTool';
import { getTool } from '@/tools/registry';
---

<ToolLayout tool={getTool('dev', 'my-tool')}>
  <MyTool client:load />
</ToolLayout>
```

홈 카드, 분류 페이지, Ctrl+K 검색에는 registry 항목만 추가하면 자동으로 반영돼요.

### 구현할 때 주의할 점

- **현재 시각처럼 서버 렌더와 브라우저 값이 다른 상태는 `useEffect`에서 채워요.** Astro가 HTML을 미리 만들기 때문에 그렇지 않으면 hydration 불일치가 나요.
- **무거운 라이브러리는 이벤트 핸들러 안에서 `await import()`로 불러와요.** `pdfjs-dist`는 서버 렌더 중에 import하면 깨져요.
- **pdf.js 렌더링은 `intent: 'print'`를 써요.** 기본값(display)은 requestAnimationFrame으로 나눠 그리기 때문에, 사용자가 다른 탭으로 가면 변환이 멈춰요.
- **픽셀을 PDF에 넣을 때 PNG를 거치지 않아요.** TIFF처럼 이미 RGBA로 가진 픽셀은 `createImagePdf().addRaw()`로 바로 넣어요(흑백 1비트, 회색조 8비트). PNG로 인코딩해서 `embedPng`에 넘기면 pdf-lib가 다시 풀면서 A4 한 쪽에 0.5초 넘게 걸려요.

## 배포

Cloudflare Workers(정적 파일만)에 올라가 있어요: https://toolbox.bun-s.com/

```bash
# 토큰 권한: 계정 Workers 스크립트 편집 + bun-s.com 영역 DNS·Workers 경로 편집
export CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=...
npm run deploy   # SITE_URL=https://toolbox.bun-s.com 으로 빌드 → wrangler deploy
```

- 설정은 `wrangler.jsonc`에 있어요. `dist/`를 정적 자산으로만 올리고 Worker 스크립트는 없어서 요청 비용이 들지 않아요.
- `toolbox.bun-s.com`은 Custom Domain이라 DNS 기록과 인증서를 Cloudflare가 알아서 만들어요.
- SITE_URL을 넣고 빌드하면 canonical, `sitemap-index.xml`, `robots.txt`의 Sitemap 줄이 같이 생겨요.
- 검색 결과에 보이는 제목·설명은 `src/tools/seo.ts`에 있어요. 화면의 도구 이름·짧은 설명(registry)과 따로 관리해요.
- 도구 아래 본문(사용법·이런 점이 달라요·계산 기준·주의할 점·자주 묻는 질문)은 `src/tools/content.ts`에 있고 `ToolLayout`이 빌드 때 HTML로 그려요. 예시 숫자는 `tests/content.test.ts`가 실제 계산 함수로 다시 확인해요.
- 공유 미리보기 이미지(og:image)는 빌드 때 `src/pages/og/[...path].png.ts`가 쪽마다 만들어요(satori + resvg, 글꼴은 `public/fonts/ToolboxKR-SemiBold.woff`).
- main에 push한다고 자동으로 배포되지는 않아요.

### 옛 주소 (GitHub Pages)

처음에는 https://leebong-su.github.io/toolbox/ 에 있었어요. 지금 `gh-pages` 브랜치에는 페이지마다 새 주소로 넘기는 HTML만 있어요.

```bash
npm run build && npm run deploy:gh-pages   # dist/의 페이지 목록으로 리다이렉트 HTML을 만들어 gh-pages에 강제 push
```

도구를 새로 추가했다면 한 번 더 돌려 주세요. 목록에 없는 옛 경로는 `404.html`이 `/toolbox`를 떼고 새 도메인으로 넘겨요.

`BASE_PATH`를 주면 모든 내부 링크와 pdf.js 리소스 경로에 자동으로 붙어요 (`src/lib/base.ts`의 `withBase()`).
