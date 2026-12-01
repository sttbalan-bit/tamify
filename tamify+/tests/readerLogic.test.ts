import assert from 'node:assert/strict';
import {
  clampPage,
  clampZoom,
  findInText,
  pageHeight,
  requestWidth,
  spreadFor,
  step,
} from '../src/reader/readerLogic';

assert.equal(clampZoom(10), 4);
assert.equal(clampZoom(0.1), 0.5);
assert.equal(clampZoom(1.333), 1.33);
assert.equal(clampPage(0, 10), 1);
assert.equal(clampPage(99, 10), 10);
assert.equal(clampPage(NaN, 10), 1);
assert.deepEqual(spreadFor(1, 10), [1]);
assert.deepEqual(spreadFor(2, 10), [2, 3]);
assert.deepEqual(spreadFor(3, 10), [2, 3]);
assert.deepEqual(spreadFor(10, 10), [10]);
assert.equal(step(1, 10, 'double', 1), 2);
assert.equal(step(2, 10, 'double', 1), 4);
assert.equal(step(4, 10, 'double', -1), 3);
assert.equal(step(2, 10, 'double', -1), 1);
assert.equal(step(10, 10, 'single', 1), 10);
assert.equal(step(1, 10, 'continuous', -1), 1);
assert.equal(requestWidth(400, 2.75), 1152);
assert.equal(requestWidth(4000, 3), 4096);
assert.equal(pageHeight([595, 842], 595), 842);
assert.equal(findInText('அரசு ஆணை Government Order', 'order', 3)[0].page, 3);
assert.equal(findInText('abc', '', 1).length, 0);
assert.equal(findInText('அரசு ஆணை', 'ஆணை', 1).length, 1);

console.log('readerLogic: all assertions passed');
