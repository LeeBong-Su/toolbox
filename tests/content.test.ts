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
import { addDays, addMonths, daysBetween, diffYMD, formatYMD, internationalAge, nextBirthday, yearAge } from '@/lib/date';
import { textStats } from '@/lib/text';

/** 1차 대상 (이 순서로 작업) */
const TARGETS = ['pdf/merge', 'pdf/split', 'image/heic', 'calc/salary', 'date/age', 'text/count', 'image/convert', 'pdf/to-image', 'pdf/image-to-pdf', 'date/calculator'];
const CALCULATORS = ['calc/salary', 'date/age', 'date/calculator'];
const MIN_CHARS = 600;

const all = (k: string) => {
  const c = toolContent[k];
  return [...c.howTo, ...c.features, ...(c.basis ?? []), ...c.cautions, ...c.faq.flatMap((f) => [f.q, f.a])].join('\n');
};

describe('본문 구성', () => {
  it('대상 10쪽 모두 본문이 있고, 사용 가능한 도구에만 있다', () => {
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
