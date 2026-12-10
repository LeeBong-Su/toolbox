// 도구 목록의 단일 소스.
// 홈 화면, 카테고리 페이지, Ctrl+K 검색, 공유 미리보기 이미지(src/og)가 전부 여기서 나온다.
// 검색 결과에 보이는 <title>·meta description은 src/tools/seo.ts에 따로 둔다 (브라우저 번들에 안 들어가게).
// 새 도구 추가 순서:
//   1) 아래 tools 배열에 항목 추가 (status: 'ready')
//   2) src/features/<카테고리>/에 React 컴포넌트 작성
//   3) src/pages/<카테고리>/<slug>.astro 페이지 생성 (기존 페이지 복사)
//   4) src/tools/seo.ts의 toolSeo에 검색용 제목·설명 추가 (빠지면 tests/seo.test.ts가 실패)

import { withBase } from '@/lib/base';

export type CategoryId = 'date' | 'pdf' | 'image' | 'text' | 'dev' | 'calc';

export interface Category {
  id: CategoryId;
  name: string;
  icon: string;
  description: string;
}

export interface Tool {
  slug: string;
  category: CategoryId;
  name: string;
  description: string;
  /** 검색용 추가 키워드 (영문 표기, 동의어 등) */
  keywords: string[];
  /** ready: 사용 가능 / planned: 로드맵 (카드만 '준비 중'으로 노출) */
  status: 'ready' | 'planned';
  /** 파일을 다루는 도구 → 페이지에 '브라우저에서만 처리' 안내 표시 */
  fileBased?: boolean;
  /** 브라우저만으로는 어렵고 서버(예: Gotenberg)가 필요한 도구 */
  needsServer?: boolean;
}

export const categories: Category[] = [
  { id: 'date', name: '날짜·시간', icon: '📅', description: 'Epoch 변환, 날짜 차이, 만 나이, 영업일 계산' },
  { id: 'pdf', name: 'PDF', icon: '📄', description: '합치기, 나누기, 페이지 회전·정리, 이미지·TIFF ↔ PDF 변환' },
  { id: 'image', name: '이미지', icon: '🖼️', description: '크기 조절, 압축, 포맷 변환, TIFF 변환' },
  { id: 'text', name: '텍스트', icon: '📝', description: '글자 수 세기, 텍스트 정리' },
  { id: 'dev', name: '개발자', icon: '🛠️', description: 'JSON, SQL, IP 서브넷 등 개발 도구' },
  { id: 'calc', name: '생활 계산기', icon: '🧮', description: '단위 변환, 금융·생활 계산' },
];

