// PDF 페이지 정리: 쪽 목록 함수 + organizePdf (pdf-lib로 만든 PDF로 확인)
import { describe, expect, it } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRef, degrees } from 'pdf-lib';
import { mergePdfs, organizePdf, splitPdf } from '@/lib/pdf';
import { dropItem, idsBetween, idsByParity, itemsForFile, moveItem, normTurn, removeItems, reverseItems, rotateItems, summarize } from '@/lib/pageOrganize';

let seq = 0;
const id = () => `p${seq++}`;

describe('쪽 목록', () => {
  it('normTurn: 0·90·180·270으로', () => {
    expect([0, 90, 180, 270, 360, 450, -90, -180, -270, -360, 720].map(normTurn)).toEqual([0, 90, 180, 270, 0, 90, 270, 180, 90, 0, 0]);
  });

  it('itemsForFile·rotateItems·removeItems', () => {
    const a = itemsForFile(0, 3, id);
    expect(a.map((x) => [x.src, x.index, x.rotate])).toEqual([[0, 0, 0], [0, 1, 0], [0, 2, 0]]);
    const r = rotateItems(a, new Set([a[1].id]), -90);
    expect(r.map((x) => x.rotate)).toEqual([0, 270, 0]);
    expect(rotateItems(r, new Set([a[1].id]), 90)[1].rotate).toBe(0);
    expect(removeItems(a, new Set([a[0].id, a[2].id])).map((x) => x.index)).toEqual([1]);
  });

  it('moveItem: 옮긴 뒤의 위치, 범위 밖이면 그대로', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    const same = ['a', 'b'];
    expect(moveItem(same, 0, 5)).toBe(same);
    expect(moveItem(same, 1, 1)).toBe(same);
  });

  it('dropItem: 놓은 쪽의 앞·뒤', () => {
    const l = ['a', 'b', 'c', 'd', 'e'];
    expect(dropItem(l, 0, 3, false)).toEqual(['b', 'c', 'a', 'd', 'e']); // a를 d 앞에
    expect(dropItem(l, 0, 3, true)).toEqual(['b', 'c', 'd', 'a', 'e']); // a를 d 뒤에
    expect(dropItem(l, 4, 0, false)).toEqual(['e', 'a', 'b', 'c', 'd']); // e를 맨 앞에
    expect(dropItem(l, 4, 1, true)).toEqual(['a', 'b', 'e', 'c', 'd']); // e를 b 뒤에
    expect(dropItem(l, 2, 4, true)).toEqual(['a', 'b', 'd', 'e', 'c']); // c를 맨 뒤에
    expect(dropItem(l, 2, 2, true)).toBe(l); // 제자리
    expect(dropItem(l, 2, 3, false)).toBe(l); // 바로 뒤 쪽의 앞 = 제자리
  });

  it('홀수·짝수 번째, 범위 선택, 뒤집기', () => {
    const a = itemsForFile(0, 5, id);
    expect([...idsByParity(a, 'odd')]).toEqual([a[0].id, a[2].id, a[4].id]);
    expect([...idsByParity(a, 'even')]).toEqual([a[1].id, a[3].id]);
    expect(idsBetween(a, 3, 1)).toEqual([a[1].id, a[2].id, a[3].id]);
    expect(reverseItems(a).map((x) => x.index)).toEqual([4, 3, 2, 1, 0]);
    expect(a.map((x) => x.index)).toEqual([0, 1, 2, 3, 4]); // 원본은 그대로
  });

  it('summarize', () => {
    const a = [...itemsForFile(0, 3, id), ...itemsForFile(1, 2, id)];
    expect(summarize(a, [3, 2])).toEqual({ pages: 5, original: 5, removed: 0, rotated: 0, reordered: false });
    const b = rotateItems(removeItems(a, new Set([a[1].id])), new Set([a[3].id]), 90);
    expect(summarize(b, [3, 2])).toMatchObject({ pages: 4, removed: 1, rotated: 1, reordered: false });
    expect(summarize(moveItem(a, 4, 0), [3, 2]).reordered).toBe(true);
  });
});

