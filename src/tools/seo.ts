// 검색 결과·공유 미리보기용 문구 (<title>, meta description, og:*).
// 화면에 보이는 도구 이름(h1)과 짧은 설명은 registry.ts가 단일 소스이고, 여기는 검색엔진용 문구만 둔다.
//
// - 이 파일은 Astro 레이아웃(빌드 시점)에서만 import한다. React 컴포넌트에서 import하면
//   문구 전체가 브라우저 JS 번들에 들어간다.
// - 새 도구를 추가하면 toolSeo에도 항목을 넣는다. 빠지면 tests/seo.test.ts가 실패한다.
// - 제목: 핵심 검색어를 앞에 두고 ' | Toolbox'가 붙는다. 설명: 70~150자, 실제로 되는 기능만 쓴다.

import { readyTools, type CategoryId, type Tool } from './registry';

export interface SeoMeta {
  /** <title> 앞부분 (뒤에 ' | Toolbox'가 붙는다. 홈은 그대로 쓴다) */
  title: string;
  /** meta description, og:description */
  description: string;
}

/** schema.org applicationCategory (구글이 받는 값 중에서 고른다) */
export type AppCategory = 'UtilitiesApplication' | 'DeveloperApplication' | 'FinanceApplication' | 'MultimediaApplication';

export interface ToolSeo extends SeoMeta {
  appCategory?: AppCategory;
}

const FILE_NOTE = '파일은 서버로 올리지 않고 브라우저에서만 처리해요.';

export const homeSeo: SeoMeta = {
  title: 'Toolbox - 무료 온라인 도구 모음 (PDF·이미지 변환, 계산기)',
  description: `PDF 합치기·나누기, HEIC→JPG 변환, 연봉 실수령액, 만 나이, 글자 수 세기 등 자주 쓰는 도구 ${readyTools.length}가지를 무료로 써요. 설치·회원가입 없이 바로 쓰고, ${FILE_NOTE}`,
};

export const categorySeo: Record<CategoryId, SeoMeta> = {
  date: {
    title: '날짜·시간 계산기 모음 - 만 나이, D-day, 영업일',
    description: '만 나이, D-day와 두 날짜 사이 기간, 공휴일을 뺀 영업일, 음력↔양력, 타임존, Epoch 타임스탬프, cron 표현식까지 날짜·시간 계산을 무료로 바로 해요. 설치·회원가입이 필요 없어요.',
  },
  pdf: {
    title: 'PDF 도구 모음 - 무료 PDF 합치기·나누기·변환',
    description: 'PDF 합치기·나누기, 페이지 회전·순서 정리, PDF↔이미지 변환, TIFF→PDF, OCR 텍스트 추출, 비밀번호 걸기·풀기, 워터마크까지 무료로 써요. 파일을 서버에 올리지 않고 브라우저 안에서 처리해서 회사 문서도 안심하고 쓸 수 있어요.',
  },
  image: {
    title: '이미지 도구 모음 - HEIC→JPG, 이미지 변환·압축',
    description: '아이폰 HEIC→JPG, 이미지 크기 조절·압축·WebP 변환, 자르기·회전, TIFF 변환, 사진 위치정보(EXIF) 지우기, QR코드 만들기를 무료로 써요. 사진은 서버로 보내지 않고 브라우저에서 처리해요.',
  },
  text: {
    title: '텍스트 도구 - 글자 수 세기, 텍스트 비교, 한영 변환',
    description: '자소서 글자 수(공백 포함·제외, 바이트) 세기, PDF에서 복사한 글 줄바꿈·공백 정리, 두 글의 차이 비교, 한/영 전환을 잊고 친 글 되돌리기를 무료로 바로 해요. 입력한 글은 서버로 보내지 않아요.',
  },
  dev: {
    title: '개발자 도구 모음 - JSON·SQL 포매터, IP 서브넷, JWT',
    description: 'JSON 정리, SQL 포매터, CSV를 INSERT 문으로, 깨진 한글 복구, 서브넷 계산, Base64·URL 인코딩, JWT 디코더, 정규식 테스터, UUID를 무료로 써요. 입력값을 서버로 보내지 않아 운영 토큰이나 쿼리를 붙여 넣어도 밖으로 나가지 않아요.',
  },
  calc: {
    title: '생활 계산기 - 연말정산 환급, 연봉 실수령액, 대출 이자',
    description: '2026년 귀속 연말정산 예상 환급액, 연봉 실수령액, 퇴직금과 퇴직소득세, 원리금균등·원금균등·만기일시 대출 이자 상환표, 평↔㎡ 변환을 무료로 바로 계산해요. 회원가입 없이 쓸 수 있어요.',
  },
};

