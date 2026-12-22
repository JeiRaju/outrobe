import assert from "node:assert/strict";
import { test } from "node:test";
import { lch, skinAt } from "../../web/js/colour.js";
import { explain, guess, personal, score, suggest, together } from "../../web/js/suggest.js";

/** A piece with sensible values, changed where a test needs it. */
function piece(k, tone, more = {}) {
  const { L, C } = lch(tone);
  return {
    id: `${k}-${tone.slice(1)}`,
    k,
    n: k,
    tone,
    L,
    C,
    pat: "",
    warm: 2,
    fit: 2,
    occ: ["everyday"],
    wet: true,
    ...more,
  };
}
const day = (more = {}) => ({ feel: 20, low: null, uv: 2, rain: 0, occ: "everyday", ...more });

/** The same "random" numbers every time. */
function seeded(seed = 1) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

test("names give away warmth, fit and occasions", () => {
  assert.equal(guess("top", "Linen shirt").warm, 1);
  assert.ok(guess("top", "Linen shirt").occ.includes("beach"));
  assert.equal(guess("top", "Wool jumper").warm, 3);
  assert.equal(guess("bot", "Slim jeans").fit, 1);
  assert.equal(guess("shoe", "Leather boots").wet, true);
  assert.equal(guess("shoe", "Canvas sneakers").wet, false);
  assert.equal(guess("top", "xyz").known, false);
});

test("light clothes win in the heat and warm ones in the cold", () => {
  const tee = piece("top", "#ffffff", { warm: 1 });
  const jumper = piece("top", "#ffffff", { warm: 3 });
  assert.ok(score(tee, day({ feel: 33 })) > score(jumper, day({ feel: 33 })));
  assert.ok(score(jumper, day({ feel: 6 })) > score(tee, day({ feel: 6 })));
});

test("dark clothes lose points on a hot day but not on a mild one", () => {
  const dark = piece("top", "#1b1b1d", { warm: 1 });
  const pale = piece("top", "#eeeeee", { warm: 1 });
  assert.ok(score(pale, day({ feel: 33 })) - score(dark, day({ feel: 33 })) > 3);
  assert.equal(score(pale, day({ feel: 20 })), score(dark, day({ feel: 20 })));
});

test("two patterns clash", () => {
  const plain = piece("bot", "#333333");
  const striped = piece("bot", "#333333", { pat: "stripe" });
  const checked = piece("top", "#dddddd", { pat: "check" });
  assert.equal(together(checked, plain, day()) - together(checked, striped, day()), 3);
});

test("suggestions suit the day whatever the dice say", () => {
  const pools = {
    top: [piece("top", "#eeeeee", { warm: 1 }), piece("top", "#1b1b1d", { warm: 3 })],
    bot: [piece("bot", "#d8c8a8", { warm: 1 }), piece("bot", "#222222", { warm: 3 })],
    hat: [piece("hat", "#222222", { warm: 3 })],
    shoe: [],
  };
  const random = seeded();
  for (let i = 0; i < 200; i++) {
    const outfit = suggest(pools, day({ feel: 34, uv: 9 }), random);
    assert.equal(outfit.top.warm, 1);
    assert.equal(outfit.bot.warm, 1);
    assert.equal(outfit.hat, null, "no beanie in the heat");
    assert.equal(outfit.shoe, null);
  }
});

test("suggestions vary", () => {
  const colours = ["#eeeeee", "#d8c8a8", "#a9c5d8", "#e8d0d0"];
  const pools = {
    top: colours.map((tone) => piece("top", tone)),
    bot: [piece("bot", "#333333")],
    hat: [],
    shoe: [],
  };
  const random = seeded();
  const seen = new Set(Array.from({ length: 60 }, () => suggest(pools, day(), random).top.id));
  assert.ok(seen.size >= 3);
});

test("a hat is offered in the sun to someone with little hair", () => {
  const cap = piece("hat", "#d8c8a8", { warm: 1, occ: ["beach"] });
  const pools = { top: [piece("top", "#eeeeee")], bot: [piece("bot", "#333333")], hat: [cap], shoe: [] };
  const sunny = { feel: 26, uv: 8 };
  assert.equal(suggest(pools, day(sunny), seeded()).hat, null);
  assert.equal(suggest(pools, day({ ...sunny, me: { hair: "bald" } }), seeded()).hat, cap);
  assert.equal(suggest(pools, day({ ...sunny, occ: "work", me: { hair: "bald" } }), seeded()).hat, null);
});

test("explanations warn about heat, rain and sun, worst first", () => {
  const outfit = {
    top: piece("top", "#1b1b1d", { warm: 1 }),
    bot: piece("bot", "#222222", { warm: 1 }),
    shoe: piece("shoe", "#ffffff", { wet: false }),
    hat: null,
  };
  const lines = explain(outfit, day({ feel: 32, uv: 8, rain: 70 }));
  const text = lines.map(([line]) => line).join(" ");
  assert.match(text, /Dark from top to bottom at 32°/);
  assert.match(text, /these shoes would soak/);
  assert.match(text, /Wear a hat and sunscreen/);
  assert.equal(lines[0][1], true);
  assert.ok(lines.length <= 4);
});

test("personal advice needs answers, and is never more than two lines", () => {
  const outfit = { top: piece("top", "#eeeeee", { fit: 1 }), bot: piece("bot", "#222222", { fit: 1 }) };
  assert.deepEqual(personal(outfit, {}), []);
  const lines = personal(outfit, { front: ["hips", "middle"], side: ["chest", "seat"], build: 4 });
  assert.equal(lines.length, 2);
});

test("skin tones run from light to deep", () => {
  let last = 101;
  for (let tone = 0; tone <= 9; tone += 0.5) {
    const { L } = lch(skinAt(tone));
    assert.ok(L < last);
    last = L;
  }
});
