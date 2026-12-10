// chmod 계산 (src/lib/chmod.ts)
import { describe, expect, it }  from 'vitest';
import { applyMode, compileMode, describeMode, parseOctal, parseRwx, parseUmask, toOctal, toRwx, toSymbolicMode, umaskResult } from '@/lib/chmod';

/**
 * 이 머신의 GNU coreutils chmod 8.32로 무작위 3,000건(틀린 모드 113건 포함)을 돌려 applyMode와 불일치 0건을 확인했고,
 * 그중 일부를 고정 사례로 남긴다: [디렉터리?, 원래 모드, umask, MODE, chmod 뒤 모드(null = invalid mode)]
 */
const GNU: [boolean, number, number, string, number | null][] = [
  [false, 0o7072, 0o22, "+7a", null],
  [false, 0o4037, 0o0, "u=755", null],
  [true, 0o21, 0o137, "=Xq", null],
  [false, 0o1454, 0o2, "oo,-t-,-+o", null],
  [false, 0o6464, 0o27, "agXs", null],
  [true, 0o3012, 0o22, "+7a", null],
  [true, 0o1464, 0o0, "u=gx", null],
  [false, 0o533, 0o0, "7778", null],
  [true, 0o7726, 0o0, "u=gx", null],
  [true, 0o3510, 0o2, "zua=", null],
  [true, 0o3561, 0o77, "+t+x,go=r+o,ga+u+q", null],
  [true, 0o7507, 0o137, "=99", null],
  [true, 0o5230, 0o0, "4714", 0o4714],
  [true, 0o2527, 0o137, "03561", 0o3561],
  [true, 0o3717, 0o2, "51", 0o2051],
  [true, 0o7711, 0o77, "17777", null],
  [true, 0o6747, 0o27, "002364", 0o2364],
  [true, 0o2021, 0o777, "007063", 0o7063],
  [true, 0o2373, 0o2, "003421", 0o3421],
  [true, 0o7030, 0o0, "4052", 0o6052],
  [true, 0o7620, 0o22, "+Xsw-Xr", 0o7220],
  [true, 0o4774, 0o137, "+x,=X,g+s", 0o6000],
  [false, 0o2535, 0o2, "+s=X", 0o111],
  [true, 0o4213, 0o27, "-wst", 0o13],
  [true, 0o3147, 0o22, "=XX,g+wxs,+txw", 0o3331],
  [false, 0o6521, 0o137, "+xtt", 0o7521],
  [true, 0o5647, 0o777, "=,-r,au+s", 0o6000],
  [true, 0o1102, 0o777, "+r", 0o1102],
  [false, 0o434, 0o2, "=o=x,-wrX", 0o0],
  [false, 0o6327, 0o777, "=rxr,g-u", 0o0],
  [false, 0o1333, 0o777, "+,=g,g=swx", 0o2030],
  [true, 0o2330, 0o77, "--x,o=u-tx,ag=g", 0o2333],
  [false, 0o363, 0o137, "g+x,+=g", 0o640],
  [false, 0o1201, 0o2, "o+g,ga+t+t,u-w", 0o1001],
  [false, 0o3546, 0o27, "a+g", 0o3546],
  [true, 0o1257, 0o77, "+u,o-w=", 0o250],
  [false, 0o2631, 0o27, "oo=rX=g,u-X,-w", 0o2433],
  [true, 0o7420, 0o77, "+X,ao=X=g,o=w", 0o6112],
  [true, 0o6072, 0o27, "=t", 0o7000],
  [false, 0o1336, 0o0, "a=u-X", 0o222],
  [true, 0o4567, 0o27, "+g-,+wws=txX", 0o7110],
  [false, 0o5565, 0o2, "=XsX-X", 0o6000],
  [true, 0o7036, 0o137, "oo-wr", 0o7030],
  [true, 0o2575, 0o2, "-ss", 0o575],
  [true, 0o5721, 0o77, "a=u", 0o4777],
  [true, 0o2616, 0o22, "+trs,a-Xr,g=", 0o7202],
  [true, 0o3734, 0o22, "=w-rwx", 0o2000],
  [false, 0o1312, 0o137, "a==,ao-ws", 0o0],
  [true, 0o2212, 0o77, "o-", 0o2212],
  [false, 0o5034, 0o777, "g-Xss,ga+,=wwx", 0o0],
  [true, 0o1571, 0o777, "o-t,-r", 0o571],
  [true, 0o6572, 0o777, "o-", 0o6572],
  [false, 0o3127, 0o777, "=sX,gg=rwx,+u", 0o4070],
  [false, 0o251, 0o77, "-tr", 0o251],
  [false, 0o660, 0o77, "=5717", 0o5717],
  [false, 0o7006, 0o27, "56", 0o56],
  [true, 0o1177, 0o27, "2016", 0o2016],
  [false, 0o301, 0o2, "a+", 0o301],
  [true, 0o6560, 0o2, "+o", 0o6560],
  [false, 0o4650, 0o2, "+rrx,o=wr,=rt+r", 0o1444],
];