export const tools: Tool[] = [
  // ── 날짜·시간 ──────────────────────────────
  { slug: 'epoch', category: 'date', name: 'Epoch 변환기', description: 'Unix 타임스탬프 ↔ 날짜 변환 (초·밀리·마이크로·나노초 자동 인식)', keywords: ['epoch', 'unix', 'timestamp', '타임스탬프', '유닉스'], status: 'ready' },
  { slug: 'calculator', category: 'date', name: '날짜 계산기', description: '두 날짜 사이 기간, 날짜·시각 더하기·빼기(초~년), D-day', keywords: ['date', 'diff', 'dday', '디데이', '기간', '며칠', '시간 더하기', '분 후', '시간 후'], status: 'ready' },
  { slug: 'age', category: 'date', name: '만 나이 계산기', description: '만 나이, 연 나이, 다음 생일, 띠', keywords: ['age', '나이', '생일', '띠'], status: 'ready' },
  { slug: 'workdays', category: 'date', name: '영업일 계산기', description: '한국 공휴일·대체공휴일을 빼고 영업일 계산', keywords: ['business day', 'workday', '근무일', '공휴일', '평일'], status: 'ready' },
  { slug: 'lunar', category: 'date', name: '음력 ↔ 양력 변환', description: '음력 생일·제삿날의 해마다 양력 날짜, 윤달·간지·띠', keywords: ['lunar', '음력', '양력', '음력생일', '제사', '윤달', '간지', '띠', '설날', '추석'], status: 'ready' },
  { slug: 'timezone', category: 'date', name: '타임존 변환', description: '세계 시각 비교, 회의 시간 맞추기 (서머타임 반영)', keywords: ['timezone', 'utc', 'kst', '시차', '세계시계', '서머타임', 'dst', '회의', 'pst', 'est'], status: 'ready' },
  { slug: 'cron', category: 'date', name: 'cron 표현식 해석', description: 'cron 표현식 풀이와 다음 실행 시각 (타임존별)', keywords: ['cron', 'crontab', '스케줄', '크론', 'quartz', 'spring', '배치'], status: 'ready' },

  // ── PDF ────────────────────────────────────
  { slug: 'merge', category: 'pdf', name: 'PDF 합치기', description: '여러 PDF를 순서대로 하나로 합치기', keywords: ['merge', 'pdf', '병합', '합치기'], status: 'ready', fileBased: true },
  { slug: 'split', category: 'pdf', name: 'PDF 나누기', description: '페이지 추출, 범위별·낱장 분할', keywords: ['split', 'extract', '분할', '추출'], status: 'ready', fileBased: true },
  { slug: 'organize', category: 'pdf', name: 'PDF 페이지 정리', description: '쪽 회전·삭제·순서 바꾸기, 여러 PDF 쪽 섞기 (미리보기)', keywords: ['pdf 회전', 'rotate', 'pdf 페이지 삭제', '쪽 삭제', '페이지 순서', '순서 변경', 'reorder', 'organize', '정렬', '가로 세로', '뒤집힌 스캔', '페이지 편집'], status: 'ready', fileBased: true },
  { slug: 'image-to-pdf', category: 'pdf', name: '이미지 → PDF', description: 'JPG·PNG·WebP·TIFF 이미지를 PDF 한 파일로', keywords: ['jpg to pdf', 'png to pdf', '사진', '이미지'], status: 'ready', fileBased: true },
  { slug: 'tiff-to-pdf', category: 'pdf', name: 'TIFF → PDF', description: '여러 쪽 TIFF·스캔·팩스 파일을 PDF로 (해상도 유지)', keywords: ['tiff', 'tif', 'tiff to pdf', '팩스', 'fax', '스캔', '멀티페이지'], status: 'ready', fileBased: true },
  { slug: 'to-image', category: 'pdf', name: 'PDF → 이미지', description: 'PDF 페이지를 PNG·JPG로 저장', keywords: ['pdf to jpg', 'pdf to png', '변환'], status: 'ready', fileBased: true },
  { slug: 'compress', category: 'pdf', name: 'PDF 압축', description: 'PDF 용량 줄이기 (Ghostscript)', keywords: ['compress', '용량', '압축'], status: 'planned', fileBased: true, needsServer: true },
  { slug: 'office-to-pdf', category: 'pdf', name: 'Office → PDF', description: 'Word·Excel·PPT 문서를 PDF로', keywords: ['word', 'excel', 'ppt', 'docx', 'xlsx'], status: 'planned', fileBased: true, needsServer: true },
  { slug: 'ocr', category: 'pdf', name: 'OCR 텍스트 추출', description: '스캔 PDF·이미지·캡처에서 한글·영문 텍스트 추출', keywords: ['ocr', '문자 인식', '글자 인식', '스캔', '텍스트 추출', '이미지 텍스트', 'tesseract'], status: 'ready', fileBased: true },
  { slug: 'password', category: 'pdf', name: 'PDF 비밀번호 걸기·풀기', description: 'AES-256 열기 비밀번호, 인쇄·복사 제한, 아는 비밀번호 해제', keywords: ['pdf 비밀번호', '비밀번호', '암호', 'pdf 암호', 'pdf 암호화', '암호 해제', '잠금', 'encrypt', 'decrypt', 'protect', 'unlock', 'qpdf'], status: 'ready', fileBased: true },
  { slug: 'watermark', category: 'pdf', name: '워터마크·페이지 번호', description: 'PDF에 대외비·로고 워터마크, 쪽 번호 넣기 (한글 지원)', keywords: ['watermark', 'page number', '쪽번호', '워터마크', '대외비', '페이지 번호', '로고', '도장'], status: 'ready', fileBased: true },

  // ── 이미지 ─────────────────────────────────
  { slug: 'convert', category: 'image', name: '이미지 변환·압축', description: '크기 조절, 화질 압축, JPG·PNG·WebP 변환', keywords: ['resize', 'compress', 'webp', '리사이즈', '용량'], status: 'ready', fileBased: true },
  { slug: 'tiff-to-image', category: 'image', name: 'TIFF → PNG·JPG', description: 'TIFF 각 쪽을 PNG·JPG·WebP 이미지로', keywords: ['tiff', 'tif', 'tiff to png', 'tiff to jpg', '팩스', '스캔'], status: 'ready', fileBased: true },
  { slug: 'heic', category: 'image', name: 'HEIC → JPG', description: '아이폰 사진(HEIC)을 JPG·PNG·WebP로, 여러 장 한 번에', keywords: ['heic', 'heif', 'iphone', '아이폰', '아이폰 사진', 'jpg 변환', '사진 변환'], status: 'ready', fileBased: true },
  { slug: 'crop', category: 'image', name: '이미지 자르기·회전', description: '원하는 비율로 자르기, 90도 회전·뒤집기, 증명사진 크기', keywords: ['crop', '자르기', '크롭', '회전', 'rotate', '뒤집기', 'flip', '증명사진', '여권사진', '반명함', '정사각형'], status: 'ready', fileBased: true },
  { slug: 'exif', category: 'image', name: '사진 정보(EXIF) 지우기', description: '촬영 위치(GPS)·기종·시각 확인하고 화질 손실 없이 지우기', keywords: ['exif', 'gps', '위치 정보', '위치 제거', '메타데이터', 'metadata', '개인정보', '촬영 정보', 'exif 제거', 'exif 보기'], status: 'ready', fileBased: true },
  { slug: 'qr', category: 'image', name: 'QR코드 만들기·읽기', description: 'URL·Wi-Fi·연락처 QR 만들기(PNG·SVG), 이미지에서 QR 읽기', keywords: ['qr', 'qrcode', '큐알', '큐알코드', 'wifi', '와이파이', 'vcard', '명함', 'qr 스캔'], status: 'ready' },

  // ── 텍스트 ─────────────────────────────────
  { slug: 'count', category: 'text', name: '글자 수 세기', description: '공백 포함·제외 글자 수, 바이트 (자소서용)', keywords: ['count', 'characters', '글자수', '자소서', '바이트'], status: 'ready' },
  { slug: 'clean', category: 'text', name: '텍스트 정리', description: 'PDF 복사 글 줄바꿈 합치기, 공백·빈 줄·중복 줄 정리, 정렬, 찾아 바꾸기', keywords: ['줄바꿈 제거', '줄바꿈 합치기', '엔터 제거', 'pdf 복사', '공백 제거', '빈 줄 제거', '중복 제거', '중복 줄', '정렬', '가나다순', '찾아 바꾸기', '바꾸기', 'replace', 'regex', '정규식', 'dedupe', 'sort', 'trim', 'sql in', '따옴표', '텍스트 정리'], status: 'ready' },
  { slug: 'diff', category: 'text', name: '텍스트 비교', description: '두 글의 차이를 줄·단어·글자 단위로 (좌우 나란히)', keywords: ['diff', 'compare', '비교', '차이', '변경'], status: 'ready' },
  { slug: 'ko-en', category: 'text', name: '한영 오타 변환', description: 'dkssud → 안녕, ㅗ디ㅣㅐ → hello (두벌식)', keywords: ['한영', '오타', '자판', '한영전환', '두벌식', 'dkssud'], status: 'ready' },

  // ── 개발자 ─────────────────────────────────
  { slug: 'json', category: 'dev', name: 'JSON 포매터', description: 'JSON 정리·압축·검증, 키 정렬', keywords: ['json', 'formatter', 'beautify', 'minify', 'validator'], status: 'ready' },
  { slug: 'base64', category: 'dev', name: 'Base64 인코딩', description: 'Base64 인코딩·디코딩 (UTF-8, URL-safe)', keywords: ['base64', 'encode', 'decode', '인코딩'], status: 'ready' },
  { slug: 'url-encode', category: 'dev', name: 'URL 인코딩', description: '퍼센트 인코딩·디코딩(EUC-KR 포함), 쿼리 파라미터 분석', keywords: ['url', 'encode', 'decode', 'percent', 'encodeURIComponent', '쿼리', '퍼센트'], status: 'ready' },
  { slug: 'jwt', category: 'dev', name: 'JWT 디코더', description: 'JWT 헤더·페이로드, 만료 시각(KST), 서명 확인', keywords: ['jwt', 'token', '토큰', 'bearer', 'hs256', 'rs256', '만료'], status: 'ready' },
  { slug: 'hash', category: 'dev', name: '해시 생성', description: 'MD5·SHA-1·SHA-256/384/512, HMAC, 파일 체크섬 비교', keywords: ['hash', 'md5', 'sha1', 'sha256', 'sha512', 'hmac', 'checksum', '체크섬', '해시'], status: 'ready' },
  { slug: 'uuid', category: 'dev', name: 'UUID 생성·분석', description: 'UUID v4·v7·v1·v5, ULID 만들기, 들어 있는 시각·DB별 표기 확인', keywords: ['uuid', 'guid', 'ulid', 'uuidv7', 'v4', 'v7', 'uuid_to_bin', 'binary(16)', '고유 아이디', '기본키'], status: 'ready' },
  { slug: 'radix', category: 'dev', name: '진법 변환기', description: '2·8·10·16진수와 36진수까지 한 번에. 8~64비트 2의 보수, 켜진 비트, MySQL·PostgreSQL·Oracle 변환 SQL도', keywords: ['진법 변환', '진수 변환', '2진수', '8진수', '16진수', '10진수', 'hex', 'binary', 'octal', 'decimal', '2의 보수', 'conv', 'to_hex', '비트마스크', 'base converter', '36진수'], status: 'ready' },
  { slug: 'chmod', category: 'dev', name: 'chmod 계산기', description: '755 ↔ rwxr-xr-x ↔ 체크박스, setuid·setgid·sticky, g+w 같은 기호 모드 적용 결과와 umask까지', keywords: ['chmod', 'chmod 계산기', '퍼미션', '권한', 'permission', 'rwx', '755', '644', '777', '600', 'umask', 'setuid', 'setgid', 'sticky bit', '리눅스 권한', 'ls -l', '파일 권한'], status: 'ready' },
  { slug: 'password', category: 'dev', name: '비밀번호 생성기', description: '안전한 무작위 비밀번호를 한 번에 여러 개. DB 접속 URL·my.cnf·Oracle에 그대로 쓸 수 있는지도 알려 줘요', keywords: ['비밀번호', '비밀번호 생성', '패스워드', 'password', 'password generator', '랜덤 비밀번호', '난수', '암호 생성', 'db 비밀번호', 'validate_password', 'mysql 비밀번호', 'oracle 비밀번호', '임시 비밀번호'], status: 'ready' },
  { slug: 'unicode-escape', category: 'dev', name: '유니코드 이스케이프 변환', description: '한글·이모지를 \\uAC00, &#xAC00;, U&\'…\', UNISTR(…) 등으로 바꾸고, 이스케이프된 글을 다시 풀기', keywords: ['유니코드', 'unicode', 'escape', '이스케이프', 'unescape', '\\u', 'native2ascii', 'properties', '한글 깨짐', 'html entity', '엔티티', 'unistr', 'nchar', 'u&', '서로게이트', 'surrogate', 'json 유니코드'], status: 'ready' },
  { slug: 'yaml-json', category: 'dev', name: 'YAML ↔ JSON 변환', description: 'YAML을 JSON으로, JSON을 YAML로. YAML 1.1과 1.2에서 다르게 읽히는 값(yes·no·0755)까지 짚어 줘요', keywords: ['yaml', 'json', 'yaml to json', 'json to yaml', 'yml', '야믈', '변환', 'yaml 검사', 'yaml validator', 'yaml 1.1', 'norway problem', 'kubernetes', 'docker compose', 'ansible', 'pyyaml'], status: 'ready' },
  { slug: 'regex', category: 'dev', name: '정규식 테스터', description: '매치·그룹·치환을 바로 확인하고, MySQL·PostgreSQL·Oracle WHERE 조건으로 옮기기', keywords: ['정규식', '정규표현식', 'regex', 'regexp', 'regular expression', '정규식 테스트', 'regexp_like', 'regexp_replace', '치환', '패턴', '캡처 그룹', 'lookbehind', 'mysql regexp', 'oracle regexp'], status: 'ready' },
  { slug: 'csv-sql', category: 'dev', name: 'CSV → SQL INSERT 변환', description: 'CSV·엑셀 표를 MySQL·PostgreSQL·Oracle·SQL Server·SQLite INSERT 문으로, CREATE TABLE까지', keywords: ['csv', 'csv to sql', 'insert', 'insert문', '인서트', '엑셀', 'excel', 'tsv', 'sql 변환', '데이터 넣기', 'bulk insert', 'create table', 'mysql', 'oracle', 'postgresql', 'mssql', 'sqlite', '테스트 데이터'], status: 'ready', fileBased: true },
  { slug: 'charset', category: 'dev', name: '문자 인코딩 검사·깨진 한글 복구', description: '깨진 한글 되살리기, 글자별 UTF-8·EUC-KR 바이트, utf8mb4가 필요한 글자 찾기', keywords: ['깨진 한글', '한글 깨짐', '인코딩', '문자셋', 'charset', 'utf-8', 'utf8mb4', 'utf8mb3', 'euc-kr', 'cp949', 'latin1', 'mojibake', '바이트 수', 'incorrect string value', '이모지', '보이지 않는 문자', 'zwsp', 'nfd', '자소 분리'], status: 'ready' },
  { slug: 'subnet', category: 'dev', name: 'IP 대역·서브넷 계산기', description: 'CIDR·넷마스크 변환, 시작~끝 범위 ↔ CIDR, 서브넷 나누기 (IPv4·IPv6)', keywords: ['ip', 'cidr', 'subnet', 'netmask', '서브넷', '서브넷 마스크', '넷마스크', '대역', 'ip 대역', '아이피', '와일드카드 마스크', 'ipv6', '브로드캐스트', 'ip 범위', '방화벽', 'acl'], status: 'ready' },
  { slug: 'sql', category: 'dev', name: 'SQL 포매터', description: 'MySQL·MariaDB·Oracle·PostgreSQL 쿼리 정리', keywords: ['sql', 'formatter', 'query', '쿼리', '정렬', 'mysql', 'oracle', 'mariadb', 'beautify'], status: 'ready' },

  // ── 생활 계산기 ─────────────────────────────
  { slug: 'area', category: 'calc', name: '평 ↔ ㎡ 변환', description: '평수와 제곱미터 상호 변환', keywords: ['평', '제곱미터', 'm2', '면적', '평수'], status: 'ready' },
  { slug: 'salary', category: 'calc', name: '연봉 실수령액', description: '2026년 4대보험·간이세액표로 월 실수령액, 연봉별 표', keywords: ['연봉', '실수령', '실수령액', '월급', '세후', '4대보험', '간이세액표', '원천징수'], status: 'ready' },
  { slug: 'year-end-tax', category: 'calc', name: '연말정산 환급 계산기', description: '2026년 귀속 예상 환급액·추가 납부액, 단계별 계산 내역', keywords: ['연말정산', '환급', '13월의 월급', '결정세액', '기납부세액', '신용카드 공제', '의료비', '교육비', '월세', '연금저축', 'irp', '세액공제', '소득공제'], status: 'ready' },
  { slug: 'severance', category: 'calc', name: '퇴직금 계산기', description: '평균임금·재직일수로 법정 퇴직금, 퇴직소득세·세후 금액 (고용노동부 방식)', keywords: ['퇴직금', '퇴직금 계산', '퇴직금 계산기', '평균임금', '통상임금', '재직일수', '퇴직소득세', '퇴직금 세금', '근속연수공제', '환산급여', 'irp', '실수령', '상여금', '연차수당', 'severance', 'retirement'], status: 'ready' },
  { slug: 'loan', category: 'calc', name: '대출 이자 계산', description: '원리금균등·원금균등·만기일시 상환표, 거치기간', keywords: ['대출', '이자', '상환', '주담대', '원리금', 'loan', 'mortgage'], status: 'ready' },
];

export const readyTools = tools.filter((t) => t.status === 'ready');

export function getCategory(id: CategoryId): Category {
  const c = categories.find((x) => x.id === id);
  if (!c) throw new Error(`unknown category: ${id}`);
  return c;
}

export function getTool(category: CategoryId, slug: string): Tool {
  const t = tools.find((x) => x.category === category && x.slug === slug);
  if (!t) throw new Error(`unknown tool: ${category}/${slug}`);
  return t;
}

/** localStorage 등에서 쓰는 도구 고유 키 (예: 'pdf/merge') */
export const toolKey = (t: Pick<Tool, 'category' | 'slug'>) => `${t.category}/${t.slug}`;

/** base 경로를 붙인 URL (구현은 src/lib/base.ts). 페이지에서 쓰기 편하게 여기서도 내보낸다. */
export { withBase };

export const toolPath = (t: Pick<Tool, 'category' | 'slug'>) => withBase(`/${t.category}/${t.slug}/`);
export const categoryPath = (id: CategoryId) => withBase(`/${id}/`);
