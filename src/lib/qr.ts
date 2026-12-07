// QR코드 만들기·읽기. 만들기는 qrcode, 읽기는 jsQR. 둘 다 DOM 없이 동작한다.
import QRCode from 'qrcode';
import jsQR from 'jsqr';

export type EcLevel = 'L' | 'M' | 'Q' | 'H';
export const EC_LABEL: Record<EcLevel, string> = { L: 'L (7%)', M: 'M (15%)', Q: 'Q (25%)', H: 'H (30%)' };

// ── 내용 만들기 ───────────────────────────────

/** Wi-Fi·MECARD 값의 특수문자 \ ; , : " 앞에 역슬래시 */
const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');

export type WifiAuth = 'WPA' | 'WEP' | 'nopass';
export function wifiPayload(w: { ssid: string; password: string; auth: WifiAuth; hidden?: boolean }): string {
  if (!w.ssid) throw new Error('Wi-Fi 이름(SSID)을 입력해 주세요');
  const pw = w.auth === 'nopass' ? '' : `P:${esc(w.password)};`;
  return `WIFI:T:${w.auth};S:${esc(w.ssid)};${pw}${w.hidden ? 'H:true;' : ''};`;
}

export interface Contact {
  name: string;
  org?: string;
  title?: string;
  tel?: string;
  email?: string;
  url?: string;
}
/** vCard 3.0 (아이폰·안드로이드 기본 카메라에서 연락처 추가로 열림) */
export function vcardPayload(c: Contact): string {
  if (!c.name.trim()) throw new Error('이름을 입력해 주세요');
  const v = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${v(c.name)}`, `N:${v(c.name)};;;;`];
  if (c.org) lines.push(`ORG:${v(c.org)}`);
  if (c.title) lines.push(`TITLE:${v(c.title)}`);
  if (c.tel) lines.push(`TEL;TYPE=CELL:${c.tel.replace(/[^\d+]/g, '')}`);
  if (c.email) lines.push(`EMAIL:${c.email}`);
  if (c.url) lines.push(`URL:${c.url}`);
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export const smsPayload = (tel: string, body: string) => `SMSTO:${tel.replace(/[^\d+]/g, '')}:${body}`;
export const mailPayload = (to: string, subject: string, body: string) => {
  const q = [subject && `subject=${encodeURIComponent(subject)}`, body && `body=${encodeURIComponent(body)}`].filter(Boolean).join('&');
  return `mailto:${to}${q ? `?${q}` : ''}`;
};

// ── QR 생성 ──────────────────────────────────

export interface QrMatrix {
  size: number;
  version: number;
  /** size*size, 1이면 검은 칸 */
  modules: Uint8Array;
}

export function makeQr(text: string, ec: EcLevel): QrMatrix {
  if (!text) throw new Error('QR코드에 넣을 내용을 입력해 주세요');
  try {
    const q = QRCode.create(text, { errorCorrectionLevel: ec });
    return { size: q.modules.size, version: q.version, modules: Uint8Array.from(q.modules.data as unknown as ArrayLike<number>) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/too big/i.test(msg)) throw new Error(`내용이 너무 길어요 (${new TextEncoder().encode(text).length}바이트). 오류 복원 수준을 낮추거나 내용을 줄여 주세요`);
    throw new Error(msg);
  }
}

export interface QrStyle {
  /** 한 칸의 픽셀 크기 */
  scale: number;
  /** 여백(칸 수). 표준 권장 4 */
  margin: number;
  dark: string;
  light: string;
}

/** SVG 문자열 (가로줄 단위 path로 합쳐서 용량을 줄인다) */
export function qrToSvg(m: QrMatrix, s: QrStyle): string {
  const total = m.size + s.margin * 2;
  let d = '';
  for (let y = 0; y < m.size; y++) {
    for (let x = 0; x < m.size; ) {
      if (!m.modules[y * m.size + x]) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < m.size && m.modules[y * m.size + x + run]) run++;
      d += `M${x + s.margin} ${y + s.margin}h${run}v1h-${run}z`;
      x += run;
    }
  }
  const px = total * s.scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${s.light}"/><path fill="${s.dark}" d="${d}"/></svg>`;
}

const hexToRgba = (hex: string): [number, number, number, number] => {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16), f.length >= 8 ? parseInt(f.slice(6, 8), 16) : 255];
};

