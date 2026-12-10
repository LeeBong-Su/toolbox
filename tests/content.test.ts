// 도구 본문(src/tools/content.ts) 검사
// - 1차 대상 10쪽에 본문이 있고, 구성(사용법·특징·주의·질문과 답)과 최소 길이를 지키는지
// - 본문에 적은 예시 숫자가 실제 계산 함수 결과와 같은지 (코드가 바뀌면 본문도 같이 고치게)
// - 본문이 브라우저 번들에 들어가지 않는지 (React 쪽에서 import하지 않는지)
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { getTool, readyTools, toolKey, toolPath, type CategoryId } from '@/tools/registry';
import { inlineHtml, linkPaths, plainText, toolContent } from '@/tools/content';
import { calcSalary, childDeduction } from '@/lib/salary';
import { calcYearEnd, cardDeduction, emptyInput } from '@/lib/yearEndTax';
import { CHILD_CREDIT } from '@/data/yearEndTax2026';
import { awsUsable, cidrText, formatIPv4, netmaskOf, parseBlock, rangeToCidrs, subnetInfo, wildcardOf } from '@/lib/ip';
import { addDays, addMonths, daysBetween, diffYMD, formatYMD, internationalAge, nextBirthday, yearAge } from '@/lib/date';
import { textStats } from '@/lib/text';
import { cleanPresets, cleanText } from '@/lib/textClean';
import { breakCp949AsLatin1, breakUtf8AsCp949, breakUtf8AsLatin1, decodeUtf8, inspectText, recoverText } from '@/lib/charset';
import { cp949DecodeTable, encodeCp949, koreanCharsetOf } from '@/lib/cp949';
import { decodeTextFile } from '@/lib/csv';
import { REGEX_EXAMPLES, runRegex, toSqlRegex, type RunResult } from '@/lib/regex';
import YAML from 'yaml';
import { isAmbiguous, jsonToYaml, yamlToJson } from '@/lib/yamlJson';
import { ESCAPE_FORMATS, escapeText, unescapeText } from '@/lib/unicodeEscape';
import { SYMBOL_PRESETS, charSets, checkPassword, countPasswords, defaultPasswordOptions, log2Big } from '@/lib/password';
import { applyMode, parseRwx, toRwx, umaskResult } from '@/lib/chmod';
import { mysqlFit, parseNumber as parseRadix, setBits, sqlConversions, toBase, widthInfo, type Parsed } from '@/lib/radix';
import { SQLSERVER_MAX_ROWS, dateLiteral, defaultSqlOptions, inferColumns, parseDateTime, parseNumber, quoteIdent, sqlType, stringLiteral } from '@/lib/csvSql';
import { anniversary, avgWagePeriods, calcSeverance, retirementTax, wagesFromMonthly } from '@/lib/severance';

/** 1차 대상 (이 순서로 작업) */
const TARGETS = ['pdf/merge', 'pdf/split', 'image/heic', 'calc/salary', 'date/age', 'text/count', 'image/convert', 'pdf/to-image', 'pdf/image-to-pdf', 'date/calculator', 'calc/year-end-tax', 'dev/subnet', 'pdf/organize', 'text/clean', 'calc/severance', 'dev/charset', 'dev/csv-sql', 'dev/regex', 'dev/yaml-json', 'dev/unicode-escape', 'dev/password', 'dev/chmod', 'dev/radix'];
const CALCULATORS = ['calc/salary', 'date/age', 'date/calculator', 'calc/year-end-tax', 'dev/subnet', 'calc/severance'];
const MIN_CHARS = 600;

const all = (k: string) => {
  const c = toolContent[k];
  return [...c.howTo, ...c.features, ...(c.basis ?? []), ...c.cautions, ...c.faq.flatMap((f) => [f.q, f.a])].join('\n');
};

describe('본문 구성', () => {
  it('대상 23쪽 모두 본문이 있고, 사용 가능한 도구에만 있다', () => {
    for (const k of TARGETS) expect(toolContent[k], k).toBeDefined();
    const ready = new Set(readyTools.map(toolKey));
    for (const k of Object.keys(toolContent)) expect(ready.has(k), k).toBe(true);
  });

  for (const k of TARGETS) {
    it(`${k}: 사용법 3~5단계, 특징·주의 2개 이상, 질문과 답 3~5쌍, ${MIN_CHARS}자 이상`, () => {
      const c = toolContent[k];
      expect(c.howTo.length).toBeGreaterThanOrEqual(3);
      expect(c.howTo.length).toBeLessThanOrEqual(5);
      expect(c.features.length).toBeGreaterThanOrEqual(2);
      expect(c.cautions.length).toBeGreaterThanOrEqual(2);
      expect(c.faq.length).toBeGreaterThanOrEqual(3);
      expect(c.faq.length).toBeLessThanOrEqual(5);
      for (const f of c.faq) {
        // 질문과 답이 둘 다 있고, 질문은 물음표나 마침표로 끝난다
        expect(f.q.trim().length, `${k} 질문`).toBeGreaterThan(5);
        expect(f.a.trim().length, `${k} '${f.q}'의 답`).toBeGreaterThan(10);
        expect(f.q.trim()).toMatch(/[?.]$/);
      }
      expect(new Set(c.faq.map((f) => f.q)).size).toBe(c.faq.length);
      expect([...plainText(c)].length, k).toBeGreaterThanOrEqual(MIN_CHARS);
      // 빈 문장 없음
      for (const s of all(k).split('\n')) expect(s.trim().length).toBeGreaterThan(0);
    });
  }

  it('계산기는 계산 기준과 출처가 있다', () => {
    for (const k of CALCULATORS) expect(toolContent[k].basis?.length, k).toBeGreaterThanOrEqual(3);
  });

  it('사이트 안 링크는 실제 있는 도구 주소다', () => {
    const paths = new Set(readyTools.map((t) => toolPath(t)));
    for (const k of Object.keys(toolContent)) {
      for (const p of linkPaths(toolContent[k])) expect(paths.has(p), `${k}: ${p}`).toBe(true);
    }
  });

  it('inlineHtml: 글자는 이스케이프하고 [글자](/경로/)만 링크로 바꾼다', () => {
    expect(inlineHtml('a < b & "c" [PDF 나누기](/pdf/split/)')).toBe('a &lt; b &amp; &quot;c&quot; <a href="/pdf/split/">PDF 나누기</a>');
    expect(inlineHtml('[밖](https://example.com)')).toBe('[밖](https://example.com)');
  });
});