/** 키: 'category/slug' (registry의 toolKey) */
export const toolSeo: Record<string, ToolSeo> = {
  // ── 날짜·시간 ──────────────────────────────
  'date/epoch': {
    title: 'Epoch 변환기 - Unix 타임스탬프 ↔ 날짜 변환',
    description: 'Unix 타임스탬프(Epoch)를 날짜로, 날짜를 타임스탬프로 바꿔요. 초·밀리초·마이크로초·나노초를 자릿수로 자동 인식하고 KST·UTC·ISO 8601과 원하는 타임존으로 보여 줘요. 무료이고 설치 없이 바로 써요.',
    appCategory: 'DeveloperApplication',
  },
  'date/calculator': {
    title: '날짜 계산기 - D-day, 날짜 사이 일수, 날짜 더하기',
    description: '두 날짜 사이가 며칠인지, 오늘부터 100일 뒤가 언제인지 바로 계산해요. 초·분·시간·일·주·개월·년 단위로 더하고 빼며, 말일 보정과 첫날을 1일로 세는 옵션(근속·기념일)도 있어요. 무료로 써요.',
  },
  'date/age': {
    title: '만 나이 계산기 - 만 나이·연 나이·다음 생일·띠',
    description: '생년월일을 넣으면 만 나이, 연 나이, 다음 생일까지 남은 날, 띠를 바로 알려 줘요. 기준일을 바꿔서 특정 날짜의 나이도 볼 수 있어요. 2023년 6월부터 법·행정 나이는 만 나이로 통일됐어요.',
  },
  'date/workdays': {
    title: '영업일 계산기 - 공휴일·대체공휴일 빼고 근무일 계산',
    description: '두 날짜 사이 영업일 수와 N영업일 뒤 날짜를 한국 공휴일·대체공휴일·선거일을 빼고 계산해요. 우주항공청 월력요항 기반 공휴일 데이터를 써서 납기·처리 기한 계산에 좋아요. 무료로 바로 써요.',
  },
  'date/lunar': {
    title: '음력 양력 변환기 - 음력 생일·제사 날짜 계산',
    description: '음력 생일·제삿날이 해마다 양력으로 언제인지 한 번에 보여 줘요. 양력↔음력 변환, 윤달, 간지(육십갑자), 띠도 확인할 수 있어요. 한국천문연구원 음력 데이터 기준으로 1000~2050년을 지원해요.',
  },
  'date/timezone': {
    title: '타임존 변환기 - 세계 시각 비교, 해외 회의 시간 맞추기',
    description: '서울·뉴욕·런던 등 여러 도시의 시각과 시차를 한 화면에서 비교해요. 미국·유럽 서머타임을 날짜에 맞춰 자동 반영하고, 모든 도시의 근무 시간이 겹치는 회의 시간을 표로 찾아 줘요. 무료로 써요.',
  },
  'date/cron': {
    title: 'cron 표현식 해석기 - crontab 풀이, 다음 실행 시각',
    description: 'cron 표현식을 한국어로 풀어 주고 다음 실행 시각을 타임존별로 계산해요. 리눅스 crontab 5필드와 Spring·Quartz 6필드, L·#·@daily 같은 확장 문법도 읽어요. 설치 없이 무료로 써요.',
    appCategory: 'DeveloperApplication',
  },

  // ── PDF ────────────────────────────────────
  'pdf/merge': {
    title: 'PDF 합치기 - 무료 온라인 PDF 병합, 설치 없이',
    description: `여러 PDF 파일을 원하는 순서대로 하나로 합쳐요. 끌어다 놓아 한 번에 올리고 순서 바꾸기·이름순 정렬도 돼요. 설치·회원가입 없이 무료이고, ${FILE_NOTE}`,
  },
  'pdf/split': {
    title: 'PDF 나누기 - 무료 PDF 페이지 추출·분할',
    description: `PDF에서 원하는 페이지만 뽑아 새 PDF로 만들거나, 범위별·한 장씩 나눠 zip으로 받아요. '1-3, 5, 8-'처럼 범위를 적으면 돼요. 무료이고 설치 없이 쓰며, ${FILE_NOTE}`,
  },
  'pdf/organize': {
    title: 'PDF 페이지 정리 - PDF 회전·쪽 삭제·순서 바꾸기',
    description: `PDF 쪽을 미리보기로 보면서 90°·180° 돌리고, 지우고, 끌어다 놓아 순서를 바꿔요. 여러 PDF의 쪽을 섞거나 짝수 번째 쪽만 골라 돌릴 수도 있어요. 무료이고, ${FILE_NOTE}`,
  },
  'pdf/image-to-pdf': {
    title: '이미지 PDF 변환 - JPG·PNG 사진을 PDF로',
    description: `JPG·PNG·WebP·TIFF 사진 여러 장을 PDF 한 파일로 만들어요. 한 장이 한 페이지가 되고, A4에 맞추기·이미지 크기 그대로 중에서 고를 수 있어요. 무료이고 설치 없이 쓰며, ${FILE_NOTE}`,
  },
  'pdf/tiff-to-pdf': {
    title: 'TIFF PDF 변환 - 여러 쪽 TIFF·팩스·스캔을 PDF로',
    description: `여러 쪽짜리 TIFF, 팩스(CCITT G3/G4), 스캔 파일을 해상도 그대로 PDF로 바꿔요. 가로·세로 해상도가 다른 팩스(204×98dpi)도 비율을 바로잡아요. 무료이고, ${FILE_NOTE}`,
  },
  'pdf/to-image': {
    title: 'PDF 이미지 변환 - PDF를 JPG·PNG로 저장',
    description: `PDF 페이지를 PNG·JPG 이미지로 저장해요. 72·144·216dpi 화질과 페이지 범위를 고를 수 있고, 여러 쪽은 zip으로 한 번에 받아요. 설치·회원가입 없이 무료이고, ${FILE_NOTE}`,
  },
  'pdf/ocr': {
    title: 'OCR 텍스트 추출 - 이미지·스캔 PDF 글자 인식',
    description: '스캔한 PDF, 사진, 화면 캡처에서 한글·영문 글자를 뽑아 복사하거나 txt로 저장해요. Tesseract OCR을 브라우저 안에서 돌려서 파일을 어디에도 올리지 않아요. 무료이고, 불확실한 단어는 따로 표시해 줘요.',
  },
  'pdf/password': {
    title: 'PDF 비밀번호 걸기·풀기 - PDF 암호 설정·해제',
    description: 'PDF에 AES-256 열기 비밀번호를 걸거나 인쇄·복사를 제한하고, 비밀번호를 아는 PDF는 암호를 풀어 저장해요. qpdf를 브라우저 안에서 돌려서 파일과 비밀번호가 서버로 가지 않아요. 무료로 써요.',
    appCategory: 'UtilitiesApplication',
  },
  'pdf/watermark': {
    title: 'PDF 워터마크·페이지 번호 넣기 (한글 지원)',
    description: `PDF 모든 쪽에 '대외비' 같은 글자나 회사 로고 워터마크를 넣고 쪽 번호를 매겨요. 한글 글꼴을 지원하고, 넣은 글자는 검색·복사가 돼요. 무료이고, ${FILE_NOTE}`,
  },

  // ── 이미지 ─────────────────────────────────
  'image/convert': {
    title: '이미지 변환·압축 - JPG·PNG·WebP 변환, 용량 줄이기',
    description: '사진의 크기를 줄이고 화질을 조절해 용량을 압축하거나 JPG·PNG·WebP로 바꿔요. 여러 장을 한 번에 처리해 zip으로 받고, 변환하면서 GPS 같은 EXIF 정보는 지워져요. 무료이고 사진은 서버로 보내지 않아요.',
    appCategory: 'MultimediaApplication',
  },
  'image/tiff-to-image': {
    title: 'TIFF JPG 변환 - TIFF를 PNG·JPG·WebP로',
    description: `TIFF 파일의 각 쪽을 PNG·JPG·WebP 이미지로 바꿔요. 크롬·엣지에서 안 열리는 팩스(CCITT G3/G4)·LZW·JPEG 압축 TIFF도 읽고, 여러 쪽 TIFF는 쪽마다 저장해요. 무료이고, ${FILE_NOTE}`,
    appCategory: 'MultimediaApplication',
  },
  'image/heic': {
    title: 'HEIC JPG 변환 - 아이폰 사진 무료 변환, 여러 장 한 번에',
    description: '아이폰 사진(HEIC)을 JPG·PNG·WebP로 바꿔요. 여러 장을 한 번에 변환해 zip으로 받고, 사진 방향은 그대로 유지돼요. 설치·회원가입 없이 무료이고, 사진은 서버로 올리지 않고 브라우저 안에서 변환해요.',
    appCategory: 'MultimediaApplication',
  },
  'image/crop': {
    title: '이미지 자르기·회전 - 증명사진·여권사진 크기 맞추기',
    description: '사진을 원하는 비율로 자르고 90도 회전, 좌우·상하 뒤집기를 해요. 여권·증명사진(3.5×4.5cm), 반명함(3×4cm) 비율과 300dpi 추천 픽셀 크기를 바로 고를 수 있어요. 무료이고 사진은 서버로 보내지 않아요.',
    appCategory: 'MultimediaApplication',
  },
  'image/exif': {
    title: '사진 EXIF 보기·지우기 - GPS 위치정보 삭제',
    description: '사진에 담긴 촬영 위치(GPS), 기종, 촬영 시각을 확인하고 화질 손실 없이 지워요. 중고 거래·블로그에 사진을 올리기 전에 집 위치가 새지 않게 할 수 있어요. 무료이고 사진은 서버로 올리지 않아요.',
    appCategory: 'MultimediaApplication',
  },
  'image/qr': {
    title: 'QR코드 만들기·읽기 - URL·와이파이 QR 무료 생성',
    description: 'URL·Wi-Fi·연락처(vCard) QR코드를 무료로 만들어 PNG·SVG로 받고, 이미지 속 QR코드도 읽어요. Wi-Fi QR은 휴대폰 카메라로 찍으면 비밀번호 입력 없이 바로 연결돼요. 회원가입 없이 바로 써요.',
  },

  // ── 텍스트 ─────────────────────────────────
  'text/count': {
    title: '글자 수 세기 - 자소서 공백 포함·제외 글자수, 바이트',
    description: '자기소개서·리포트 글자 수를 공백 포함·제외로 세고, 바이트(UTF-8·완성형)도 함께 보여 줘요. 목표 글자 수를 넣으면 몇 자 남았는지 바로 알려 줘요. 무료이고 입력한 글은 서버로 보내지 않아요.',
  },
  'text/clean': {
    title: '텍스트 정리 - 줄바꿈 제거·공백·중복 줄 정리',
    description: 'PDF에서 복사해 중간중간 끊긴 줄을 문단으로 잇고, 공백·빈 줄·중복 줄을 지우고 가나다순으로 정렬해요. 찾아 바꾸기(정규식)와 엑셀 열을 SQL IN 목록으로 바꾸기도 돼요. 글은 서버로 보내지 않아요.',
  },
  'text/diff': {
    title: '텍스트 비교 - 두 글 차이 찾기 (줄·단어·글자 단위)',
    description: '두 글이나 설정 파일, 코드의 차이를 좌우로 나란히 비교해요. 줄·단어·글자 단위로 바뀐 곳을 강조하고, 공백 차이를 무시하는 옵션도 있어요. 무료이고 입력한 글은 서버로 보내지 않아요.',
  },
  'text/ko-en': {
    title: '한영 오타 변환기 - 한/영 전환 잊고 친 글 되돌리기',
    description: '한/영 전환을 깜빡하고 친 글을 두벌식 자판 기준으로 되돌려요. dkssud → 안녕, ㅗ디ㅣㅐ → hello처럼 방향을 자동으로 판단하고, Caps Lock이 켜진 채 친 글도 고쳐요. 무료로 바로 써요.',
  },

  // ── 개발자 ─────────────────────────────────
  'dev/json': {
    title: 'JSON 포매터 - JSON 정리·검증·압축 (온라인)',
    description: 'JSON을 보기 좋게 정리하거나 한 줄로 압축하고, 문법 오류는 몇 번째 줄·칸인지 알려 줘요. 키 정렬도 돼요. 입력한 JSON은 서버로 보내지 않고 브라우저에서만 처리해서 운영 데이터도 붙여 넣을 수 있어요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/base64': {
    title: 'Base64 인코딩·디코딩 - 한글 UTF-8, URL-safe',
    description: '문자열을 Base64로 인코딩하거나 Base64를 원문으로 디코딩해요. 한글은 UTF-8로 처리하고, URL-safe 방식과 패딩 제거도 지원해요. 무료이고 입력값은 서버로 보내지 않아요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/url-encode': {
    title: 'URL 인코딩·디코딩 - 퍼센트 인코딩, EUC-KR 지원',
    description: 'URL 퍼센트 인코딩·디코딩을 값·전체 URL·폼 방식으로 해요. UTF-8로 안 풀리는 옛 사이트 주소는 EUC-KR로 풀고, 완성된 URL은 쿼리 파라미터를 표로 정리해 보여 줘요. 무료로 바로 써요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/jwt': {
    title: 'JWT 디코더 - 토큰 헤더·페이로드·만료 시각 확인',
    description: 'JWT 토큰의 헤더·페이로드를 풀어 보고 만료 시각(exp)을 한국 시각으로 보여 줘요. HS·RS·PS·ES 서명도 확인할 수 있어요. 토큰과 키는 서버로 보내지 않고 브라우저 Web Crypto로만 처리해요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/hash': {
    title: '해시 생성기 - MD5·SHA-256 해시, 파일 체크섬 비교',
    description: '텍스트와 파일의 MD5·SHA-1·SHA-256·SHA-384·SHA-512 해시와 HMAC을 계산해요. 배포 페이지에 적힌 체크섬을 붙여 넣으면 어느 알고리즘과 맞는지 알려 줘요. 무료이고 파일은 업로드되지 않아요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/uuid': {
    title: 'UUID 생성기 - UUID v4·v7, ULID 생성·분석',
    description: 'UUID v4·v7·v1·v5와 ULID를 여러 개 한 번에 만들고, 붙여 넣은 UUID의 버전과 안에 든 시각, MySQL·Oracle·SQL Server용 표기를 보여 줘요. 브라우저의 암호학적 난수(crypto)로 만들어요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/radix': {
    title: '진법 변환기 (2진수·8진수·16진수·10진수, 2의 보수)',
    description: '2·8·10·16진수와 2~36진수를 한 번에 바꿔요. 0x·0b·X\'…\' 표기를 알아서 읽고, 8~64비트 2의 보수와 켜진 비트, MySQL CONV·PostgreSQL to_hex·Oracle TO_CHAR 변환 SQL까지 보여 줘요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/chmod': {
    title: 'chmod 계산기 (755·644·rwx 변환, umask)',
    description: '리눅스 파일 권한을 8진수(755)·rwx(rwxr-xr-x)·체크박스로 서로 바꿔요. setuid·setgid·sticky, g+w 같은 chmod 기호 모드를 적용한 결과, umask로 새 파일·디렉터리가 받는 권한까지 GNU chmod 규칙대로 계산해요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/password': {
    title: '비밀번호 생성기 (DB·접속 URL에 안전한 기호)',
    description: '브라우저의 암호학적 난수로 비밀번호를 만들어요. 길이·글자 종류·기호 세트를 고르고, MySQL validate_password 통과 여부와 Oracle·접속 URL·my.cnf에 그대로 쓸 수 있는지 알려 줘요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/unicode-escape': {
    title: '유니코드 이스케이프 변환 (\\uXXXX·HTML·SQL)',
    description: '한글·이모지를 \\uAC00, \\u{1F600}, &#xAC00;, CSS, UTF-8 바이트와 PostgreSQL U&·Oracle UNISTR·SQL Server NCHAR·MySQL X 리터럴로 바꾸고, 섞여 있는 이스케이프를 한 번에 풀어요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/yaml-json': {
    title: 'YAML ↔ JSON 변환기 (YAML 1.1·1.2 차이 검사)',
    description: 'YAML을 JSON으로, JSON을 YAML로 바꿔요. 오류는 줄·칸과 함께 알려 주고, yes·no·on·0755처럼 YAML 1.1과 1.2에서 다르게 읽히는 값을 짚어 줘요. 큰 정수도 자릿수 그대로 남겨요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/regex': {
    title: '정규식 테스터 · SQL REGEXP로 옮기기',
    description: '정규식 매치와 캡처 그룹, 치환 결과를 입력하는 대로 보여 줘요. 테스트한 패턴을 MySQL·MariaDB·PostgreSQL·Oracle WHERE 조건으로 옮기고, DB마다 안 되는 문법을 짚어 줘요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/csv-sql': {
    title: 'CSV·엑셀 → SQL INSERT 문 변환 (MySQL·Oracle 등)',
    description: 'CSV 파일이나 엑셀에서 복사한 표를 INSERT 문으로 바꿔요. MySQL·PostgreSQL·Oracle·SQL Server·SQLite 문법에 맞춰 따옴표·날짜·NULL을 처리하고 CREATE TABLE도 만들어요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/charset': {
    title: '깨진 한글 복구·문자 인코딩 검사 (UTF-8·EUC-KR)',
    description: 'ì•ˆë…•·¾È³ç처럼 깨진 한글을 원래 글자로 되살리고, 글자마다 UTF-8·EUC-KR 바이트를 보여 줘요. MySQL utf8mb3에 못 넣는 4바이트 글자, 보이지 않는 문자, 자모가 나뉜 한글도 찾아요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/subnet': {
    title: 'IP 서브넷 계산기 - CIDR·넷마스크·IP 대역 변환',
    description: 'CIDR이나 IP·넷마스크를 넣으면 네트워크·브로드캐스트 주소, 사용 가능한 IP 범위와 개수를 보여 줘요. 시작~끝 범위를 CIDR로 바꾸고, 대역 합치기와 서브넷 나누기, IPv6도 돼요. 입력값은 서버로 보내지 않아요.',
    appCategory: 'DeveloperApplication',
  },
  'dev/sql': {
    title: 'SQL 포매터 - MySQL·Oracle·PostgreSQL 쿼리 정리',
    description: '한 줄로 뽑힌 SQL을 읽기 좋게 줄 바꿈·들여쓰기해요. MySQL·MariaDB·Oracle·PostgreSQL·SQL Server·SQLite 방언을 고를 수 있고, 한 줄 압축도 돼요. 쿼리는 서버로 보내지 않고 브라우저에서만 처리해요.',
    appCategory: 'DeveloperApplication',
  },

  // ── 생활 계산기 ─────────────────────────────
  'calc/area': {
    title: '평수 계산기 - 평 ↔ ㎡(제곱미터) 변환',
    description: '평을 제곱미터(㎡)로, ㎡를 평으로 바로 바꿔요. 1평은 약 3.3058㎡예요. 59㎡·84㎡처럼 많이 찾는 아파트 전용면적이 몇 평인지도 한눈에 보여 줘요. 무료로 바로 계산해요.',
  },
  'calc/salary': {
    title: '연봉 실수령액 계산기 - 2026년 4대보험·세금 반영',
    description: '연봉을 넣으면 2026년 4대보험 요율과 국세청 간이세액표로 월 실수령액을 계산해요. 비과세 식대와 부양가족·자녀 수를 반영하고, 연봉별 실수령액 표도 보여 줘요. 무료로 회원가입 없이 써요.',
    appCategory: 'FinanceApplication',
  },
  'calc/year-end-tax': {
    title: '연말정산 환급 계산기 - 2026년 귀속 예상 환급액',
    description: '2026년 귀속 연말정산의 예상 환급액과 추가 납부액을 계산해요. 신용카드·의료비·교육비·월세·연금저축·기부금 공제를 넣으면 결정세액과 단계별 계산 내역을 보여 주고, 입력값은 서버로 보내지 않아요.',
    appCategory: 'FinanceApplication',
  },
  'calc/severance': {
    title: '퇴직금 계산기 - 평균임금·퇴직소득세·세후 금액',
    description: '입사일·마지막 근무일과 3개월 임금으로 법정 퇴직금을 고용노동부 계산기와 같은 방식으로 계산해요. 상여금·연차수당 3/12, 통상임금 비교, 퇴직소득세·지방소득세와 세후 금액까지 단계별로 보여 줘요.',
  },
  'calc/loan': {
    title: '대출 이자 계산기 - 원리금균등·원금균등 상환표',
    description: '대출 금액·금리·기간을 넣으면 원리금균등·원금균등·만기일시 상환 방식별 월 상환액과 총이자, 회차별 상환표를 보여 줘요. 거치기간도 넣을 수 있고 상환표는 CSV로 받아요. 무료로 계산해요.',
    appCategory: 'FinanceApplication',
  },
};

export function getToolSeo(tool: Pick<Tool, 'category' | 'slug'>): ToolSeo {
  const s = toolSeo[`${tool.category}/${tool.slug}`];
  if (!s) throw new Error(`seo 문구 없음: ${tool.category}/${tool.slug} (src/tools/seo.ts에 추가)`);
  return s;
}

/** 분류별 기본 applicationCategory (도구에 appCategory가 없을 때) */
export function appCategoryOf(tool: Pick<Tool, 'category' | 'slug'>): AppCategory {
  const s = toolSeo[`${tool.category}/${tool.slug}`];
  if (s?.appCategory) return s.appCategory;
  return tool.category === 'dev' ? 'DeveloperApplication' : 'UtilitiesApplication';
}
