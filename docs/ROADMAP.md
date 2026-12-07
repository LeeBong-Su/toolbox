# 로드맵

`src/tools/registry.ts`에 `status: 'planned'`로 등록된 도구가 사이트의 '준비 중' 카드로 보여요.
아래 목록과 registry를 같이 고쳐 주세요.

## 1단계: 브라우저만으로 가능한 것 (서버 불필요)

| 분류 | 도구 | 구현 메모 |
|---|---|---|
| 날짜 | 음력 ↔ 양력 | `korean-lunar-calendar` (천문연구원 기준, 1000~2050년) |
| 날짜 | 타임존 변환·세계 시계 | `src/lib/epoch.ts`의 `wallTimeToEpoch` 재사용 |
| 날짜 | cron 표현식 해석 | `cron-parser`로 다음 실행 시각 미리보기 |
| PDF | 워터마크·페이지 번호 | pdf-lib `drawText`. 한글은 폰트(Pretendard 서브셋)를 임베드해야 함 |
| PDF | 비밀번호 걸기/풀기 | `qpdf-wasm` 검토 (pdf-lib는 암호화 미지원) |
| PDF | OCR | `tesseract.js` + `kor` 학습 데이터 (내려받는 용량이 커서 첫 실행이 느림) |
| 이미지 | HEIC → JPG | `heic2any` (libheif wasm) |
| 이미지 | QR코드 생성·판독 | `qrcode`, 판독은 `BarcodeDetector` 또는 `jsQR` |
| 이미지 | 자르기, EXIF 제거 | canvas로 다시 그리면 EXIF는 자동으로 빠짐 |
| 텍스트 | 텍스트 비교 | `diff` (jsdiff) |
| 텍스트 | 한영 오타 변환 | 두벌식 자판 매핑 + 자모 조합 |
| 개발자 | URL 인코딩, JWT, 해시, UUID | Web Crypto API (`crypto.subtle.digest`), MD5만 별도 구현 |
| 개발자 | SQL 포매터 | `sql-formatter` (MySQL/MariaDB/Oracle 방언 지원) |
| 계산기 | 연봉 실수령액 | 4대보험 요율·간이세액표는 해마다 바뀌므로 `src/data/<연도>.json`으로 분리 |
| 계산기 | 대출 이자 | 원리금균등·원금균등·만기일시 상환표 |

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
- [ ] 도구별 OG 이미지
- [ ] sitemap.xml (`@astrojs/sitemap`, SITE_URL 확정 후)
- [ ] GitHub Actions CI (test + build) + main push 시 Pages 자동 배포. 지금은 `npm run deploy`로 수동 배포. fine-grained 토큰에 Workflows 권한이 있어야 workflow 파일을 push할 수 있음