describe('본문 예시 숫자 = 실제 계산 결과', () => {
  it('연봉 실수령액: 5,000만원·비과세 20만원·1명', () => {
    const r = calcSalary({ annual: 50_000_000, nonTaxable: 200_000, family: 1, children: 0 });
    expect(r).toMatchObject({ monthlyGross: 4_166_666, pension: 188_380, health: 142_600, care: 18_730, employment: 35_690, incomeTax: 190_620, localTax: 19_060, monthlyNet: 3_571_586 });
    const text = all('calc/salary');
    for (const n of [r.monthlyGross, r.pension, r.health, r.care, r.employment, r.incomeTax, r.localTax, r.monthlyNet]) expect(text).toContain(n.toLocaleString('ko-KR'));
    // 자녀 세액공제: 1명 20,830 / 2명 45,830 / 3명부터 1명당 33,330 추가
    expect([childDeduction(1), childDeduction(2), childDeduction(3) - childDeduction(2)]).toEqual([20_830, 45_830, 33_330]);
    for (const n of ['20,830원', '45,830원', '33,330원']) expect(text).toContain(n);
  });

  it('연말정산 환급: 총급여 5,000만원·본인만 예시, 카드 문턱, 자녀세액공제 나이', () => {
    const r = calcYearEnd({ ...emptyInput(), totalSalary: 50_000_000, prepaidTax: 2_000_000, pension: 2_250_000, health: 1_950_000, employment: 450_000 });
    expect(r).toMatchObject({ earnedDeduction: 12_250_000, decidedTax: 2_820_000, diffIncomeTax: 820_000, diffTotal: 902_000 });
    expect(r.chosen).toMatchObject({ taxBase: 31_600_000, calculatedTax: 3_480_000, earnedTaxCredit: 660_000 });
    const text = all('calc/year-end-tax');
    for (const n of [2_250_000, 1_950_000, 450_000, 2_000_000, r.earnedDeduction, r.chosen.taxBase, r.chosen.calculatedTax, r.chosen.earnedTaxCredit, r.decidedTax, r.diffIncomeTax, r.diffTotal]) {
      expect(text).toContain(`${n.toLocaleString('ko-KR')}원`);
    }
    // FAQ: 총급여 4,000만원이면 카드 문턱 10,000,000원
    expect(cardDeduction(40_000_000, { credit: 0, debit: 0, market: 0, transit: 0, culture: 0 }, 0).minUse).toBe(10_000_000);
    expect(text).toContain('10,000,000원');
    // 자녀세액공제 2026년: 9세 이상, 2017년생 제외 → 2016년 이전 출생
    expect([CHILD_CREDIT.minAge, CHILD_CREDIT.excludedBirthYear, CHILD_CREDIT.latestBirthYear]).toEqual([9, 2017, 2016]);
    for (const s of ['9세 이상', '2017년생', '2016년 이전']) expect(text).toContain(s);
    // 화면과 본문 모두 참고용 안내
    expect(text).toContain('참고용 추정치이며 실제 금액은 회사 연말정산 결과와 다를 수 있어요');
    expect(readFileSync('src/features/calc/YearEndTaxCalculator.tsx', 'utf8')).toContain('참고용 추정치이며 실제 금액은 회사 연말정산 결과와 다를 수 있어요');
  });

  it('IP 서브넷: 192.168.10.77/26, 범위 → CIDR, /24 주소 수, 마스크', () => {
    const text = all('dev/subnet');
    const b = parseBlock('192.168.10.77/26');
    if (b.error !== undefined) throw new Error(b.error);
    const r = subnetInfo(b.v, b.addr, b.prefix);
    expect([formatIPv4(r.network), formatIPv4(r.last), formatIPv4(r.firstHost), formatIPv4(r.lastHost), r.usable, r.offset]).toEqual(['192.168.10.64', '192.168.10.127', '192.168.10.65', '192.168.10.126', 62n, 13n]);
    for (const x of ['네트워크 주소 192.168.10.64', '브로드캐스트 주소 192.168.10.127', '192.168.10.65 ~ 192.168.10.126의 62개', '13번째 주소(0부터)', "192.168.10.64/255.255.255.192"]) expect(text).toContain(x);
    const cidrs = rangeToCidrs({ v: 4, start: 0x0a000005n, end: 0x0a000014n }).map((c) => cidrText(4, c));
    expect(text).toContain(`${cidrs.slice(0, -1).join(', ')}, ${cidrs[cidrs.length - 1]}의 ${cidrs.length}개`);
    const s24 = parseBlock('10.0.0.0/24');
    if (s24.error !== undefined) throw new Error(s24.error);
    const i24 = subnetInfo(s24.v, s24.addr, s24.prefix);
    expect([i24.total, i24.usable, awsUsable(i24)]).toEqual([256n, 254n, 251n]);
    for (const x of ['전체 256개', '254개', '251개']) expect(text).toContain(x);
    expect([netmaskOf(26), wildcardOf(24)]).toEqual(['255.255.255.192', '0.0.0.255']);
    expect(text).toContain('/26이에요');
    expect(text).toContain('0.0.0.255');
  });

  it('만 나이: 2000-12-25생, 2026-12-08 기준 / 2월 29일생', () => {
    const b = { y: 2000, m: 12, d: 25 };
    const on = { y: 2026, m: 12, d: 8 };
    expect([internationalAge(b, on), yearAge(b, on), yearAge(b, on) + 1]).toEqual([25, 26, 27]);
    expect(all('date/age')).toContain('만 25세, 연 나이 26세, 세는 나이 27세');
    const leap = { y: 2004, m: 2, d: 29 };
    expect(internationalAge(leap, { y: 2027, m: 2, d: 28 })).toBe(22);
    expect(internationalAge(leap, { y: 2027, m: 3, d: 1 })).toBe(23);
    expect(formatYMD(nextBirthday(leap, { y: 2027, m: 1, d: 1 }))).toBe('2027-02-28');
  });

  it('날짜 계산기: 304일/305일, 9개월 29일, 100일째, 말일 보정', () => {
    const a = { y: 2026, m: 3, d: 2 };
    const b = { y: 2026, m: 12, d: 31 };
    expect(daysBetween(a, b)).toBe(304);
    expect(diffYMD(a, b)).toMatchObject({ years: 0, months: 9, days: 29 });
    const t = all('date/calculator');
    expect(t).toContain('304일이고, 켜면 305일');
    expect(t).toContain('9개월 29일');
    const s = { y: 2026, m: 1, d: 1 };
    expect(formatYMD(addDays(s, 99))).toBe('2026-04-10');
    expect(formatYMD(addDays(s, 100))).toBe('2026-04-11');
    expect(t).toContain('4월 10일, 끄면(100일 뒤) 4월 11일');
    expect(formatYMD(addMonths({ y: 2026, m: 1, d: 31 }, 1))).toBe('2026-02-28');
    expect(formatYMD(addMonths({ y: 2028, m: 1, d: 31 }, 1))).toBe('2028-02-29');
  });

  it('글자 수: 이모지 1자, \\r\\n 1자, 공백 제외는 줄바꿈도 뺀다, 단어는 띄어쓰기 기준', () => {
    expect(textStats('👍🏻').chars).toBe(1);
    expect(textStats('가\r\n나')).toMatchObject({ chars: 3, charsNoSpace: 2, lines: 2 });
    expect(textStats('안녕하세요').words).toBe(1);
    expect(textStats('안녕 하세요').words).toBe(2);
    expect(textStats('한a').utf8Bytes).toBe(4);
    expect(textStats('한a').eucKrBytes).toBe(3);
  });

  it('PDF → 이미지: A4 쪽의 픽셀 크기 (pt × 배율, 소수점 버림)', () => {
    const t = all('pdf/to-image');
    for (const [s, w, h] of [[1, 595, 841], [2, 1190, 1683], [3, 1785, 2525]]) {
      expect([Math.floor(595.28 * s), Math.floor(841.89 * s)]).toEqual([w, h]);
      expect(t).toContain(`${w}×${h}`);
    }
  });

  it('이미지 → PDF: 96dpi 1000px ≈ 26cm, 여백 18pt ≈ 6mm·36pt ≈ 13mm', () => {
    expect(Math.round((1000 / 96) * 2.54)).toBe(26);
    expect(Math.round((18 / 72) * 25.4)).toBe(6);
    expect(Math.round((36 / 72) * 25.4)).toBe(13);
  });

  it('PDF 나누기: 같은 쪽을 두 번 적으면 두 번 들어가고, 낱장 용량 합은 원본보다 클 수 있다', async () => {
    const { splitPdf, getPageCount } = await import('@/lib/pdf');
    const { parsePageRanges } = await import('@/lib/pageRange');
    const src = new Uint8Array(readFileSync('tests/fixtures/three-pages.pdf'));
    const [dup] = await splitPdf(src, [parsePageRanges('1, 1', 3).flat()]);
    expect(await getPageCount(dup)).toBe(2);
    expect(parsePageRanges('5-3', 5).flat()).toEqual([4, 3, 2]);
    expect(parsePageRanges('-3, 8~', 9)).toEqual([[0, 1, 2], [7, 8]]);
    const each = await splitPdf(src, [[0], [1], [2]]);
    expect(each.reduce((s, b) => s + b.length, 0)).toBeGreaterThan(src.length);
  });

  it('PDF 페이지 정리: 본문에 적은 버튼·문구가 화면에 있다', () => {
    const ui = readFileSync('src/features/pdf/PdfOrganize.tsx', 'utf8');
    const text = all('pdf/organize');
    for (const label of ['⟲ 왼쪽 90°', '⟳ 오른쪽 90°', '180°', '지우기', '홀수 번째', '짝수 번째', '순서 뒤집기', '되돌리기', '처음 상태로', 'PDF 저장', '_정리', "'전체'", '선택한 ']) {
      expect(ui, label).toContain(label.replace(/'/g, ''));
      expect(text, label).toContain(label.replace(/'/g, ''));
    }
    expect(ui).toContain("e.key === 'Delete'");
    expect(ui).toContain("e.key.toLowerCase() === 'z'");
  });

  it('텍스트 정리: 본문 예시와 버튼 이름', () => {
    const text = all('text/clean');
    // 정규식 예시
    expect(cleanText('2026-12-10', { find: '(\\d+)-(\\d+)-(\\d+)', replace: '$1년 $2월 $3일', regex: true }).text).toBe('2026년 12월 10일');
    for (const x of ['(\\d+)-(\\d+)-(\\d+)', '$1년 $2월 $3일', '2026년 12월 10일']) expect(text).toContain(x);
    // 쪽 번호 줄: \n까지 지우면 문단이 이어지고, $로 끝내면 빈 줄이 남아 나뉜다
    const page = '문단이 쪽 끝에서\n- 3 -\n다음 쪽으로 이어져요.';
    expect(cleanText(page, { ...cleanPresets.pdf, find: '^- \\d+ -\\n', regex: true }).text).toBe('문단이 쪽 끝에서 다음 쪽으로 이어져요.');
    expect(cleanText(page, { ...cleanPresets.pdf, find: '^- \\d+ -$', regex: true }).text).toBe('문단이 쪽 끝에서\n\n다음 쪽으로 이어져요.');
    expect(text).toContain('^- \\d+ -\\n');
    // SQL IN 목록
    expect(cleanText("abc\nO'Neil\n\nabc", cleanPresets.sqlIn).text).toBe("'abc', 'O''Neil'");
    expect(text).toContain("'abc', 'O''Neil'");
    // 정렬 순서
    expect(cleanText('항목10\n항목2\nBanana\nb\napple\nA', { sort: 'asc' }).text).toBe('항목2\n항목10\nA\napple\nb\nBanana');
    expect(text).toContain('A, apple, b, Banana');
    const ui = readFileSync('src/features/text/TextClean.tsx', 'utf8');
    for (const label of ['PDF에서 복사한 글', '목록 정리', 'SQL IN 목록', '결과 복사', '.txt로 저장', '결과를 원문으로', '한글 사이는 붙이기', '한 줄로 잇기', '마침표·물음표로 끝난 줄은 줄바꿈 남기기', '이어진 공백을 하나로', '줄 앞뒤 공백 지우기', '문단 안의 줄바꿈 합치기', '정규식', '줄 꾸미기']) {
      expect(ui, label).toContain(label);
      expect(text, label).toContain(label);
    }
  });

  it('퇴직금: 고용노동부 예제·국세청 사례·1년 되는 날', () => {
    const text = all('calc/severance');
    const retire = { y: 2017, m: 9, d: 16 };
    const r = calcSeverance({ start: { y: 2014, m: 10, d: 2 }, retire, wages: wagesFromMonthly(avgWagePeriods(retire), 2_000_000, 360_000), annualBonus: 4_000_000, annualLeavePay: 300_000, ordinaryDaily: 0 });
    expect([r.serviceDays, r.averageDaily, r.pay]).toEqual([1080, 88_641.31, 7_868_434]);
    for (const x of ['1,080일', '88,641.31원', '7,868,434원', '2017. 9. 15.까지 근무']) expect(text).toContain(x);
    // 평균임금 기간 89~92일
    const lens = [];
    for (let m = 1; m <= 12; m++) for (let d = 1; d <= 31; d++) if (d <= new Date(Date.UTC(2026, m, 0)).getUTCDate()) lens.push(avgWagePeriods({ y: 2026, m, d }).reduce((s, p) => s + p.days, 0));
    expect([Math.min(...lens), Math.max(...lens)]).toEqual([89, 92]);
    expect(text).toContain('89~92일');
    // 세금 예시
    expect([retirementTax(100_000_000, 20).incomeTax, retirementTax(100_000_000, 20).localTax]).toEqual([1_120_000, 112_000]);
    expect([retirementTax(100_000_000, 10).incomeTax, retirementTax(100_000_000, 10).localTax]).toEqual([3_875_000, 387_500]);
    for (const x of ['1,120,000원', '112,000원', '3,875,000원', '387,500원']) expect(text).toContain(x);
    // 1년: 2025-12-12 입사 → 퇴직일 2026-12-12(마지막 근무 12-11)
    expect(anniversary({ y: 2025, m: 12, d: 12 }, 1)).toEqual({ y: 2026, m: 12, d: 12 });
    expect(text).toContain('2026년 12월 11일까지');
    const ui = readFileSync('src/features/calc/SeveranceCalculator.tsx', 'utf8');
    for (const label of ['월급으로 채우기', '기간별로 직접', '세금 계산에 쓸 퇴직급여', '연간 상여금 총액', '1일 통상임금']) {
      expect(ui, label).toContain(label);
      expect(text, label).toContain(label);
    }
  });

  it('문자 인코딩: 깨진 예시·바이트 표기·글자 수·EUC-KR/CP949', () => {
    const text = all('dev/charset');
    expect(breakUtf8AsLatin1('안녕하세요')).toBe('ì•ˆë…•í•˜ì„¸ìš”');
    expect(breakCp949AsLatin1('안녕하세요')).toBe('¾È³çÇÏ¼¼¿ä');
    expect(breakUtf8AsCp949('미리보기')).toBe('誘몃━蹂닿린');
    for (const x of ['ì•ˆë…•í•˜ì„¸ìš”', '¾È³çÇÏ¼¼¿ä', '誘몃━蹂닿린']) {
      expect(text).toContain(x);
      expect(recoverText(x).candidates[0].text).toMatch(/^(안녕하세요|미리보기)$/);
    }
    expect(recoverText("'\\xF0\\x9F\\x98\\x80'").candidates[0].text).toBe('😀');
    for (const x of ['%EC%95%88', '0xEC9588']) expect(recoverText(x).candidates[0].text).toBe('안');
    // 4바이트 UTF-8은 F0~F4로 시작
    expect([0x10000, 0x1f600, 0x10ffff].map((cp) => new TextEncoder().encode(String.fromCodePoint(cp))[0].toString(16))).toEqual(['f0', 'f0', 'f4']);
    expect(inspectText('👨\u200d👩')).toMatchObject({ graphemes: 1, codePoints: 3 });
    expect(inspectText('한글'.normalize('NFD')).codePoints).toBe(6);
    expect(cp949DecodeTable().size).toBe(17_048);
    for (const x of ['17,048자리', '2,350자', '8,822자', '11,172자']) expect(text).toContain(x);
    expect(['똠', '갂'].map((c) => koreanCharsetOf(c.codePointAt(0)!))).toEqual(['cp949', 'cp949']);
    // EUC-KR 글을 UTF-8로 읽으면 대체 문자
    expect(decodeUtf8(encodeCp949('안녕하세요')!, false)).toMatch(/\ufffd/);
    const ui = readFileSync('src/features/dev/CharsetTool.tsx', 'utf8');
    for (const label of ['되살린 글', '가장 그럴듯해요', '이걸로 검사', '정리하기', 'NFC로 합치기', '글자별 바이트', '표시가 있는 글자만']) {
      expect(ui, label).toContain(label);
      expect(text, label).toContain(label);
    }
  });

  it('CSV → SQL: 날짜·숫자 예시, DB별 규칙, 화면 이름', () => {
    const text = all('dev/csv-sql');
    for (const s of ['2026-12-10', '2026/12/10', '2026.12.10', '2026-12-10 오후 2:30']) expect(parseDateTime(s), s).not.toBeNull();
    expect(dateLiteral(parseDateTime('2026-12-10')!, false, 'sqlserver')).toBe("'20261210'");
    expect(dateLiteral(parseDateTime('2026-12-10 오후 2:30')!, true, 'sqlserver')).toBe("'2026-12-10T14:30:00'");
    expect(dateLiteral(parseDateTime('2026-12-10')!, false, 'oracle')).toBe("DATE '2026-12-10'");
    for (const x of ['20261210', '2026-12-10T14:30:00', '1,234,567', "O''Neil", '`이름`', '"이름"', '[이름]', '0012', '01012345678', '1012345678']) expect(text, x).toContain(x);
    expect(parseNumber('1,234,567')!.text).toBe('1234567');
    for (const s of ['0012', '01012345678']) expect(parseNumber(s)).toBeNull();
    expect(stringLiteral("O'Neil", { dialect: 'mysql', backslash: true, nPrefix: true })).toBe("'O''Neil'");
    expect(stringLiteral('a\\b', { dialect: 'mysql', backslash: true, nPrefix: true })).toBe("'a\\\\b'");
    expect(stringLiteral('가', { dialect: 'sqlserver', backslash: true, nPrefix: true })).toBe("N'가'");
    expect(['mysql', 'postgresql', 'sqlserver'].map((d) => quoteIdent('이름', d as 'mysql', 'auto'))).toEqual(['`이름`', '"이름"', '[이름]']);
    for (const w of ['order', 'user']) expect(quoteIdent(w, 'mysql', 'auto')).toBe('`' + w + '`');
    expect(SQLSERVER_MAX_ROWS).toBe(1000);
    expect(text).toContain('1,000행');
    expect(defaultSqlOptions.batch).toBe(500);
    expect(text).toContain('500행');
    const col = (v: string) => inferColumns(['c'], [[v]], { emptyAs: 'null', nullTokens: true, trim: false })[0];
    expect([sqlType(col('3000000000'), 'integer', 'mysql'), sqlType(col('1'), 'integer', 'mysql')]).toEqual(['BIGINT', 'INT']);
    expect(sqlType(col('x'.repeat(1001)), 'text', 'mysql')).toBe('TEXT');
    expect(sqlType(col('x'.repeat(4001)), 'text', 'oracle')).toBe('CLOB');
    expect(sqlType(col('x'.repeat(4001)), 'text', 'sqlserver')).toBe('NVARCHAR(MAX)');
    // CP949 파일을 알아서 읽는다
    expect(decodeTextFile(encodeCp949('이름\n홍길동')!).encoding).toBe('cp949');
    const ui = readFileSync('src/features/dev/CsvSqlTool.tsx', 'utf8');
    expect(ui).toContain('SHOW_MAX = 300_000');
    expect(text).toContain('300,000자');
    for (const label of ['첫 줄은 컬럼 이름', '컬럼', 'SQL 컬럼 이름', '값 처리', '한 INSERT 문에 넣을 행 수', '트랜잭션으로 감싸기', 'CREATE TABLE도 만들기', '.sql로 저장', '필요할 때만', '항상', "빈 문자열('')로 넣기", '빈 칸', 'NULL·\\N이라고 적힌 칸은 NULL로', '백슬래시(\\)를 \\\\로 이스케이프']) {
      expect(ui, label).toContain(label);
      expect(text, label).toContain(label);
    }
  });

  it('정규식 테스터: SQL 변환 예시, 한도 숫자, 예시 이름, 화면 이름', () => {
    const text = all('dev/regex');
    const sql = (p: string, f: string, d: Parameters<typeof toSqlRegex>[2]) => toSqlRegex(p, f, d, 'c');
    expect(sql('\\d', '', 'mysql').sql).toBe("WHERE REGEXP_LIKE(c, '\\\\d', 'c')");
    expect(text).toContain("'\\\\d'");
    expect(sql('a', 'ims', 'mysql').sql).toContain("'imn'");
    expect(sql('a', 'i', 'mariadb').pattern.startsWith('(?i)')).toBe(true);
    expect(sql('a', '', 'mariadb').pattern.startsWith('(?-i)')).toBe(true);
    expect(sql('a', 'ms', 'mariadb').pattern.startsWith('(?ms-i)')).toBe(true);
    expect([sql('a', '', 'postgresql').pattern, sql('a', 'm', 'postgresql').pattern, sql('a', 'ms', 'postgresql').pattern]).toEqual(['(?p)a', '(?n)a', '(?w)a']);
    expect(sql('a', 'i', 'postgresql').sql).toContain(' ~* ');
    expect(sql('\\bx\\b', '', 'postgresql').pattern).toBe('(?p)\\yx\\y');
    expect(sql('(?<y>a)', '', 'postgresql').pattern).toBe('(?p)(a)');
    expect(sql('(?:a)', '', 'oracle').pattern).toBe('(a)');
    expect(sql('a', 'ims', 'oracle').sql).toContain("'imn'");
    for (const p of ['(?=a)', '(?<=a)', '\\ba']) expect(sql(p, '', 'oracle').notes.some((n) => n.level === 'error'), p).toBe(true);
    expect(sql('\\p{L}', 'u', 'postgresql').notes.some((n) => n.level === 'error')).toBe(true);
    expect(sql('(?<a>x)\\k<a>', '', 'postgresql').notes.some((n) => n.level === 'error')).toBe(true);
    expect(sql('(?<=a+)b', '', 'mysql').notes.some((n) => n.level === 'error')).toBe(true);
    expect(sql('(?<=a|bc)d', '', 'mariadb').notes.some((n) => n.level === 'error')).toBe(true);
    expect(sql('\\d', '', 'mysql').notes.some((n) => n.text.includes('유니코드 숫자'))).toBe(true);
    // 치환 기호
    expect((runRegex('(?<n>a)(b)', 'g', 'ab', '$2$<n>[$&]') as RunResult).replaced).toBe('ba[ab]');
    // 한도
    const ui = readFileSync('src/features/dev/RegexTester.tsx', 'utf8');
    const lib = readFileSync('src/lib/regex.ts', 'utf8');
    expect(ui).toContain('TIMEOUT_MS = 2000');
    expect(text).toContain('2초');
    expect(ui).toContain('VIEW_MAX = 200_000');
    expect(ui).toContain('TABLE_MAX = 200;');
    expect(lib).toContain('countLimit = 100_000');
    for (const x of ['200,000자', '200개', '100,000개']) expect(text).toContain(x);
    for (const l of ['이메일', '휴대폰 번호', 'IPv4 주소', '슬로 쿼리 로그']) {
      expect(REGEX_EXAMPLES.some((e) => e.label.startsWith(l)), l).toBe(true);
      expect(text).toContain(l);
    }
    for (const label of ['자주 쓰는 패턴 넣기', '치환해 보기', '바꿀 문자열', 'SQL 조건으로 옮기기', '컬럼 이름', '멈췄어요']) {
      expect(ui, label).toContain(label);
      expect(text, label).toContain(label);
    }
  });

  it('YAML ↔ JSON: 1.1/1.2 예시 값, 큰 정수, 별칭 한도, 화면 이름', () => {
    const text = all('dev/yaml-json');
    const v12 = (s: string) => YAML.parse(s, { version: '1.2' });
    const v11 = (s: string) => YAML.parse(s, { version: '1.1' });
    expect([v12('country: NO').country, v11('country: NO').country]).toEqual(['NO', false]);
    expect([v12('mode: 0755').mode, v11('mode: 0755').mode]).toEqual([755, 493]);
    expect(v11('t: 190:20:30').t).toBe(190 * 3600 + 20 * 60 + 30);
    expect(v11('d: 2026-12-10').d).toBeInstanceOf(Date);
    for (const s of ['y', 'n', 'yes', 'no', 'on', 'off']) expect(typeof v11(`v: ${s}`).v, s).toBe('boolean');
    for (const s of ['yes', 'NO', '0755', '2026-12-10', '1:30']) {
      expect(isAmbiguous(s), s).toBe(true);
      expect(text).toContain(`"${s}"`);
    }
    expect(Number.MAX_SAFE_INTEGER.toLocaleString('en-US')).toBe('9,007,199,254,740,991');
    expect(text).toContain('9,007,199,254,740,991');
    const big = jsonToYaml('{"id": 12345678901234567890}', { indent: 2, sortKeys: false, safe: true, splitDocs: false });
    expect(big.ok && big.yaml).toBe('id: 12345678901234567890\n');
    expect(text).toContain('12345678901234567890');
    const y = yamlToJson('id: 12345678901234567890', '1.2', 'min');
    expect(y.ok && y.text).toBe('{"id":12345678901234567890}');
    const bomb = yamlToJson(['a: &a [x,x,x,x,x,x,x,x,x,x,x]', 'b: &b [*a,*a,*a,*a,*a,*a,*a,*a,*a,*a,*a]', 'c: [*b,*b,*b,*b,*b,*b,*b,*b,*b,*b,*b]'].join('\n'), '1.2', 2);
    expect(bomb.ok).toBe(false);
    expect(text).toContain('100개까지만');
    const ui = readFileSync('src/features/dev/YamlJsonTool.tsx', 'utf8');
    for (const label of ['YAML → JSON', 'JSON → YAML', 'YAML 버전', '키 정렬', 'YAML 1.1 파서에서도 같은 값으로 (따옴표)', '최상위 배열을 --- 문서로 나누기', '결과 복사', '⇄ 결과를 입력으로', 'YAML 1.1과 1.2에서 다르게 읽히는 값']) {
      expect(ui, label).toContain(label);
      expect(text, label).toContain(label);
    }
  });

  it('유니코드 이스케이프: 형식 예시, 서로게이트, 화면 이름', () => {
    const text = all('dev/unicode-escape');
    const e = (s: string, f: Parameters<typeof escapeText>[1]) => escapeText(s, f, { all: false, lowercase: false }).text;
    expect(ESCAPE_FORMATS.length).toBe(11);
    expect(text).toContain('11가지 형식');
    const shown: [string, string][] = [
      [e('가', 'pg'), "U&'\\AC00'"],
      [e('가', 'oracle'), "UNISTR('\\AC00')"],
      [e('가', 'mssql'), 'NCHAR(44032)'],
      [e('가', 'mysql'), "_utf8mb4 X'EAB080'"],
      [e('😀', 'js'), '\\uD83D\\uDE00'],
      [e('😀', 'es6'), '\\u{1F600}'],
      [e('😀', 'python'), '\\U0001F600'],
      [e('😀', 'pg'), "U&'\\+01F600'"],
      [e('é', 'python'), '\\u00E9'],
    ];
    for (const [got, want] of shown) {
      expect(got).toBe(want);
      expect(text).toContain(want.replace(/^U&'(.*)'$/, '$1'));
    }
    const u = (s: string) => unescapeText(s, { controls: true, css: false }).text;
    expect(u('\\xEA\\xB0\\x80')).toBe('가');
    expect(u('\\xE9')).toBe('é');
    expect(u('\\uD83D\\uDE00')).toBe('😀');
    expect(unescapeText('\\uD83D', { controls: true, css: false }).lone).toBe(1);
    expect(u('C:\\new')).toBe('C:\new');
    expect(unescapeText('C:\\dev', { controls: false, css: true }).text).not.toBe('C:\\dev');
    expect(u('&amp;&lt;&gt;&quot;&apos;&nbsp;&copy;')).toBe('&<>"\'\u00a0&copy;');
    expect(text).toContain('여섯 가지');
    expect(e('a\\b', 'js')).toBe('a\\\\b');
    const ui = readFileSync('src/features/dev/UnicodeEscapeTool.tsx', 'utf8');
    for (const label of ['글 → 이스케이프', '이스케이프 → 글', '모든 글자 바꾸기', '16진수 소문자', '\\n·\\t 같은 이스케이프도 풀기', 'CSS 이스케이프(\\AC00)도 풀기']) {
      expect(ui, label).toContain(label);
      expect(text, label).toContain(label);
    }
    expect(readFileSync('src/components/ui/CopyButton.tsx', 'utf8')).toContain('복사'); // 카드마다 '복사' 버튼
    expect(text).toContain('JavaScript·JSON·Java (.properties)');
    expect(ESCAPE_FORMATS.find((f) => f.id === 'js')!.label).toBe('JavaScript·JSON·Java (.properties)');
  });

  it('비밀번호 생성기: 비트 수, 기호 세트, 정책 예시, 화면 이름', () => {
    const text = all('dev/password');
    const bits = (length: number) => log2Big(countPasswords({ ...defaultPasswordOptions, length }));
    expect(charSets(defaultPasswordOptions).pool.length).toBe(90);
    expect(text).toContain('90종');
    expect(bits(16).toFixed(1)).toBe('103.6');
    expect(text).toContain('103.6비트');
    expect([bits(12), bits(16), bits(20)].map((b) => b.toFixed(1))).toEqual(['77.4', '103.6', '129.7']);
    for (const x of ['12자는 약 77.4비트', '16자는 약 103.6비트', '20자는 약 129.7비트']) expect(text).toContain(x);
    expect(defaultPasswordOptions.length).toBe(16);
    expect(SYMBOL_PRESETS.url.chars).toBe('-._~');
    expect(SYMBOL_PRESETS.oracle.chars).toBe('_$#');
    for (const c of ['"', "'", '\\', '`']) expect(SYMBOL_PRESETS.common.chars).not.toContain(c);
    expect(checkPassword('Abcdefg1!').mysqlMedium).toBe(true);
    expect(checkPassword('abcdefg1!').mysqlMedium).toBe(false);
    expect(checkPassword('Ab1-x.y_z~').urlSafe).toBe(true);
    expect(checkPassword('a@b').urlSafe).toBe(false);
    expect(checkPassword('A#1').optionFileSafe).toBe(false);
    const ui = readFileSync('src/features/dev/PasswordTool.tsx', 'utf8');
    expect(ui).toContain('min={4} max={128}');
    expect(ui).toContain('min={1} max={20}');
    expect(ui).toContain('RATE = 1e12');
    for (const label of ['다시 만들기', '모두 복사', '고른 종류마다 하나 이상', '첫 글자는 영문자로', '헷갈리는 글자 빼기', '직접 입력']) {
      expect(ui, label).toContain(label);
      expect(text, label).toContain(label);
    }
    // 배지는 'MySQL MEDIUM {통과|미달}'로 나뉘어 있다
    expect(ui).toContain("MySQL MEDIUM {c.mysqlMedium ? '통과' : '미달'}");
    expect(text).toContain('MySQL MEDIUM 통과');
    for (const k of ['common', 'url', 'oracle'] as const) {
      const name = SYMBOL_PRESETS[k].label.replace(/ \(.*\)$/, '');
      expect(text, name).toContain(name);
    }
  });

  it('chmod 계산기: 본문 예시를 계산기로 다시 계산', () => {
    const text = all('dev/chmod');
    expect(toRwx(0o775)).toBe('rwxrwxr-x');
    expect(toRwx(0o2775)).toBe('rwxrwsr-x');
    expect(text).toContain('2775는 775(rwxrwxr-x)에 setgid를 켠 것이라 ls -l에는 rwxrwsr-x로 보여요');
    expect(parseRwx('drwxr-x---.')).toEqual({ mode: 0o750, type: 'd' });
    expect(text).toContain('drwxr-x---.');
    // 디렉터리 setgid 보존
    expect(applyMode(0o2755, '755', true)).toBe(0o2755);
    for (const m of ['00755', '=755', '-6000', 'g-s']) expect(applyMode(0o2755, m, true), m).toBe(0o755);
    expect(applyMode(0o2755, '755', false)).toBe(0o755);
    for (const x of ['chmod 00755', 'chmod =755', 'chmod -6000', 'chmod g-s', '2755가 그대로 남아요']) expect(text).toContain(x);
    // umask
    expect(applyMode(0o444, '+w', false, 0o022)).toBe(0o644);
    expect(applyMode(0o444, 'a+w', false, 0o022)).toBe(0o666);
    expect(umaskResult(0o022)).toEqual({ file: 0o644, dir: 0o755 });
    expect(umaskResult(0o027)).toEqual({ file: 0o640, dir: 0o750 });
    expect(text).toContain('umask 027이면 640과 750');
    expect(text).toContain('3,000건(틀린 모드 113건 포함)');
    const tests = readFileSync('tests/chmod.test.ts', 'utf8');
    expect(tests).toContain('무작위 3,000건(틀린 모드 113건 포함)');
    // 프리셋 문구 = 화면
    const ui = readFileSync('src/features/dev/ChmodTool.tsx', 'utf8');
    for (const [mode, label] of [['0o644', '일반 파일'], ['0o600', 'SSH 개인 키·~/.my.cnf·~/.pgpass'], ['0o700', '~/.ssh·PostgreSQL 데이터 디렉터리'], ['0o750', 'PostgreSQL 데이터 디렉터리(그룹 읽기)'], ['0o2775', '공유 디렉터리(setgid)'], ['0o1777', '/tmp (sticky)']]) {
      expect(ui, label).toContain(`mode: ${mode}, dir:`);
      expect(ui, label).toContain(`label: '${label}'`);
    }
    for (const label of ['8진수', 'rwx 또는 ls -l 첫 칸', 'chmod 모드 적용해 보기', '이 결과를 위에 반영', 'umask로 새로 만들 때 권한', '기타 사용자도 쓸 수 있어요']) expect(text, label).toContain(label);
    for (const label of ['8진수', 'rwx 또는 ls -l 첫 칸', 'chmod 모드 적용해 보기', '이 결과를 위에 반영', 'umask로 새로 만들 때 권한']) expect(ui, label).toContain(label);
    expect(readFileSync('src/lib/chmod.ts', 'utf8')).toContain('기타 사용자도 쓸 수 있어요');
  });

  it('진법 변환기: 본문 예시를 계산기로 다시 계산', () => {
    const text = all('dev/radix');
    const p = (s: string, b: number | 'auto' = 'auto') => parseRadix(s, b) as Parsed;
    expect(p("X'0FFF'").value).toBe(4095n);
    expect(p("B'101'").value).toBe(5n);
    expect(p('1,234,567').value).toBe(1234567n);
    expect(p('0xFFFF_FFFF').value).toBe(0xffffffffn);
    expect(p('0755')).toMatchObject({ value: 755n, leadingZero: true });
    expect(toBase(widthInfo(-1n, 32).pattern!, 16, true)).toBe('FFFFFFFF');
    expect(widthInfo(0xffffffffn, 32).asSigned).toBe(-1n);
    expect(widthInfo(0xffn, 8).asSigned).toBe(-1n);
    for (const x of ['-1은 32비트에서 FFFFFFFF', '0xFFFFFFFF를 부호 있는 32비트로 읽으면 -1']) expect(text).toContain(x);
    expect(setBits(161n)).toEqual([0, 5, 7]);
    expect(text).toContain('161이면 비트 0·5·7이 켜져 있어서 1 + 32 + 128');
    expect(p('zz', 36).value).toBe(1295n);
    expect(text).toContain("CONV(\\'zz\\', 36, 10) → 1295".replace(/\\'/g, "'"));
    // SQL 문구 = 계산기가 만드는 SQL
    const sql = (s: string, db: string) => sqlConversions(p(s)).find((g) => g.db === db)!;
    expect(sql('0xff', 'mysql').lines.map((l) => l.sql)).toContain("SELECT CONV('ff', 16, 10);");
    expect(sql('0xff', 'mysql').lines.map((l) => l.sql)).toContain('SELECT 0xFF + 0;');
    expect(sql('-1', 'postgresql').lines.find((l) => l.sql === 'SELECT to_hex(-1);')?.result).toBe('ffffffff');
    expect(sql('-9223372036854775807', 'postgresql').lines.find((l) => l.sql.startsWith('SELECT to_hex'))?.result).toBe('8000000000000001');
    expect(sql('255', 'oracle').lines[0].sql).toBe("SELECT TO_CHAR(255, 'FMXX') FROM dual;");
    expect(sql('255', 'oracle').lines[1].sql).toBe("SELECT TO_NUMBER('FF', 'XX') FROM dual;");
    expect(sql('255', 'postgresql').lines.map((l) => l.sql)).toContain("SELECT ('x' || lpad('ff', 16, '0'))::bit(64)::bigint;");
    expect(sql('18446744073709551616', 'mysql').unavailable).toContain("CONV('FFFFFFFFFFFFFFFFFF', 16, 10) → 18446744073709551615");
    for (const x of ["CONV('FFFFFFFFFFFFFFFFFF', 16, 10)이 18446744073709551615", "CONV('0x1f', 16, 10)은 0", 'to_hex(-1)은 integer라 ffffffff', "('x' || lpad('ff', 16, '0'))::bit(64)::bigint", "TO_NUMBER('FF', 'XX')"]) expect(text, x).toContain(x);
    expect(text).toContain('값 26개에서 나온 SQL 178줄');
    expect(readFileSync('src/lib/radix.ts', 'utf8')).toContain('26개 값에서 나온 178줄');
    expect(mysqlFit(127n).signed).toBe('TINYINT');
    // 화면 이름
    const ui = readFileSync('src/features/dev/RadixTool.tsx', 'utf8');
    for (const label of ['변환할 수', '자릿수 묶어 보기', '비트 폭과 2의 보수', 'SQL로 바꾸기', '붙여 복사', "label: '직접'", "label: '자동'", "label: '8진'"]) expect(ui, label).toContain(label);
    for (const label of ["'변환할 수'", "'자릿수 묶어 보기'", "'비트 폭과 2의 보수'", "'SQL로 바꾸기'", "'0x 붙여 복사'", "'직접'", "'자동'", "'8진'", "'켜진 비트'"]) expect(text, label).toContain(label);
    expect(ui).toContain('켜진 비트');
  });
});

describe('본문은 빌드 시점에만 쓴다', () => {
  // src/features, src/components(React), src/workers에서 content.ts·seo.ts를 import하면 브라우저 번들에 들어간다
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? files(p) : [p];
    });
  it('클라이언트 코드가 content.ts·seo.ts를 import하지 않는다', () => {
    for (const f of [...files('src/features'), ...files('src/components'), ...files('src/workers')].filter((f) => /\.(tsx?|jsx?)$/.test(f))) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/tools\/(content|seo)['"]/);
    }
  });
  it('FAQPage 구조화 데이터는 만들지 않는다', () => {
    expect(readFileSync('src/lib/structuredData.ts', 'utf8')).not.toMatch(/'@type':\s*'FAQPage'/);
  });
  it('대상 도구가 registry에 있다', () => {
    for (const k of TARGETS) {
      const [c, s] = k.split('/');
      expect(getTool(c as CategoryId, s).status).toBe('ready');
    }
  });
});