/** 쪽마다 폭이 다른 PDF (폭으로 어느 쪽인지 알아본다) */
async function makePdf(widths: number[], opt: { title?: string; field?: boolean } = {}) {
  const doc = await PDFDocument.create();
  for (const w of widths) doc.addPage([w, 400]).drawText(`w${w}`, { x: 10, y: 10, size: 12 });
  if (opt.title) doc.setTitle(opt.title);
  if (opt.field) doc.getForm().createTextField('name').addToPage(doc.getPage(0), { x: 10, y: 50, width: 80, height: 20 });
  return doc.save();
}

const widthsOf = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((p) => Math.round(p.getWidth()));
const turnsOf = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((p) => p.getRotation().angle);
const pick = (src: number, index: number, rotate = 0) => ({ src, index, rotate });

describe('organizePdf', () => {
  it('한 파일 안에서 돌리기·순서만 바꾸면 원본을 고친다 (제목·양식 유지)', async () => {
    const a = await makePdf([100, 200, 300], { title: '보고서', field: true });
    const r = await organizePdf([{ name: 'a.pdf', bytes: a }], [pick(0, 2, 90), pick(0, 0), pick(0, 1, -90)]);
    expect(r.mode).toBe('in-place');
    expect(await widthsOf(r.bytes)).toEqual([300, 100, 200]);
    expect(await turnsOf(r.bytes)).toEqual([90, 0, 270]);
    const doc = await PDFDocument.load(r.bytes);
    expect(doc.getTitle()).toBe('보고서');
    expect(doc.getForm().getFields().map((f) => f.getName())).toEqual(['name']);
  });

  it('쪽을 지우면 새 문서로 옮기고, 지운 쪽은 파일에 남지 않는다', async () => {
    const a = await makePdf([100, 123, 300], { title: '보고서', field: true });
    const r = await organizePdf([{ name: 'a.pdf', bytes: a }], [pick(0, 2), pick(0, 0, 180)]);
    expect(r.mode).toBe('copy');
    expect(await widthsOf(r.bytes)).toEqual([300, 100]);
    expect(await turnsOf(r.bytes)).toEqual([0, 180]);
    // 참조가 끊긴 객체까지 전부 훑어서 폭 123인 쪽이 없는지 본다
    const doc = await PDFDocument.load(r.bytes);
    const pageWidths = doc.context
      .enumerateIndirectObjects()
      .map(([, o]) => o)
      .filter((o): o is PDFDict => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('Page'))
      .map((d) => d.lookup(PDFName.of('MediaBox'))!.toString());
    expect(pageWidths.length).toBe(2);
    expect(pageWidths.some((s) => s.includes('123'))).toBe(false);
    // 쪽 단위로 옮기는 방식이라 양식은 남지 않는다 (본문 주의할 점에 적은 내용)
    expect(doc.getForm().getFields().length).toBe(0);
  });

  it('여러 파일 섞기: 파일마다 한 번씩만 열고 원하는 순서로', async () => {
    const a = await makePdf([100, 200]);
    const b = await makePdf([500, 600, 700]);
    const srcs = [{ name: 'a.pdf', bytes: a }, { name: 'b.pdf', bytes: b }];
    const r = await organizePdf(srcs, [pick(1, 2), pick(0, 0), pick(1, 0, 90), pick(0, 1), pick(1, 1)]);
    expect(r.mode).toBe('copy');
    expect(await widthsOf(r.bytes)).toEqual([700, 100, 500, 200, 600]);
    expect(await turnsOf(r.bytes)).toEqual([0, 0, 90, 0, 0]);
  });

  it('두 번째 파일의 쪽을 모두 지우면 첫 파일만 원본 고치기로', async () => {
    const a = await makePdf([100, 200]);
    const b = await makePdf([500]);
    const r = await organizePdf([{ name: 'a.pdf', bytes: a }, { name: 'b.pdf', bytes: b }], [pick(0, 1), pick(0, 0)]);
    expect(r.mode).toBe('in-place');
    expect(await widthsOf(r.bytes)).toEqual([200, 100]);
  });

  it('원래 회전값(Pages에서 물려받은 것 포함)에 더한다', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([100, 400]);
    doc.addPage([200, 400]).setRotation(degrees(270));
    // 쪽에는 Rotate가 없고 Pages 루트에만 있는 경우
    doc.catalog.Pages().set(PDFName.of('Rotate'), PDFNumber.of(90));
    const bytes = await doc.save();
    expect(await turnsOf(bytes)).toEqual([90, 270]);
    for (const order of [[pick(0, 0, 90), pick(0, 1, 90)], [pick(0, 1, 90), pick(0, 0, 90)], [pick(0, 0, 90)]]) {
      const r = await organizePdf([{ name: 'r.pdf', bytes }], order);
      const want = order.map((p) => (p.index === 0 ? 180 : 0));
      expect(await turnsOf(r.bytes), r.mode).toEqual(want);
    }
  });

  it('중첩된 페이지 트리: 중간 Pages에서 물려받던 크기가 순서를 바꿔도 유지된다', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([100, 400]);
    doc.addPage([999, 999]);
    doc.addPage([999, 999]);
    const ctx = doc.context;
    const rootRef = doc.catalog.get(PDFName.of('Pages')) as PDFRef;
    const [p1, p2, p3] = doc.getPages();
    // p2·p3을 MediaBox 300×300을 가진 중간 Pages 밑으로 옮긴다
    const mid = ctx.obj({ Type: 'Pages', Kids: [p2.ref, p3.ref], Count: 2, Parent: rootRef, MediaBox: [0, 0, 300, 300] });
    const midRef = ctx.register(mid);
    for (const p of [p2, p3]) {
      p.node.delete(PDFName.of('MediaBox'));
      p.node.set(PDFName.of('Parent'), midRef);
    }
    doc.catalog.Pages().set(PDFName.of('Kids'), ctx.obj([p1.ref, midRef]));
    const bytes = await doc.save();
    expect(await widthsOf(bytes)).toEqual([100, 300, 300]);

    const r = await organizePdf([{ name: 'n.pdf', bytes }], [pick(0, 2), pick(0, 0), pick(0, 1)]);
    expect(r.mode).toBe('in-place');
    expect(await widthsOf(r.bytes)).toEqual([300, 100, 300]);
    const out = await PDFDocument.load(r.bytes);
    expect(out.getPageCount()).toBe(3);
    // 모든 쪽이 루트 바로 밑에 있다
    const outRoot = out.catalog.get(PDFName.of('Pages'));
    for (const p of out.getPages()) expect(p.node.get(PDFName.of('Parent'))).toBe(outRoot);
    // 같은 파일로 쪽을 지우는 경우(copyPages)도 물려받은 크기를 가져간다
    const c = await organizePdf([{ name: 'n.pdf', bytes }], [pick(0, 1)]);
    expect(c.mode).toBe('copy');
    expect(await widthsOf(c.bytes)).toEqual([300]);
  });

  it('잘못된 입력', async () => {
    const a = await makePdf([100]);
    await expect(organizePdf([{ name: 'a.pdf', bytes: a }], [])).rejects.toThrow('남은 쪽이 없어요');
    await expect(organizePdf([{ name: 'a.pdf', bytes: a }], [pick(0, 3)])).rejects.toThrow('a.pdf: 4쪽이 없어요 (전체 1쪽)');
    await expect(organizePdf([{ name: 'x.pdf', bytes: new TextEncoder().encode('not a pdf') }], [pick(0, 0)])).rejects.toThrow('x.pdf: PDF를 읽지 못했어요');
  });

  it('같은 쪽을 두 번 넣으면 복사본 두 개 (원본 고치기 아님)', async () => {
    const a = await makePdf([100, 200]);
    const r = await organizePdf([{ name: 'a.pdf', bytes: a }], [pick(0, 0), pick(0, 0, 90), pick(0, 1)]);
    expect(r.mode).toBe('copy');
    expect(await widthsOf(r.bytes)).toEqual([100, 100, 200]);
    expect(await turnsOf(r.bytes)).toEqual([0, 90, 0]);
  });
});

