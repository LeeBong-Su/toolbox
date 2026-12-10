// chmod 계산 (순수 함수): 8진수 ↔ rwx ↔ ls -l, 기호 모드 적용, umask
//
// 근거 (2026-12 확인):
// - GNU chmod(1) (man7.org): 기호 모드 형식 [ugoa...][[-+=][perms...]...], perms는 rwxXst 중 0개 이상 또는 ugo 중 하나.
//   대상(ugoa)을 안 쓰면 a처럼 동작하되 umask에 켜진 비트는 바꾸지 않는다. = 는 언급 안 한 비트를 지우되 디렉터리의
//   setuid·setgid는 건드리지 않는다. X는 디렉터리이거나 누군가 이미 실행 권한이 있을 때만 실행 비트. 숫자 모드는 1~4자리이고
//   디렉터리의 setuid·setgid는 숫자 모드로 지우려면 00755처럼 0을 하나 더 붙인다
// - inode(7): S_ISUID 04000, S_ISGID 02000, S_ISVTX 01000. 디렉터리의 setgid는 새 파일이 디렉터리의 그룹을 물려받게 하고,
//   디렉터리의 sticky는 파일 주인·디렉터리 주인·특권 프로세스만 그 안의 파일을 지우거나 이름을 바꾸게 한다
// - POSIX ls: 모드 문자열 = 종류 1글자 + 소유자·그룹·기타 각 3글자 + (선택) 다른 접근 방식 표시 1글자.
//   실행 자리: s/S(setuid·setgid, 실행 있음/없음), t/T(sticky, 기타 실행 있음/없음)
// - umask(2): 만들 때 요청한 모드에서 umask 비트를 끈다. POSIX touch는 0666, mkdir은 0777을 요청한다
// 이 모듈의 applyMode는 이 머신의 GNU coreutils chmod와 무작위 대조로 같은 결과를 내는지 확인했다(tests/chmod.test.ts 고정 사례)

export const S_ISUID = 0o4000;
export const S_ISGID = 0o2000;
export const S_ISVTX = 0o1000;
const RWXU = 0o700;
const RWXG = 0o070;
const RWXO = 0o007;
const ALL_RWX = 0o777;
const ALL = 0o7777;
const R_ALL = 0o444;
const W_ALL = 0o222;
const X_ALL = 0o111;

export type EntryType = '-' | 'd' | 'l' | 'b' | 'c' | 'p' | 's';

// ── 표기 바꾸기 ─────────────────────────────────────────────

/** 8진수 표기: 특수 비트가 있으면 4자리, 없으면 3자리 */
export const toOctal = (mode: number) => (mode & 0o7000 ? (mode & ALL).toString(8).padStart(4, '0') : (mode & ALL_RWX).toString(8).padStart(3, '0'));

/** 'rwxr-xr-x' (특수 비트는 s/S/t/T) */
export function toRwx(mode: number): string {
  const tri = (bits: number, special: boolean, sChar: 's' | 't') => {
    const r = bits & 4 ? 'r' : '-';
    const w = bits & 2 ? 'w' : '-';
    const x = bits & 1;
    const last = special ? (x ? sChar : sChar.toUpperCase()) : x ? 'x' : '-';
    return r + w + last;
  };
  return tri((mode >> 6) & 7, !!(mode & S_ISUID), 's') + tri((mode >> 3) & 7, !!(mode & S_ISGID), 's') + tri(mode & 7, !!(mode & S_ISVTX), 't');
}

/** 'rwxr-xr-x' 또는 ls -l 첫 칸('drwxrwxrwt', '-rw-r--r--.', '-rw-r--r--+') → 모드·종류 */
export function parseRwx(input: string): { mode: number; type: EntryType | null } | null {
  const m = /^([-dlbcps])?([r-])([w-])([xsS-])([r-])([w-])([xsS-])([r-])([w-])([xtT-])[.+@]?$/.exec(input.trim());
  if (!m) return null;
  let mode = 0;
  const set = (on: boolean, bit: number) => {
    if (on) mode |= bit;
  };
  set(m[2] === 'r', 0o400);
  set(m[3] === 'w', 0o200);
  set(m[4] === 'x' || m[4] === 's', 0o100);
  set(m[4] === 's' || m[4] === 'S', S_ISUID);
  set(m[5] === 'r', 0o040);
  set(m[6] === 'w', 0o020);
  set(m[7] === 'x' || m[7] === 's', 0o010);
  set(m[7] === 's' || m[7] === 'S', S_ISGID);
  set(m[8] === 'r', 0o004);
  set(m[9] === 'w', 0o002);
  set(m[10] === 'x' || m[10] === 't', 0o001);
  set(m[10] === 't' || m[10] === 'T', S_ISVTX);
  return { mode, type: (m[1] as EntryType | undefined) ?? null };
}

