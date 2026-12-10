// YAML ↔ JSON (src/lib/yamlJson.ts)
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { describeValue, diffValues, isAmbiguous, jsonToYaml, toJsonText, yamlToJson, type JsonToYamlOptions } from '@/lib/yamlJson';

const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

describe('YAML → JSON', () => {
  it('기본(1.2): 들여쓰기, 큰 정수 자릿수 그대로, 병합 키', () => {
    const r = ok(yamlToJson('id: 12345678901234567890\nname: 홍길동\nbase: &b {a: 1}\nm:\n  <<: *b\n  c: 2\n', '1.2', 2));
    expect(r.text).toBe('{\n  "id": 12345678901234567890,\n  "name": "홍길동",\n  "base": {\n    "a": 1\n  },\n  "m": {\n    "a": 1,\n    "c": 2\n  }\n}');
    expect(r.docs).toBe(1);
  });

  it('한 줄·탭 들여쓰기', () => {
    expect(ok(yamlToJson('a: [1, 2]', '1.2', 'min')).text).toBe('{"a":[1,2]}');
    expect(ok(yamlToJson('a: 1', '1.2', 'tab')).text).toBe('{\n\t"a": 1\n}');
  });

  it('1.2와 1.1에서 다르게 읽히는 값: NO, on 키, 0755, 날짜, 60진수', () => {
    const src = 'country: NO\non: true\nmode: 0755\nwhen: 2026-12-10\ntime: 1:20\nok: "yes"\n';
    const r = ok(yamlToJson(src, '1.2', 'min'));
    expect(r.text).toBe('{"country":"NO","on":true,"mode":755,"when":"2026-12-10","time":"1:20","ok":"yes"}');
    expect(r.diffs.map((d) => [d.path, describeValue(d.v12), describeValue(d.v11)])).toEqual([
      ['country', '문자열 "NO"', '불리언 false'],
      ['on', '불리언 true', '(키 없음)'],
      ['mode', '숫자 755', '숫자 493'],
      ['when', '문자열 "2026-12-10"', '날짜 2026-12-10T00:00:00.000Z'],
      ['time', '문자열 "1:20"', '숫자 80'],
      ['true', '(키 없음)', '불리언 true'],
    ]);
    // 1.1로 고르면 JSON이 1.1 값으로
    expect(ok(yamlToJson(src, '1.1', 'min')).text).toBe('{"country":false,"true":true,"mode":493,"when":"2026-12-10T00:00:00.000Z","time":80,"ok":"yes"}');
  });

  it('여러 문서(---)는 배열로', () => {
    const r = ok(yamlToJson('a: 1\n---\nb: 2\n', '1.2', 'min'));
    expect([r.text, r.docs]).toEqual(['[{"a":1},{"b":2}]', 2]);
  });

  it('JSON에 없는 값: .inf·.nan → null, !!binary → Base64', () => {
    const r = ok(yamlToJson('a: .inf\nb: .nan\nc: !!binary aGk=\n', '1.1', 'min'));
    expect(r).toMatchObject({ text: '{"a":null,"b":null,"c":"aGk="}', nonFinite: 2, binary: 1, diffs: [] });
  });

  it('오류: 줄·칸과 한국어 설명', () => {
    const tab = yamlToJson('a:\n\tb: 1\n', '1.2', 2);
    expect(tab.ok).toBe(false);
    if (!tab.ok) expect(tab.errors[0]).toMatchObject({ code: 'TAB_AS_INDENT', line: 2, col: 1, hint: '들여쓰기에 탭을 쓸 수 없어요. 스페이스로 바꾸세요' });
    const dup = yamlToJson('a: 1\na: 2\n', '1.2', 2);
    if (!dup.ok) expect(dup.errors[0]).toMatchObject({ code: 'DUPLICATE_KEY', line: 2, hint: '같은 키가 두 번 나와요' });
    else throw new Error('dup');
  });

  it('별칭 폭탄은 100개에서 멈춘다', () => {
    const bomb = ['a: &a [x,x,x,x,x,x,x,x,x]', 'b: &b [*a,*a,*a,*a,*a,*a,*a,*a,*a]', 'c: &c [*b,*b,*b,*b,*b,*b,*b,*b,*b]', 'd: [*c,*c,*c,*c,*c,*c,*c,*c,*c]'].join('\n');
    const r = yamlToJson(bomb, '1.2', 2);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].code).toBe('ALIAS_COUNT');
  });

  it('빈 입력은 null', () => {
    expect(ok(yamlToJson('# 주석만', '1.2', 2)).text).toBe('null');
  });
});

