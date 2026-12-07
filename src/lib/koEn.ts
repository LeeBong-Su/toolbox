// 한/영 자판 오타 변환 (두벌식 표준)
// 영→한: 'dkssud' → '안녕' (자모를 모아 음절로 조합)
// 한→영: '안녕' → 'dkssud' (음절을 자모로 풀어 자판 키로)

const KEY_TO_JAMO: Record<string, string> = {
  q: 'ㅂ', w: 'ㅈ', e: 'ㄷ', r: 'ㄱ', t: 'ㅅ', y: 'ㅛ', u: 'ㅕ', i: 'ㅑ', o: 'ㅐ', p: 'ㅔ',
  a: 'ㅁ', s: 'ㄴ', d: 'ㅇ', f: 'ㄹ', g: 'ㅎ', h: 'ㅗ', j: 'ㅓ', k: 'ㅏ', l: 'ㅣ',
  z: 'ㅋ', x: 'ㅌ', c: 'ㅊ', v: 'ㅍ', b: 'ㅠ', n: 'ㅜ', m: 'ㅡ',
  Q: 'ㅃ', W: 'ㅉ', E: 'ㄸ', R: 'ㄲ', T: 'ㅆ', O: 'ㅒ', P: 'ㅖ',
};
const JAMO_TO_KEY: Record<string, string> = Object.fromEntries(Object.entries(KEY_TO_JAMO).map(([k, v]) => [v, k]));

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** 겹모음·겹받침: 두 자모 → 하나 */
const VOWEL_PAIR: Record<string, string> = { ㅗㅏ: 'ㅘ', ㅗㅐ: 'ㅙ', ㅗㅣ: 'ㅚ', ㅜㅓ: 'ㅝ', ㅜㅔ: 'ㅞ', ㅜㅣ: 'ㅟ', ㅡㅣ: 'ㅢ' };
const FINAL_PAIR: Record<string, string> = { ㄱㅅ: 'ㄳ', ㄴㅈ: 'ㄵ', ㄴㅎ: 'ㄶ', ㄹㄱ: 'ㄺ', ㄹㅁ: 'ㄻ', ㄹㅂ: 'ㄼ', ㄹㅅ: 'ㄽ', ㄹㅌ: 'ㄾ', ㄹㅍ: 'ㄿ', ㄹㅎ: 'ㅀ', ㅂㅅ: 'ㅄ' };
const SPLIT: Record<string, string> = Object.fromEntries([...Object.entries(VOWEL_PAIR), ...Object.entries(FINAL_PAIR)].map(([pair, one]) => [one, pair]));

const isVowel = (j: string) => JUNG.includes(j);

export interface KoEnOptions {
  /** Caps Lock 상태로 친 글: 대문자를 소문자로 보고 변환 (쌍자음 ㄲ·ㄸ 등은 안 나옴) */
  capsLock?: boolean;
}

/** 영문 자판으로 친 글 → 한글 */
export function enToKo(input: string, opt: KoEnOptions = {}): string {
  const text = opt.capsLock ? input.toLowerCase() : input;
  let out = '';
  let cho = '';
  let jung = '';
  let jong = '';

  const flush = () => {
    if (cho && jung) out += String.fromCharCode(0xac00 + (CHO.indexOf(cho) * 21 + JUNG.indexOf(jung)) * 28 + JONG.indexOf(jong));
    else out += cho + jung + jong;
    cho = jung = jong = '';
  };

  for (const ch of text) {
    // 대문자인데 쌍자음·ㅒ·ㅖ가 아닌 키(A, S 등)는 소문자와 같은 자모
    const j = KEY_TO_JAMO[ch] ?? KEY_TO_JAMO[ch.toLowerCase()];
    if (!j || !/[a-z]/i.test(ch)) {
      flush();
      out += ch;
      continue;
    }
    if (isVowel(j)) {
      if (jong) {
        // 받침이 다음 글자의 초성으로 넘어간다 (겹받침이면 뒤쪽 자음만)
        const split = SPLIT[jong];
        let next: string;
        if (split) {
          jong = split[0];
          next = split[1];
        } else {
          next = jong;
          jong = '';
        }
        flush();
        cho = next;
        jung = j;
      } else if (cho && !jung) {
        jung = j;
      } else if (jung && VOWEL_PAIR[jung + j]) {
        jung = VOWEL_PAIR[jung + j];
      } else {
        flush();
        jung = j;
      }
    } else {
      if (!cho && !jung) {
        cho = j;
      } else if (cho && !jung) {
        flush();
        cho = j;
      } else if (jung && !jong) {
        // 모음만 있는 글자(ㅏ)에는 받침을 붙이지 않는다. ㄸ·ㅃ·ㅉ은 받침이 될 수 없다
        if (cho && JONG.includes(j)) jong = j;
        else {
          flush();
          cho = j;
        }
      } else if (jong && FINAL_PAIR[jong + j]) {
        jong = FINAL_PAIR[jong + j];
      } else {
        flush();
        cho = j;
      }
    }
  }
  flush();
  return out;
}

/** 자모 하나 → 자판 키 (겹자모는 두 키) */
const jamoKeys = (j: string): string => JAMO_TO_KEY[j] ?? (SPLIT[j] ? [...SPLIT[j]].map((x) => JAMO_TO_KEY[x]).join('') : j);

/** 한글 자판으로 친 글 → 영문 */
export function koToEn(input: string): string {
  let out = '';
  for (const ch of input) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const s = code - 0xac00;
      out += jamoKeys(CHO[Math.floor(s / 588)]) + jamoKeys(JUNG[Math.floor((s % 588) / 28)]) + jamoKeys(JONG[s % 28]);
    } else if (code >= 0x3131 && code <= 0x3163) {
      out += jamoKeys(ch);
    } else {
      out += ch;
    }
  }
  return out;
}

export type Direction = 'auto' | 'en-ko' | 'ko-en';

/** 한글(음절·자모)이 있으면 한→영, 없으면 영→한 */
export const detectDirection = (s: string): 'en-ko' | 'ko-en' => (/[\u3131-\u3163\uac00-\ud7a3]/.test(s) ? 'ko-en' : 'en-ko');

export function convertKoEn(input: string, dir: Direction, opt: KoEnOptions = {}): { text: string; dir: 'en-ko' | 'ko-en' } {
  const d = dir === 'auto' ? detectDirection(input) : dir;
  return { text: d === 'en-ko' ? enToKo(input, opt) : koToEn(input), dir: d };
}
