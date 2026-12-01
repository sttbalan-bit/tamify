import assert from 'node:assert/strict';
import {
  History,
  canDelete,
  dropOrder,
  duplicateOrder,
  extractOrder,
  moveOrder,
  parseRanges,
  rangePages,
} from '../src/organizer/organizerLogic';

const r = parseRanges('1-3, 5 ; 7–9', 10);
assert.ok(r.ok && r.ranges.length === 3 && r.ranges[2].to === 9);
assert.ok(!parseRanges('0-2', 10).ok);
assert.ok(!parseRanges('3-2', 10).ok);
assert.ok(!parseRanges('1-11', 10).ok);
assert.ok(!parseRanges('a', 10).ok);
assert.ok(!parseRanges(' ', 10).ok);
assert.deepEqual(rangePages({ from: 4, to: 6 }), [4, 5, 6]);
assert.deepEqual(extractOrder(new Set([5, 2, 2])), [2, 5]);

const d = duplicateOrder(4, new Set([2, 4]));
assert.deepEqual(d.order, [1, 2, 2, 3, 4, 4]);
assert.deepEqual(d.copies, [3, 6]);

let m = moveOrder(5, new Set([2, 3]), -1);
assert.deepEqual(m.order, [2, 3, 1, 4, 5]);
assert.deepEqual(m.selection, [1, 2]);
m = moveOrder(5, new Set([1]), -1);
assert.equal(m.changed, false);
m = moveOrder(5, new Set([4, 5]), 1);
assert.equal(m.changed, false);
m = moveOrder(5, new Set([2, 4]), 1);
assert.deepEqual(m.order, [1, 3, 2, 5, 4]);
assert.deepEqual(m.selection, [3, 5]);
m = moveOrder(4, new Set([1, 3]), -1);
assert.deepEqual(m.order, [1, 3, 2, 4]);

let dr = dropOrder(5, new Set([1, 2]), 5);
assert.deepEqual(dr.order, [3, 4, 1, 2, 5]);
assert.deepEqual(dr.selection, [3, 4]);
dr = dropOrder(5, new Set([5]), 1);
assert.deepEqual(dr.order, [5, 1, 2, 3, 4]);
dr = dropOrder(5, new Set([2]), 6);
assert.deepEqual(dr.order, [1, 3, 4, 5, 2]);
dr = dropOrder(5, new Set([2]), 2);
assert.equal(dr.changed, false);
dr = dropOrder(5, new Set([2]), 3);
assert.equal(dr.changed, false);

assert.ok(canDelete(new Set([1]), 3));
assert.ok(!canDelete(new Set([1, 2, 3]), 3));
assert.ok(!canDelete(new Set(), 3));

const h = new History<string>('a', 3);
assert.deepEqual(h.push('b'), []);
h.push('c');
assert.equal(h.current, 'c');
assert.equal(h.undo(), 'b');
assert.equal(h.redo(), 'c');
assert.ok(!h.canRedo);
h.undo();
assert.deepEqual(h.push('x'), ['c']);
assert.deepEqual(h.all, ['a', 'b', 'x']);
assert.deepEqual(h.push('y'), ['a']);
assert.equal(h.current, 'y');
assert.ok(h.canUndo);
assert.equal(h.undo(), 'x');
assert.equal(h.undo(), 'b');
assert.ok(!h.canUndo);

console.log('organizerLogic: all assertions passed');
