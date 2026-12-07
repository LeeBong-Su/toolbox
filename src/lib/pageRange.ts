// 페이지 범위 문자열 파싱: "1-3, 5, 8-" → [[0,1,2],[4],[7,...,끝]] (0부터 시작하는 인덱스)

export function parsePageRanges(input: string, total: number): number[][] {
  const groups: number[][] = [];
  const tokens = input.split(',').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) throw new Error('페이지 범위를 입력해 주세요 (예: 1-3, 5, 8-)');
  const check = (n: number, tok: string) => {
    if (n < 1 || n > total) throw new Error(`'${tok}': 페이지는 1~${total} 사이여야 해요`);
  };
  for (const tok of tokens) {
    let m: RegExpExecArray | null;
    if ((m = /^(\d+)$/.exec(tok))) {
      const n = Number(m[1]);
      check(n, tok);
      groups.push([n - 1]);
    } else if ((m = /^(\d*)\s*[-~]\s*(\d*)$/.exec(tok)) && (m[1] || m[2])) {
      // 열린 범위 허용: "-3" = 1~3, "8-" = 8~끝. 역순("5-3")이면 거꾸로 추출
      const a = m[1] ? Number(m[1]) : 1;
      const b = m[2] ? Number(m[2]) : total;
      check(a, tok);
      check(b, tok);
      const step = a <= b ? 1 : -1;
      const g: number[] = [];
      for (let i = a; step > 0 ? i <= b : i >= b; i += step) g.push(i - 1);
      groups.push(g);
    } else {
      throw new Error(`'${tok}'을(를) 이해하지 못했어요. 예: 1-3, 5, 8-`);
    }
  }
  return groups;
}
