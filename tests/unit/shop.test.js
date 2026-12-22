import assert from "node:assert/strict";
import { test } from "node:test";
import { lch } from "../../web/js/colour.js";
import { COLOURS, TYPES, balance, check, family, ideas } from "../../web/js/shop.js";

const ALL_DAY = ["everyday", "beach", "work", "evening", "sport"];

function piece(k, colour, more = {}) {
  const tone = COLOURS[colour];
  const { L, C } = lch(tone);
  return { id: k + colour, k, n: k, tone, L, C, pat: "", warm: 2, fit: 2, occ: ALL_DAY, wet: true, ...more };
}

test("every colour on offer lands in a sensible family", () => {
  assert.equal(family(COLOURS.black), "black");
  assert.equal(family(COLOURS.white), "white");
  assert.equal(family(COLOURS.navy), "navy");
  assert.equal(family("#e84a9a"), "red"); // strong pinks once counted as green
  assert.equal(family("#f4b6cd"), "pink");
  assert.equal(family("#2f7d4a"), "green");
});

test("a fourth black top is not worth it", () => {
  const closet = [
    ...[1, 2, 3].map((n) => piece("top", "black", { id: `t${n}` })),
    piece("bot", "navy"),
    piece("bot", "black"),
  ];
  const name = TYPES.find(([kind]) => kind === "top")[1];
  assert.equal(check(closet, {}, name, COLOURS.black).verdict, "skip");
  assert.notEqual(check(closet, {}, name, COLOURS.white).verdict, "skip");
});

test("ideas are varied and never repeat", () => {
  const list = ideas([piece("top", "black"), piece("bot", "black")], {});
  assert.ok(list.length >= 4);
  assert.equal(new Set(list.map((idea) => idea.n)).size, list.length);
  for (const kind of ["top", "bot", "hat", "shoe"]) {
    assert.ok(list.filter((idea) => idea.k === kind).length <= 2);
  }
});

test("an empty closet still gets ideas", () => {
  assert.ok(ideas([], {}).length > 0);
});

test("the balance counts colours and points out too many", () => {
  const closet = [1, 2, 3].map((n) => piece("top", "black", { id: `t${n}` }));
  const { top, shoe } = balance([...closet, piece("top", "white")]);
  assert.deepEqual(top.colours, [
    ["black", 3],
    ["white", 1],
  ]);
  assert.deepEqual(top.plenty, [["black", 3]]);
  assert.equal(shoe.total, 0);
});