/** 100·123·300 폭 3쪽, 1쪽에 '3쪽으로 가기' 링크(/Dest)와 '2쪽으로 가기' 링크(/A /GoTo), 1쪽에 양식 칸 */
async function makeLinkedPdf() {
  const doc = await PDFDocument.create();
  for (const w of [100, 123, 300]) doc.addPage([w, 400]).drawText(`page-${w}`, { x: 10, y: 10, size: 12 });
  const [p1, p2, p3] = doc.getPages();
  const ctx = doc.context;
  p1.node.addAnnot(ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], Dest: [p3.ref, 'Fit'] })));
  p1.node.addAnnot(ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 60, 50, 110], A: { S: 'GoTo', D: [p2.ref, 'Fit'] } })));
  doc.getForm().createTextField('memo').addToPage(p1, { x: 60, y: 50, width: 80, height: 20 });
  return doc.save();
}

/** 파일 안의 모든 쪽 객체 (페이지 목록에 없는 것 포함)의 폭 */
async function allPageDicts(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const inTree = new Set(doc.getPages().map((p) => p.ref));
  return doc.context
    .enumerateIndirectObjects()
    .filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('Page'))
    .map(([ref, o]) => ({ ref, orphan: !inTree.has(ref), box: (o as PDFDict).lookup(PDFName.of('MediaBox'))!.toString() }));
}

