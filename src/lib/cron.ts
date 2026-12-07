// cron 표현식 해석: 필드 풀이, 한국어 설명(cronstrue), 다음 실행 시각(croner)
import { Cron } from 'croner';
import cronstrue from 'cronstrue';
import 'cronstrue/locales/ko.js';

const MACROS: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

const FIELD_5 = ['분', '시', '일', '월', '요일'] as const;
const FIELD_6 = ['초', '분', '시', '일', '월', '요일'] as const;

export interface CronField {
  name: string;
  value: string;
  /** 사람이 읽는 풀이 */
  meaning: string;
}

export interface CronAnalysis {
  /** 매크로를 펼친 실제 표현식 */
  expanded: string;
  fields: CronField[];
  description: string;
  /** 일·요일이 둘 다 지정돼 '둘 중 하나만 맞아도' 실행되는 경우 */
  domOrDow: boolean;
  hasSeconds: boolean;
}

const DOW = ['일', '월', '화', '수', '목', '금', '토', '일'];
const ORDINAL = ['', '첫째', '둘째', '셋째', '넷째', '다섯째'];
const DOW_NAME: Record<string, number> = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
const MON_NAME: Record<string, number> = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

function fieldMeaning(name: string, raw: string): string {
  const v = raw.toUpperCase();
  if (v === '*' || v === '?') return `매${name === '요일' ? ' 요일' : name === '월' ? '월' : name === '일' ? '일' : name}`;
  const unit = name === '요일' ? '' : name;
  const label = (x: string) => {
    if (name === '요일') {
      const n = DOW_NAME[x] ?? Number(x);
      return Number.isFinite(n) && DOW[n] ? `${DOW[n]}요일` : x;
    }
    if (name === '월') return `${MON_NAME[x] ?? x}월`;
    return `${x}${unit}`;
  };
  return v
    .split(',')
    .map((part) => {
      let m: RegExpExecArray | null;
      if (part === 'L') return name === '일' ? '말일' : '마지막';
      if ((m = /^(\d+)L$/.exec(part)) && name === '요일') return `마지막 ${label(m[1])}`;
      if ((m = /^(\w+)#(\d)$/.exec(part))) return `${ORDINAL[Number(m[2])] ?? `${m[2]}번째`} ${label(m[1])}`;
      if ((m = /^(\d+)W$/.exec(part))) return `${m[1]}일에 가까운 평일`;
      if ((m = /^(\*|[\w]+(?:-[\w]+)?)\/(\d+)$/.exec(part))) {
        const from = m[1] === '*' ? '' : `${m[1].includes('-') ? m[1].split('-').map(label).join('~') : label(m[1])}부터 `;
        return `${from}${m[2]}${unit || '일'}마다`;
      }
      if ((m = /^(\w+)-(\w+)$/.exec(part))) return `${label(m[1])}~${label(m[2])}`;
      return label(part);
    })
    .join(', ');
}

export function analyzeCron(input: string): CronAnalysis {
  const raw = input.trim().replace(/\s+/g, ' ');
  if (!raw) throw new Error('cron 표현식을 입력해 주세요');
  const expanded = MACROS[raw.toLowerCase()] ?? raw;
  const parts = expanded.split(' ');
  if (parts.length !== 5 && parts.length !== 6) throw new Error(`필드가 ${parts.length}개예요. 5개(분 시 일 월 요일)나 초를 포함한 6개여야 해요`);
  const names = parts.length === 6 ? FIELD_6 : FIELD_5;
  // 문법 검사는 croner에 맡긴다 (범위 밖 값, 잘못된 기호)
  try {
    new Cron(expanded, { paused: true });
  } catch (e) {
    throw new Error(translateCronError(e instanceof Error ? e.message : String(e)));
  }
  let description: string;
  try {
    description = cronstrue.toString(expanded, { locale: 'ko', use24HourTimeFormat: true, verbose: false });
  } catch {
    description = '';
  }
  const dom = parts[parts.length - 3];
  const dow = parts[parts.length - 1];
  const restricted = (x: string) => x !== '*' && x !== '?';
  return {
    expanded,
    fields: parts.map((value, i) => ({ name: names[i], value, meaning: fieldMeaning(names[i], value) })),
    description,
    domOrDow: restricted(dom) && restricted(dow),
    hasSeconds: parts.length === 6,
  };
}

function translateCronError(msg: string): string {
  const m = /Invalid value for (\w+): (.+)/i.exec(msg);
  const KO: Record<string, string> = { second: '초', minute: '분', hour: '시', day: '일', month: '월', dayOfWeek: '요일', 'day-of-month': '일', 'day-of-week': '요일' };
  if (m) return `${KO[m[1]] ?? m[1]} 필드 값이 범위를 벗어났거나 잘못됐어요: ${m[2]}`;
  return `cron 표현식을 해석하지 못했어요 (${msg.replace(/^CronPattern:\s*/, '')})`;
}

/** 다음 실행 시각 n개. 절대 오지 않는 날짜(2월 31일 등)면 빈 배열 */
export function nextRuns(expr: string, n: number, opt: { from?: Date; timezone?: string } = {}): Date[] {
  const { expanded } = analyzeCron(expr);
  const c = new Cron(expanded, { paused: true, timezone: opt.timezone });
  return c.nextRuns(n, opt.from ?? new Date());
}

export const CRON_PRESETS: { expr: string; label: string }[] = [
  { expr: '*/5 * * * *', label: '5분마다' },
  { expr: '0 * * * *', label: '매시 정각' },
  { expr: '0 9 * * *', label: '매일 09:00' },
  { expr: '0 9 * * 1-5', label: '평일 09:00' },
  { expr: '30 2 * * 0', label: '일요일 02:30' },
  { expr: '0 0 1 * *', label: '매월 1일 00:00' },
  { expr: '0 18 L * *', label: '매월 말일 18:00' },
  { expr: '0 10 * * 2#1', label: '매월 첫째 화요일 10:00' },
];