/** 8진수 1~4자리(디렉터리용 00755처럼 0을 앞에 하나 더 붙인 5자리 포함) → 모드 */
export function parseOctal(input: string): number | null {
  const s = input.trim();
  if (!/^[0-7]{1,5}$/.test(s) || (s.length === 5 && s[0] !== '0')) return null;
  return parseInt(s, 8);
}

/** chmod 기호 모드로: 'u=rwx,g=rx,o=rx' (특수 비트는 u=rwxs, g=rxs, o=rxt) */
export function toSymbolicMode(mode: number): string {
  const part = (who: 'u' | 'g' | 'o', bits: number, special: boolean, sc: 's' | 't') =>
    `${who}=${bits & 4 ? 'r' : ''}${bits & 2 ? 'w' : ''}${bits & 1 ? 'x' : ''}${special ? sc : ''}`;
  return [part('u', (mode >> 6) & 7, !!(mode & S_ISUID), 's'), part('g', (mode >> 3) & 7, !!(mode & S_ISGID), 's'), part('o', mode & 7, !!(mode & S_ISVTX), 't')].join(',');
}

// ── chmod 모드 적용 (GNU 규칙) ──────────────────────────────

interface Change {
  op: '=' | '+' | '-';
  /** 대상 비트 (0이면 대상 생략 = umask 적용) */
  affected: number;
  value: number;
  /** 언급한 비트 (디렉터리 setuid·setgid 보존 판단용) */
  mentioned: number;
  flag: 'ordinary' | 'copy' | 'x-if-any';
}

export type ModeError = { error: string; at?: number };

const isOp = (c: string | undefined): c is Change['op'] => c === '=' || c === '+' || c === '-';
const isOctal = (c: string | undefined) => c !== undefined && c >= '0' && c <= '7';

/**
 * chmod MODE 문자열 → 변경 목록 (gnulib modechange.c의 mode_compile을 그대로 옮김)
 * 받는 꼴: 숫자 모드(값이 07777 이하인 8진수, 자릿수 제한 없음) 또는 '[ugoa]*([-+=]([rwxXst]*|[ugo]))+|[-+=][0-7]+'를 쉼표로 이은 것
 */
export function compileMode(spec: string): Change[] | ModeError {
  const s = spec.trim();
  if (!s) return { error: '모드를 적어 주세요' };
  if (isOctal(s[0])) {
    if (!/^[0-7]+$/.test(s)) return { error: '숫자 모드에는 0~7만 쓸 수 있어요' };
    const n = parseInt(s, 8);
    if (n > ALL) return { error: '숫자 모드는 7777(8진수)까지예요' };
    // 5자리 미만이면 setuid·setgid는 켠 것만 '언급'으로 친다 → 디렉터리에서는 기존 비트가 남는다
    const mentioned = s.length < 5 ? (n & (S_ISUID | S_ISGID)) | S_ISVTX | ALL_RWX : ALL;
    return [{ op: '=', affected: ALL, value: n, mentioned, flag: 'ordinary' }];
  }
  const changes: Change[] = [];
  let i = 0;
  for (;;) {
    let affected = 0;
    while ('ugoa'.includes(s[i] ?? '#')) {
      affected |= s[i] === 'u' ? S_ISUID | RWXU : s[i] === 'g' ? S_ISGID | RWXG : s[i] === 'o' ? S_ISVTX | RWXO : ALL;
      i++;
    }
    if (!isOp(s[i])) return { error: i >= s.length ? '끝에 + - = 와 권한이 와야 해요' : `${i + 1}번째 글자 '${s[i]}' 자리에는 u g o a 나 + - = 가 와야 해요`, at: i };
    do {
      const op = s[i++] as Change['op'];
      let value = 0;
      let mentioned = 0;
      let flag: Change['flag'] = 'copy';
      if (isOctal(s[i])) {
        // '=755', '-6000'처럼 연산자 뒤 숫자: 대상(ugoa) 없이, 쉼표나 끝이 와야 한다
        const st = i;
        while (isOctal(s[i])) i++;
        const n = parseInt(s.slice(st, i), 8);
        if (n > ALL) return { error: '숫자는 7777(8진수)까지예요', at: st };
        if (affected || (i < s.length && s[i] !== ',')) return { error: `연산자 뒤 숫자는 대상(ugoa) 없이 혼자 써야 해요 (예: =755, -6000)`, at: st };
        affected = mentioned = ALL;
        value = n;
        flag = 'ordinary';
      } else if (s[i] === 'u' || s[i] === 'g' || s[i] === 'o') {
        value = s[i] === 'u' ? RWXU : s[i] === 'g' ? RWXG : RWXO;
        i++;
      } else {
        flag = 'ordinary';
        while ('rwxXst'.includes(s[i] ?? '#')) {
          const c = s[i++];
          if (c === 'r') value |= R_ALL;
          else if (c === 'w') value |= W_ALL;
          else if (c === 'x') value |= X_ALL;
          else if (c === 'X') flag = 'x-if-any';
          else if (c === 's') value |= S_ISUID | S_ISGID;
          else value |= S_ISVTX;
        }
      }
      changes.push({ op, affected, value, mentioned: mentioned || (affected ? affected & value : value), flag });
    } while (isOp(s[i]));
    if (i >= s.length) break;
    if (s[i] !== ',') return { error: `${i + 1}번째 글자 '${s[i]}'는 이 자리에 쓸 수 없어요`, at: i };
    i++;
  }
  return changes;
}

