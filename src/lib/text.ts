// 글자 수 통계

export interface TextStats {
  /** 공백 포함 글자 수 (이모지·결합 문자도 한 글자로) */
  chars: number;
  /** 공백·줄바꿈 제외 글자 수 */
  charsNoSpace: number;
  words: number;
  lines: number;
  /** UTF-8 바이트 (한글 3바이트) */
  utf8Bytes: number;
  /** 완성형(EUC-KR) 기준 바이트 (한글 2바이트, 영문·숫자 1바이트). 문자 메시지·일부 지원서 시스템 기준 */
  eucKrBytes: number;
}

function graphemes(s: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter('ko', { granularity: 'grapheme' });
    return Array.from(seg.segment(s), (x) => x.segment);
  }
  return Array.from(s);
}

export function textStats(input: string): TextStats {
  // 줄바꿈을 \n 하나로 통일 (Windows에서 붙여넣은 \r\n이 두 글자로 세지지 않게)
  const s = input.replace(/\r\n?/g, '\n');
  const g = graphemes(s);
  const trimmed = s.trim();
  let eucKr = 0;
  for (const ch of s) eucKr += ch.codePointAt(0)! <= 0x7f ? 1 : 2;
  return {
    chars: g.length,
    charsNoSpace: g.filter((c) => !/^\s+$/.test(c)).length,
    words: trimmed ? trimmed.split(/\s+/).length : 0,
    lines: s === '' ? 0 : s.split('\n').length,
    utf8Bytes: new TextEncoder().encode(s).length,
    eucKrBytes: eucKr,
  };
}