describe('JSON → YAML', () => {
  const o = (p: Partial<JsonToYamlOptions> = {}): JsonToYamlOptions => ({ indent: 2, sortKeys: false, safe: true, splitDocs: false, ...p });

  it('기본: 큰 정수, 한글, 여러 줄 문자열은 |-, 빈 객체', () => {
    const r = ok(jsonToYaml('{"id": 12345678901234567890, "name": "홍길동", "memo": "a\\nb", "e": {}, "t": [1, "x"]}', o()));
    expect(r.yaml).toBe('id: 12345678901234567890\nname: 홍길동\nmemo: |-\n  a\n  b\ne: {}\nt:\n  - 1\n  - x\n');
  });

  it('안전 모드: 1.1·1.2 어느 쪽으로 읽어도 같은 값이 되게 따옴표', () => {
    const src = { a: 'yes', b: 'No', c: 'on', y: 'n', d: '2026-12-10', e: '0755', f: '0o17', g: '1:20', h: '0x1F', i: '1_000', plain: 'hello', k: 'TRUE' };
    const r = ok(jsonToYaml(JSON.stringify(src), o()));
    for (const version of ['1.1', '1.2'] as const) expect(YAML.parse(r.yaml, { version }), version).toEqual(src);
    expect(r.yaml).toContain('plain: hello\n');
    expect(r.yaml).toContain('"y": "n"\n');
    expect(r.quoted).toBe(12); // 값 11개 + 키 y
    // 안전 모드를 끄면 1.1 파서에서 값이 바뀐다
    const raw = ok(jsonToYaml(JSON.stringify(src), o({ safe: false })));
    expect(YAML.parse(raw.yaml, { version: '1.2' })).toEqual(src);
    expect(YAML.parse(raw.yaml, { version: '1.1' })).not.toEqual(src);
  });

  it('키 정렬, 4칸, 최상위 배열을 문서로 나누기', () => {
    expect(ok(jsonToYaml('{"b": 1, "a": {"d": 1, "c": 2}}', o({ sortKeys: true, indent: 4 }))).yaml).toBe('a:\n    c: 2\n    d: 1\nb: 1\n');
    const r = ok(jsonToYaml('[{"kind": "A"}, {"kind": "B"}]', o({ splitDocs: true })));
    expect([r.yaml, r.docs]).toEqual(['---\nkind: A\n---\nkind: B\n', 2]);
  });

  it('JSON 오류는 줄·칸', () => {
    const r = jsonToYaml('{\n  "a": 1,\n}', o());
    expect(r.ok).toBe(false);
    if (!r.ok) expect([r.line, r.column]).toEqual([3, 1]);
  });

  it('여러 JSON이 yaml로 읽어도 JSON.parse와 같은 값 (JSON은 YAML 1.2의 부분집합)', () => {
    for (const j of ['{"e":"\\ud83d\\ude00","s":"a\\/b","t":"\\t","n":-0.5,"x":1e3,"z":null,"b":[true,false]}', '[]', '"str"', '123', '{"a":{"b":[{"c":"d"}]}}', '{"dup":1,"dup":2}']) {
      const back = YAML.parse(ok(jsonToYaml(j, o())).yaml, { version: '1.1' });
      expect(back, j).toEqual(JSON.parse(j));
    }
  });
});

describe('보조 함수', () => {
  it('isAmbiguous', () => {
    for (const s of ['yes', 'Y', 'off', 'null', '~', '', '12', '1.5', '2026-12-10', '0o7', 'a: b', '- x', ' x', '@x', '#x']) expect(isAmbiguous(s), s).toBe(true);
    for (const s of ['hello', '홍길동', 'yes please', 'v1.2.3', 'a\nb']) expect(isAmbiguous(s), s).toBe(false);
  });
  it('toJsonText: BigInt 표식이 글자 안에 있어도 안 깨짐', () => {
    expect(toJsonText({ a: 9007199254740993n, s: 'BIGINT:1' }, 'min').text).toBe('{"a":9007199254740993,"s":"BIGINT:1"}');
  });
  it('diffValues: 배열 길이·중첩', () => {
    expect(diffValues({ a: [1, 2] }, { a: [1] })).toEqual([{ path: 'a[1]', v12: 2, v11: undefined }]);
    expect(diffValues({ 'my key': 'x' }, { 'my key': false })[0].path).toBe('["my key"]');
  });
});