/** 기존 모드에 chmod MODE를 적용한 결과 (GNU coreutils의 mode_adjust와 같은 규칙) */
export function applyMode(oldMode: number, spec: string, isDir: boolean, umask = 0o022): number | ModeError {
  const changes = compileMode(spec);
  if (!Array.isArray(changes)) return changes;
  let mode = oldMode & ALL;
  for (const c of changes) {
    const omit = (isDir ? S_ISUID | S_ISGID : 0) & ~c.mentioned;
    let value = c.value;
    if (c.flag === 'copy') {
      value &= mode;
      value |= (value & R_ALL ? R_ALL : 0) | (value & W_ALL ? W_ALL : 0) | (value & X_ALL ? X_ALL : 0);
    } else if (c.flag === 'x-if-any') {
      if (mode & X_ALL || isDir) value |= X_ALL;
    }
    value &= (c.affected ? c.affected : ~umask) & ~omit;
    if (c.op === '=') {
      const preserved = (c.affected ? ~c.affected : 0) | omit;
      mode = (mode & preserved) | value;
    } else if (c.op === '+') mode |= value;
    else mode &= ~value;
  }
  return mode & ALL;
}

// ── umask ───────────────────────────────────────────────────

/** umask 표기('022', '0027', 'u=rwx,g=rx,o=' 기호형은 받지 않음) → 값 */
export function parseUmask(input: string): number | null {
  const s = input.trim();
  return /^[0-7]{1,4}$/.test(s) ? parseInt(s, 8) & ALL_RWX : null;
}

/** umask가 적용된 새 파일(0666 요청)·새 디렉터리(0777 요청)의 권한 */
export const umaskResult = (umask: number) => ({ file: 0o666 & ~umask, dir: 0o777 & ~umask });

// ── 설명 ────────────────────────────────────────────────────

const PERM_KO = (bits: number) => {
  const parts = [bits & 4 ? '읽기' : '', bits & 2 ? '쓰기' : '', bits & 1 ? '실행' : ''].filter(Boolean);
  return parts.length ? parts.join('·') : '권한 없음';
};

/** 사람이 읽는 설명: 소유자·그룹·기타 각자의 권한과 특수 비트 */
export function describeMode(mode: number, isDir: boolean): string[] {
  const lines = [`소유자: ${PERM_KO((mode >> 6) & 7)}`, `그룹: ${PERM_KO((mode >> 3) & 7)}`, `기타 사용자: ${PERM_KO(mode & 7)}`];
  if (mode & S_ISUID) lines.push(isDir ? 'setuid: 디렉터리에서는 리눅스가 따로 쓰지 않아요' : 'setuid: 실행하면 파일 소유자 권한으로 돌아요');
  if (mode & S_ISGID) lines.push(isDir ? 'setgid: 안에 만든 파일이 이 디렉터리의 그룹을 물려받아요' : 'setgid: 실행하면 파일 그룹 권한으로 돌아요');
  if (mode & S_ISVTX) lines.push(isDir ? 'sticky: 파일 주인·디렉터리 주인·root만 안의 파일을 지우거나 이름을 바꿀 수 있어요' : 'sticky: 일반 파일에는 요즘 시스템에서 뜻이 없어요');
  if ((mode & 0o002) && !(isDir && mode & S_ISVTX)) lines.push('주의: 기타 사용자도 쓸 수 있어요');
  return lines;
}
