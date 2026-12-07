import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyFixes, createOcrWorker, flattenWords, joinLines, recheckKorean, renderScale, tidyText, type OcrWord } from '@/lib/ocr';

describe('줄 정리', () => {
  it('문단 안 줄바꿈은 공백으로, 문단 사이는 유지, 하이픈 단어는 붙임', () => {
    expect(joinLines('첫째 줄\n둘째 줄\n\n새 문단\ninfor-\nmation')).toBe('첫째 줄 둘째 줄\n\n새 문단 information');
    expect(tidyText('a  \n\n\n\nb ')).toBe('a\n\nb');
  });
  it('보정 반영: 그 단어가 있는 줄 안에서만 바꾼다', () => {
    const bbox = { x0: 0, y0: 0, x1: 1, y1: 1 };
    const words: OcrWord[] = [
      { text: '계좌번호', original: 'AZZ', confidence: 86, bbox, lineText: 'AZZ 123' },
      { text: '은행', original: 'Ol', confidence: 80, bbox, lineText: 'Ol 2' },
    ];
    expect(applyFixes('AZZ 표기\nAZZ 123\nOl 2', words)).toBe('AZZ 표기\n계좌번호 123\n은행 2');
  });
  it('렌더 배율: 300dpi, 큰 쪽은 긴 변 4000px로 제한', () => {
    expect(renderScale(595, 842)).toBeCloseTo(300 / 72);
    expect(renderScale(2000, 3000)).toBeCloseTo(4000 / 3000);
  });
});

describe('실제 OCR (node, 로컬 학습 데이터)', () => {
  it('한글·영문·숫자가 섞인 그림', async () => {
    // 화면과 같은 kor·eng best_int 데이터를 한 폴더에 모은다 (네트워크 없이)
    const dir = mkdtempSync(join(tmpdir(), 'ocr-'));
    for (const l of ['kor', 'eng']) copyFileSync(`node_modules/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, join(dir, `${l}.traineddata.gz`));
    const img = readFileSync('tests/fixtures/ocr-ko.png');
    const worker = await createOcrWorker('kor+eng', { paths: { langPath: dir }, cacheMethod: 'none' });
    let kor: Awaited<ReturnType<typeof createOcrWorker>> | undefined;
    try {
      const { data } = await worker.recognize(img, {}, { text: true, blocks: true });
      const text = data.text.replace(/\s+/g, ' ');
      expect(text).toContain('대한민국 헌법 제1조');
      expect(text).toContain('민주공화국');
      expect(text).toContain('Hello OCR 2026-12-08');
      expect(text).toContain('123-456-7890');
      expect(data.confidence).toBeGreaterThan(80);
      // kor+eng는 '계좌번호'를 영어로 잘못 읽는다 → 보정 패스가 고친다
      const words = flattenWords(data.blocks);
      const fixed = await recheckKorean(img, words, async () => {
        kor = await createOcrWorker('kor', { paths: { langPath: dir }, cacheMethod: 'none' });
        await kor.setParameters({ tessedit_pageseg_mode: '7' as never });
        return kor;
      });
      expect(fixed).toBeGreaterThanOrEqual(text.includes('계좌번호') ? 0 : 1);
      expect(applyFixes(data.text, words)).toContain('계좌번호 123-456-7890');
      // 영어 단어는 건드리지 않는다
      expect(applyFixes(data.text, words)).toContain('Hello OCR');
    } finally {
      await worker.terminate();
      await kor?.terminate();
    }
  }, 60_000);
});
