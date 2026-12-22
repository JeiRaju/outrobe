import assert from "node:assert/strict";
import { test } from "node:test";
import { closest, gap, gapToLine, importantPoints } from "../../web/js/outline.js";

test("distance to a line stops at its ends", () => {
  assert.equal(gapToLine([5, 3], [0, 0], [10, 0]), 3);
  assert.equal(gapToLine([13, 4], [0, 0], [10, 0]), 5);
  assert.equal(gapToLine([3, 4], [0, 0], [0, 0]), 5);
});

test("a straight traced line keeps only its ends, a corner keeps its bend", () => {
  const straight = Array.from({ length: 50 }, (_, i) => [i, 0]);
  assert.deepEqual(importantPoints(straight, 1), [0, 49]);
  const corner = [...straight, ...Array.from({ length: 50 }, (_, i) => [49, i + 1])];
  assert.deepEqual(importantPoints(corner, 1), [0, 49, 99]);
});

test("closest finds nothing out of reach", () => {
  const points = [
    [0, 0],
    [10, 0],
  ];
  assert.equal(
    closest(points, 5, (point) => gap(point, [9, 0])),
    1,
  );
  assert.equal(
    closest(points, 5, (point) => gap(point, [50, 0])),
    -1,
  );
});