describe('GNU chmod와 같은 결과', () => {
  it(`고정 사례 ${GNU.length}건`, () => {
    for (const [dir, old, umask, spec, want] of GNU) {
      const r = applyMode(old, spec, dir, umask);
      expect(typeof r === 'number' ? r : null, `${dir ? 'dir' : 'file'} ${old.toString(8)} umask ${umask.toString(8)} chmod ${spec}`).toBe(want);
    }
  });
  it('man 페이지 예: 디렉터리의 setuid·setgid는 숫자 4자리로 안 지워지고 00755·=755·-6000으로 지워진다', () => {
    expect(applyMode(0o6755, '755', true)).toBe(0o6755);
    expect(applyMode(0o6755, '0755', true)).toBe(0o6755);
    expect(applyMode(0o6755, '00755', true)).toBe(0o755);
    expect(applyMode(0o6755, '=755', true)).toBe(0o755);
    expect(applyMode(0o6755, '-6000', true)).toBe(0o755);
    expect(applyMode(0o6755, '755', false)).toBe(0o755); // 파일은 그냥 지워진다
    expect(applyMode(0o2755, 'g-s', true)).toBe(0o755);
  });
  it('대상 생략은 umask를 따르고, X는 디렉터리거나 이미 실행 권한이 있을 때만', () => {
    expect(applyMode(0o600, '+w', false, 0o022)).toBe(0o600 | 0o200);
    expect(applyMode(0o600, 'a+w', false, 0o022)).toBe(0o622);
    expect(applyMode(0o644, '+x', false, 0o022)).toBe(0o755);
    expect(applyMode(0o644, 'a+X', false)).toBe(0o644);
    expect(applyMode(0o744, 'a+X', false)).toBe(0o755);
    expect(applyMode(0o644, 'a+X', true)).toBe(0o755);
    expect(applyMode(0o640, 'o=g', false)).toBe(0o644);
    expect(applyMode(0o755, 'go-rwx', false)).toBe(0o700);
    expect(applyMode(0o777, 'u=rwx,g=rx,o=', false)).toBe(0o750);
    expect(applyMode(0o777, '+t', true)).toBe(0o1777);
  });
  it('틀린 모드', () => {
    for (const bad of ['', 'u', 'u=gx', 'u=755', '+7a', '17777', 'u+x,', 'z+x', 'u+q']) expect(typeof applyMode(0o644, bad, false), bad).toBe('object');
    expect(compileMode('u+x,g')).toMatchObject({ error: expect.stringContaining('+ - =') });
  });
});

describe('표기 바꾸기', () => {
  it('8진수 ↔ rwx', () => {
    expect(toRwx(0o755)).toBe('rwxr-xr-x');
    expect(toRwx(0o644)).toBe('rw-r--r--');
    expect(toRwx(0o4755)).toBe('rwsr-xr-x');
    expect(toRwx(0o4644)).toBe('rwSr--r--');
    expect(toRwx(0o2775)).toBe('rwxrwsr-x');
    expect(toRwx(0o1777)).toBe('rwxrwxrwt');
    expect(toRwx(0o1776)).toBe('rwxrwxrwT');
    expect(toOctal(0o755)).toBe('755');
    expect(toOctal(0o1777)).toBe('1777');
    expect(toOctal(0o7)).toBe('007');
    for (let m = 0; m <= 0o7777; m++) expect(parseRwx(toRwx(m))?.mode).toBe(m);
  });
  it('ls -l 첫 칸', () => {
    expect(parseRwx('drwxrwxrwt')).toEqual({ mode: 0o1777, type: 'd' });
    expect(parseRwx('-rw-r--r--.')).toEqual({ mode: 0o644, type: '-' });
    expect(parseRwx('-rwsr-xr-x+')).toEqual({ mode: 0o4755, type: '-' });
    expect(parseRwx('lrwxrwxrwx')).toEqual({ mode: 0o777, type: 'l' });
    expect(parseRwx('rwxr-xr-')).toBeNull();
    expect(parseRwx('rwxr-xr-s')).toBeNull(); // 기타 자리에는 s가 올 수 없다
  });
  it('숫자·기호 모드·umask', () => {
    expect(parseOctal('755')).toBe(0o755);
    expect(parseOctal('00755')).toBe(0o755);
    expect(parseOctal('7')).toBe(0o7);
    expect(parseOctal('17777')).toBeNull();
    expect(parseOctal('789')).toBeNull();
    expect(toSymbolicMode(0o750)).toBe('u=rwx,g=rx,o=');
    expect(toSymbolicMode(0o4755)).toBe('u=rwxs,g=rx,o=rx');
    expect(toSymbolicMode(0o1777)).toBe('u=rwx,g=rwx,o=rwxt');
    for (const m of [0o750, 0o4755, 0o1777, 0o2770, 0o0, 0o7777]) expect(applyMode(0o7777 ^ m, toSymbolicMode(m), false)).toBe(m);
    expect(parseUmask('022')).toBe(0o22);
    expect(parseUmask('0027')).toBe(0o27);
    expect(parseUmask('8')).toBeNull();
    expect(umaskResult(0o022)).toEqual({ file: 0o644, dir: 0o755 }); // umask(2) 예: 0666 & ~022 = 0644
    expect(umaskResult(0o027)).toEqual({ file: 0o640, dir: 0o750 });
    expect(umaskResult(0o077)).toEqual({ file: 0o600, dir: 0o700 });
  });
  it('설명', () => {
    expect(describeMode(0o640, false)).toEqual(['소유자: 읽기·쓰기', '그룹: 읽기', '기타 사용자: 권한 없음']);
    expect(describeMode(0o1777, true).join(' ')).toContain('sticky');
    expect(describeMode(0o1777, true).join(' ')).not.toContain('주의');
    expect(describeMode(0o666, false).join(' ')).toContain('주의');
    expect(describeMode(0o2775, true).join(' ')).toContain('그룹을 물려받아요');
  });
});
