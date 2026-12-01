import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { PdfLibEngine } from '../src/organizer/pdfLibEngine';
import { PdfOpError } from '../src/organizer/pdfEngine';
import { dropOrder, duplicateOrder } from '../src/organizer/organizerLogic';

// Page i has width 100+i so identity stays observable across reorder/duplicate/merge/split.
async function make(n: number) {
  const d = await PDFDocument.create();
  for (let i = 1; i <= n; i++) d.addPage([100 + i, 200]);
  return d.save();
}

const widths = (e: PdfLibEngine, id: string) =>
  PDFDocument.load(e.bytes(id)).then((d) => d.getPages().map((p) => p.getWidth()));

const rejects = async (p: Promise<unknown>, code: string) => {
  try {
    await p;
    assert.fail('expected reject');
  } catch (e) {
    assert.ok(e instanceof PdfOpError && e.code === code, `got ${e}`);
  }
};

(async () => {
  const e = new PdfLibEngine();
  const a = await e.register(await make(5));

  const del = await e.deletePages(a.docId, [2, 4]);
  assert.deepEqual(await widths(e, del.docId), [101, 103, 105]);
  assert.equal((await widths(e, a.docId)).length, 5);
  await rejects(e.deletePages(a.docId, [1, 2, 3, 4, 5]), 'BAD_ARGS');
  await rejects(e.deletePages(a.docId, [6]), 'BAD_ARGS');

  assert.deepEqual(await widths(e, (await e.assemble(a.docId, [3, 1])).docId), [103, 101]);
  const dup = duplicateOrder(5, new Set([2]));
  assert.deepEqual(
    await widths(e, (await e.assemble(a.docId, dup.order)).docId),
    [101, 102, 102, 103, 104, 105]
  );
  const moved = dropOrder(5, new Set([1, 2]), 5);
  assert.deepEqual(
    await widths(e, (await e.assemble(a.docId, moved.order)).docId),
    [103, 104, 101, 102, 105]
  );
  const s1 = await e.assemble(a.docId, [1, 2, 3]);
  const s2 = await e.assemble(a.docId, [4, 5]);
  assert.equal(s1.pages, 3);
  assert.equal(s2.pages, 2);

  const b = await e.register(await make(2));
  const merged = await e.merge([a.docId, b.docId]);
  assert.equal(merged.pages, 7);
  assert.deepEqual((await widths(e, merged.docId)).slice(5), [101, 102]);
  assert.deepEqual(merged.sizes[0], [101, 200]);

  const r1 = await e.rotate(a.docId, [1, 3], 90);
  const r2 = await e.rotate(r1.docId, [1], 270);
  const rd = await PDFDocument.load(e.bytes(r2.docId));
  assert.deepEqual(
    rd.getPages().map((p) => p.getRotation().angle),
    [0, 0, 90, 0, 0]
  );

  const i0 = await e.insertBlank(a.docId, 0, 1);
  assert.deepEqual((await widths(e, i0.docId)).slice(0, 2), [101, 101]);
  const i3 = await e.insertBlank(a.docId, 3, 2);
  assert.deepEqual(await widths(e, i3.docId), [101, 102, 103, 103, 103, 104, 105]);
  const i5 = await e.insertBlank(a.docId, 5, 1);
  assert.equal(i5.pages, 6);
  await rejects(e.insertBlank(a.docId, 9, 1), 'BAD_ARGS');

  const c = await e.crop(a.docId, [1], { left: 10, top: 20, right: 0, bottom: 0 });
  let box = (await PDFDocument.load(e.bytes(c.docId))).getPage(0).getCropBox();
  assert.deepEqual([box.x, box.y, box.width, box.height], [10, 0, 101 - 10, 200 - 20]);
  const rot = await e.rotate(a.docId, [1], 90);
  const c2 = await e.crop(rot.docId, [1], { left: 10, top: 0, right: 0, bottom: 0 });
  box = (await PDFDocument.load(e.bytes(c2.docId))).getPage(0).getCropBox();
  assert.deepEqual([box.x, box.y, box.width, box.height], [0, 10, 101, 190]);
  await rejects(e.crop(a.docId, [1], { left: 90, top: 0, right: 90, bottom: 0 }), 'BAD_ARGS');

  const bad = await e.register(await make(1));
  (e as any).docs.set(bad.docId, new Uint8Array([1, 2, 3]));
  await rejects(e.merge([bad.docId]), 'CORRUPT');
  await rejects(e.merge(['nope']), 'NOT_FOUND');
  await e.discard(a.docId);
  await rejects(e.deletePages(a.docId, [1]), 'NOT_FOUND');

  console.log('pdfLibEngine: all assertions passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