/** 쪽마다 링크 목적지가 몇 번째 쪽(1부터, 목록에 없으면 0)인지 */
async function linkTargets(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const pages = doc.getPages();
  const no = new Map(pages.map((p, i) => [p.ref, i + 1]));
  return pages.map((p) =>
    (p.node.Annots()?.asArray() ?? [])
      .map((r) => doc.context.lookup(r) as PDFDict)
      .filter((a) => a.get(PDFName.of('Subtype')) === PDFName.of('Link'))
      .map((a) => {
        const d = (a.lookup(PDFName.of('Dest')) ?? (a.lookup(PDFName.of('A')) as PDFDict).lookup(PDFName.of('D'))) as PDFArray;
        return no.get(d.get(0) as PDFRef) ?? 0;
      }),
  );
}

describe('쪽 복사 뒷정리 (링크·주석이 다른 쪽을 끌고 오지 않게)', () => {
  it('나누기: 1쪽만 뽑으면 링크 목적지(2·3쪽)가 파일에 들어가지 않고, 갈 곳 없는 링크는 빠진다', async () => {
    const [only1] = await splitPdf(await makeLinkedPdf(), [[0]]);
    const dicts = await allPageDicts(only1);
    expect(dicts.map((d) => [d.orphan, d.box])).toEqual([[false, '[ 0 0 100 400 ]']]);
    expect(await linkTargets(only1)).toEqual([[]]);
    // 양식 칸(위젯)의 모양은 남는다
    const doc = await PDFDocument.load(only1);
    expect(doc.getPage(0).node.Annots()?.size()).toBe(1);
  });

  it('나누기: 목적지 쪽도 같이 뽑으면 링크가 새 파일의 그 쪽으로 이어진다', async () => {
    const [out] = await splitPdf(await makeLinkedPdf(), [[2, 0]]);
    expect((await allPageDicts(out)).filter((d) => d.orphan)).toEqual([]);
    // 1쪽(이제 2번째)의 링크 중 3쪽으로 가는 것만 남고, 3쪽은 이제 1번째
    expect(await linkTargets(out)).toEqual([[], [1]]);
  });

  it('합치기: 링크가 각 파일 안의 쪽으로 이어지고 쪽이 두 벌 들어가지 않는다', async () => {
    const a = await makeLinkedPdf();
    const out = await mergePdfs([{ name: 'a', bytes: a }, { name: 'b', bytes: a }]);
    const dicts = await allPageDicts(out);
    expect(dicts.length).toBe(6);
    expect(dicts.filter((d) => d.orphan)).toEqual([]);
    expect(await linkTargets(out)).toEqual([[3, 2], [], [], [6, 5], [], []]);
  });

  it('페이지 정리: 지우면 고아 쪽 없이, 순서를 바꾸면 링크가 따라간다', async () => {
    const a = await makeLinkedPdf();
    const del = await organizePdf([{ name: 'a.pdf', bytes: a }], [pick(0, 0), pick(0, 2)]);
    expect(del.mode).toBe('copy');
    expect((await allPageDicts(del.bytes)).map((d) => [d.orphan, d.box])).toEqual([[false, '[ 0 0 100 400 ]'], [false, '[ 0 0 300 400 ]']]);
    expect(await linkTargets(del.bytes)).toEqual([[2], []]);
    const re = await organizePdf([{ name: 'a.pdf', bytes: a }], [pick(0, 2), pick(0, 1), pick(0, 0)]);
    expect(re.mode).toBe('in-place');
    expect(await linkTargets(re.bytes)).toEqual([[], [], [1, 2]]);
    expect((await PDFDocument.load(re.bytes)).getForm().getFields().length).toBe(1);
  });
});

