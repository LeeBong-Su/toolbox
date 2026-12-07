// 타임존 변환: 한 시각을 여러 도시 시각으로, 회의 시간 맞추기용 24시간 표
import { toWallTime, tzOffsetMinutes, wallTimeToEpoch, type WallTime } from './epoch';

/** 자주 쓰는 타임존의 한국어 도시 이름 */
export const TZ_CITY_KO: Record<string, string> = {
  'Asia/Seoul': '서울',
  UTC: '협정 세계시',
  'Asia/Tokyo': '도쿄',
  'Asia/Shanghai': '베이징·상하이',
  'Asia/Hong_Kong': '홍콩',
  'Asia/Taipei': '타이베이',
  'Asia/Singapore': '싱가포르',
  'Asia/Ho_Chi_Minh': '호찌민',
  'Asia/Bangkok': '방콕',
  'Asia/Jakarta': '자카르타',
  'Asia/Manila': '마닐라',
  'Asia/Kolkata': '인도(뉴델리·뭄바이)',
  'Asia/Dubai': '두바이',
  'Europe/London': '런던',
  'Europe/Paris': '파리',
  'Europe/Berlin': '베를린',
  'Europe/Amsterdam': '암스테르담',
  'Europe/Moscow': '모스크바',
  'America/New_York': '뉴욕',
  'America/Chicago': '시카고',
  'America/Denver': '덴버',
  'America/Los_Angeles': 'LA·샌프란시스코·시애틀',
  'America/Sao_Paulo': '상파울루',
  'America/Toronto': '토론토',
  'America/Vancouver': '밴쿠버',
  'Australia/Sydney': '시드니',
  'Pacific/Auckland': '오클랜드',
  'Pacific/Honolulu': '호놀룰루',
  'Pacific/Guam': '괌',
};

/** 브라우저가 아는 전체 IANA 타임존 (구형 브라우저면 한국어 목록만) */
export function allTimezones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  const list = intl.supportedValuesOf?.('timeZone') ?? Object.keys(TZ_CITY_KO);
  return list.includes('UTC') ? list : ['UTC', ...list];
}

export const tzLabel = (tz: string) => (TZ_CITY_KO[tz] ? `${TZ_CITY_KO[tz]} (${tz})` : tz);

/** 검색: IANA 이름(공백·밑줄 무시)이나 한국어 도시 이름 */
export function searchTimezones(q: string, list = allTimezones()): string[] {
  const k = q.trim().toLowerCase().replace(/[\s_]/g, '');
  if (!k) return [];
  return list.filter((tz) => tz.toLowerCase().replace(/_/g, '').includes(k) || (TZ_CITY_KO[tz] ?? '').replace(/\s/g, '').includes(k)).slice(0, 20);
}

export interface ZoneTime {
  tz: string;
  wall: WallTime;
  /** UTC 오프셋(분) */
  offset: number;
  /** 기준 타임존보다 날짜가 며칠 앞/뒤인지 (-1, 0, 1) */
  dayShift: number;
  /** 같은 해에 서머타임이 있는 타임존이고 지금 서머타임 기간인지 */
  dst: boolean;
}

const dayNumber = (w: Pick<WallTime, 'year' | 'month' | 'day'>) => Math.floor(Date.UTC(w.year, w.month - 1, w.day) / 86_400_000);

/** 그 해 1월과 7월 오프셋 중 큰 쪽이면 서머타임 */
function isDst(ms: number, tz: string): boolean {
  const y = new Date(ms).getUTCFullYear();
  const jan = tzOffsetMinutes(Date.UTC(y, 0, 1), tz);
  const jul = tzOffsetMinutes(Date.UTC(y, 6, 1), tz);
  return jan !== jul && tzOffsetMinutes(ms, tz) === Math.max(jan, jul);
}

/** 기준 타임존의 벽시계 시각을 여러 타임존 시각으로 */
export function convertWallTime(w: WallTime, fromTz: string, toTzs: string[]): { epochMs: number; zones: ZoneTime[] } {
  const epochMs = wallTimeToEpoch(w, fromTz);
  const base = dayNumber(toWallTime(epochMs, fromTz));
  return {
    epochMs,
    zones: toTzs.map((tz) => {
      const wall = toWallTime(epochMs, tz);
      return { tz, wall, offset: tzOffsetMinutes(epochMs, tz), dayShift: dayNumber(wall) - base, dst: isDst(epochMs, tz) };
    }),
  };
}

/** 서울 기준 시차 '+0시간', '-14시간', '+5시간 30분' */
export function diffLabel(offset: number, baseOffset: number): string {
  const d = offset - baseOffset;
  if (d === 0) return '시차 없음';
  const h = Math.trunc(Math.abs(d) / 60);
  const m = Math.abs(d) % 60;
  return `${d > 0 ? '+' : '-'}${h}시간${m ? ` ${m}분` : ''}`;
}

export interface GridCell {
  hour: number;
  minute: number;
  dayShift: number;
  /** 09~18시 근무 시간 */
  work: boolean;
  /** 22~07시 잠자는 시간 */
  night: boolean;
}

/**
 * 회의 시간 표: 기준 타임존의 그날 0~23시 각각이 다른 타임존에선 몇 시인지.
 * 서머타임 전환일이라도 기준 시각을 epoch로 바꿔 계산하므로 정확하다.
 */
export function hourGrid(date: Pick<WallTime, 'year' | 'month' | 'day'>, baseTz: string, tzs: string[]): GridCell[][] {
  return Array.from({ length: 24 }, (_, h) => {
    const { zones } = convertWallTime({ ...date, hour: h, minute: 0, second: 0 }, baseTz, tzs);
    return zones.map((z) => ({
      hour: z.wall.hour,
      minute: z.wall.minute,
      dayShift: z.dayShift,
      work: z.wall.hour >= 9 && z.wall.hour < 18,
      night: z.wall.hour >= 22 || z.wall.hour < 7,
    }));
  });
}

/** 모든 타임존이 근무 시간(09~18시)인 기준 시각 목록 */
export function commonWorkHours(grid: GridCell[][]): number[] {
  return grid.map((row, h) => (row.every((c) => c.work) ? h : -1)).filter((h) => h >= 0);
}