/** RGBA 픽셀 (canvas putImageData나 테스트에서 jsQR로 되읽기용) */
export function qrToRgba(m: QrMatrix, s: QrStyle): { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> } {
  const total = (m.size + s.margin * 2) * s.scale;
  const data = new Uint8ClampedArray(total * total * 4);
  const dark = hexToRgba(s.dark);
  const light = hexToRgba(s.light);
  for (let py = 0; py < total; py++) {
    const my = Math.floor(py / s.scale) - s.margin;
    for (let px = 0; px < total; px++) {
      const mx = Math.floor(px / s.scale) - s.margin;
      const on = mx >= 0 && my >= 0 && mx < m.size && my < m.size && m.modules[my * m.size + mx] === 1;
      data.set(on ? dark : light, (py * total + px) * 4);
    }
  }
  return { width: total, height: total, data };
}

/** 전경·배경 밝기 대비. 낮으면 휴대폰이 못 읽는다 (WCAG 대비율 공식) */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = hexToRgba(hex).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// ── QR 읽기 ──────────────────────────────────

export interface ReadResult {
  text: string;
  /** UTF-8이 아니어서 EUC-KR로 풀었는지 */
  charset: 'utf-8' | 'euc-kr' | 'raw';
}

/** RGBA 픽셀에서 QR 읽기. 못 찾으면 null. 밝은 바탕에 어두운 QR, 반전된 QR 둘 다 시도 */
export function readQr(data: Uint8ClampedArray, width: number, height: number): ReadResult | null {
  const r = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
  if (!r) return null;
  const bytes = Uint8Array.from(r.binaryData);
  for (const cs of ['utf-8', 'euc-kr'] as const) {
    try {
      return { text: new TextDecoder(cs, { fatal: true }).decode(bytes), charset: cs };
    } catch {
      /* 다음 문자셋 */
    }
  }
  return { text: r.data, charset: 'raw' };
}

export type Parsed =
  | { kind: 'url'; url: string; host: string }
  | { kind: 'wifi'; ssid: string; password: string; auth: string; hidden: boolean }
  | { kind: 'vcard'; name: string; tel?: string; email?: string; org?: string }
  | { kind: 'tel' | 'sms' | 'mail'; value: string }
  | { kind: 'text' };

/** 'a\;b' 같은 이스케이프를 지키면서 ;로 나눈 key:value */
function splitFields(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  let cur = '';
  const parts: string[] = [];
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\' && i + 1 < body.length) {
      cur += body[++i];
    } else if (c === ';') {
      parts.push(cur);
      cur = '';
    } else cur += c;
  }
  if (cur) parts.push(cur);
  for (const p of parts) {
    const k = p.indexOf(':');
    if (k > 0) out[p.slice(0, k).toUpperCase()] = p.slice(k + 1);
  }
  return out;
}

export function parseQrText(text: string): Parsed {
  const t = text.trim();
  if (/^https?:\/\//i.test(t)) {
    try {
      return { kind: 'url', url: t, host: new URL(t).host };
    } catch {
      /* 텍스트로 */
    }
  }
  if (/^WIFI:/i.test(t)) {
    // 값 안의 이스케이프된 ;를 지키려고 직접 나눈다
    const f = splitFields(t.slice(5).replace(/;;$/, ';'));
    return { kind: 'wifi', ssid: f.S ?? '', password: f.P ?? '', auth: f.T || 'nopass', hidden: /^true$/i.test(f.H ?? '') };
  }
  if (/^BEGIN:VCARD/i.test(t)) {
    const get = (k: string) => new RegExp(`^${k}[^:\\n]*:(.*)$`, 'im').exec(t)?.[1]?.trim();
    return { kind: 'vcard', name: get('FN') ?? get('N')?.replace(/;+/g, ' ').trim() ?? '', tel: get('TEL'), email: get('EMAIL'), org: get('ORG') };
  }
  if (/^tel:/i.test(t)) return { kind: 'tel', value: t.slice(4) };
  if (/^(SMSTO|sms):/i.test(t)) return { kind: 'sms', value: t.replace(/^(SMSTO|sms):/i, '') };
  if (/^mailto:/i.test(t)) return { kind: 'mail', value: t.slice(7) };
  return { kind: 'text' };
}
