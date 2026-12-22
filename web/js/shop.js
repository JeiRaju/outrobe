/**
 * What is worth buying next, and what isn't. Rules only: no page code.
 *
 * How it decides:
 *   1. The closet is scored on 15 to 20 sample days (temperatures x occasions, some rainy)
 *      with the same rules as the outfit suggestions.
 *   2. Each idea is added to the closet in turn. Its gain is how many more, or better,
 *      outfits those days get.
 *   3. Owning the same colour already counts against it.
 *   4. The best idea is treated as bought, and the search repeats. That is why the list
 *      never suggests the same thing twice.
 */
import { lch } from "./colour.js";
import { OCCASIONS, score, together } from "./suggest.js";

export const COLOURS = {
  black: "#1b1b1d",
  charcoal: "#45474a",
  "light grey": "#a9abae",
  white: "#f3f2ee",
  cream: "#ece3cf",
  navy: "#1f2a44",
  "light blue": "#a9c4e0",
  "mid blue": "#4a6a94",
  olive: "#5b5f3a",
  "forest green": "#1f4a36",
  sage: "#a3b295",
  burgundy: "#6d2232",
  terracotta: "#b4593c",
  mustard: "#c99a2e",
  pink: "#dfb0b0",
  tan: "#b98d5f",
  stone: "#cdbea5",
  brown: "#5f4330",
};

/** What is worth trying: category, name, warmth, occasions, fine in rain, colours. */
const IDEAS = [
  ["top", "linen shirt", 1, "everyday beach work evening", true, "white,light blue,sage,terracotta,pink"],
  [
    "top",
    "cotton T-shirt",
    1,
    "everyday beach sport",
    true,
    "white,light grey,olive,navy,burgundy,terracotta,light blue",
  ],
  [
    "top",
    "polo shirt",
    1,
    "everyday beach work evening",
    true,
    "white,navy,forest green,burgundy,light blue",
  ],
  ["top", "Oxford shirt", 2, "everyday work evening", true, "white,light blue,pink"],
  [
    "top",
    "fine knit jumper",
    3,
    "everyday work evening",
    true,
    "light grey,cream,navy,forest green,burgundy,tan",
  ],
  ["top", "overshirt", 2, "everyday evening", true, "olive,tan,navy,mustard"],
  ["top", "sports top", 1, "sport everyday", true, "light blue,light grey,white"],
  ["bot", "linen trousers", 1, "everyday beach work evening", true, "stone,navy,white,olive"],
  ["bot", "chinos", 2, "everyday work evening", true, "stone,tan,navy,olive"],
  ["bot", "jeans", 2, "everyday evening", true, "mid blue,black"],
  ["bot", "tailored trousers", 2, "work evening", true, "charcoal,navy,light grey,brown"],
  ["bot", "chino shorts", 1, "everyday beach", true, "stone,navy,olive"],
  ["bot", "sports shorts", 1, "sport beach", true, "navy,light grey,black"],
  ["bot", "corduroy trousers", 3, "everyday work evening", true, "brown,olive,tan"],
  ["shoe", "leather loafers", 2, "everyday work evening", false, "brown,black"],
  ["shoe", "leather boots", 3, "everyday work evening", true, "brown,black"],
  ["shoe", "leather sneakers", 2, "everyday work evening", true, "white,tan"],
  ["shoe", "running shoes", 2, "sport everyday", false, "light grey,white,mid blue"],
  ["shoe", "sandals", 1, "beach everyday", true, "brown,tan"],
  ["hat", "cap", 1, "everyday beach sport", true, "stone,navy,olive"],
  ["hat", "bucket hat", 1, "everyday beach", true, "stone,navy,olive"],
  ["hat", "wool beanie", 3, "everyday evening", true, "light grey,navy,burgundy"],
].map(([kind, name, warm, occasions, wet, colours]) => ({
  kind,
  name,
  warm,
  wet,
  occasions: occasions.split(" "),
  colours: colours.split(","),
}));

/** Every kind of item that can be checked: [category, name]. */
export const TYPES = IDEAS.map((idea) => [idea.kind, idea.name]);

/** Colour families, each with a colour to draw it in. */
export const FAMILY = {
  black: "#232326",
  grey: "#8b8d90",
  white: "#f3f2ee",
  beige: "#d3c4a8",
  brown: "#74523a",
  red: "#a8323a",
  orange: "#c8693f",
  yellow: "#d3a63a",
  green: "#4c6b4a",
  navy: "#26324f",
  blue: "#5b86b5",
  purple: "#7a5a8c",
  pink: "#dba6ac",
};

const PLENTY = 3; // this many of one colour family...
const PLENTY_SHARE = 0.3; // ...making up this share of the category is enough
const TEMPERATURE = 1.1; // how sharply better outfits count for more

/** Which colour family a colour belongs to. Dark blue is navy, dark orange is brown, and so on. */
export function family(hex) {
  const { L, C, h } = lch(hex);
  if ((L < 26 && C < 8) || L < 12) return "black";
  if (C < 7) return L > 74 ? "white" : "grey";
  if (L > 90 && C < 14) return "white";
  if (h >= 345 || h < 40) {
    if (L > 65) return "pink";
    return h > 25 && h < 40 && C < 22 ? "brown" : "red";
  }
  if (h >= 310) return "purple";
  if (h >= 240) return L < 30 ? "navy" : "blue";
  if (h >= 200) return "blue";
  if (h >= 115) return "green";
  if (h >= 98) return L < 60 || C > 30 ? "green" : "beige";
  if (C < 38) return L > 62 ? "beige" : "brown";
  if (L < 45) return "brown";
  return h > 72 ? "yellow" : "orange";
}

/** The days a closet has to cover, by climate. */
function sampleDays(me) {
  const temperatures = { hot: [35, 31, 27], cool: [22, 14, 6] }[me && me.climate] || [32, 24, 16, 8];
  return temperatures.flatMap((feel, i) =>
    Object.keys(OCCASIONS).map((occ, j) => ({
      feel,
      low: feel - 4,
      uv: feel > 22 ? 8 : 2,
      rain: (i + j) % 3 ? 0 : 70, // every third day is wet
      occ,
      me,
    })),
  );
}

const byKind = (pieces) => {
  const groups = { top: [], bot: [], hat: [], shoe: [] };
  for (const piece of pieces) groups[piece.k].push(piece);
  return groups;
};

// Scores become amounts that can be added up: one great outfit is worth several poor ones.
const worth = (points) => Math.exp(points / TEMPERATURE);
const backToPoints = (total) => TEMPERATURE * Math.log(total + 1e-6);
const sum = (list, value) => list.reduce((total, item) => total + value(item), 0);

const outfitWorth = (top, bottom, day) =>
  worth(score(top, day) + score(bottom, day) + together(top, bottom, day));

/** What the closet is worth on each day: outfits, headwear and shoes separately. */
const closetValue = (own, days) =>
  days.map((day) => ({
    fit: sum(own.top, (top) => sum(own.bot, (bottom) => outfitWorth(top, bottom, day))),
    hat: sum(own.hat, (hat) => worth(score(hat, day))),
    shoe: sum(own.shoe, (shoe) => worth(score(shoe, day))),
  }));

/** A piece that isn't owned, in the shape the rules expect. */
function imagine(idea, tone, me) {
  const { L, C } = lch(tone);
  const likes = ((me && me.like) || []).map(Number);
  const fit = !likes.length || likes.includes(2) ? 2 : likes[0];
  return {
    k: idea.kind,
    n: idea.name,
    warm: idea.warm,
    occ: idea.occasions,
    wet: idea.wet,
    tone,
    L,
    C,
    pat: "",
    fit,
  };
}

// With no tops or bottoms yet, a neutral stand-in lets the other half still be judged.
const STAND_IN = { name: "", warm: 2, occasions: Object.keys(OCCASIONS), wet: true };

/** How much a new piece improves each day. */
function gains(piece, own, days, before) {
  const share = { hat: 0.3, shoe: 0.55 }[piece.k] || 1; // an outfit can do without a new hat
  if (piece.k === "hat" || piece.k === "shoe") {
    return days.map((day, i) => {
      const was = before[i][piece.k];
      return (backToPoints(was + worth(score(piece, day))) - backToPoints(was)) * share;
    });
  }
  const isTop = piece.k === "top";
  let others = isTop ? own.bot : own.top;
  if (!others.length) others = [imagine({ ...STAND_IN, kind: isTop ? "bot" : "top" }, "#777a80")];
  return days.map((day, i) => {
    const added = sum(others, (other) =>
      isTop ? outfitWorth(piece, other, day) : outfitWorth(other, piece, day),
    );
    return backToPoints(before[i].fit + added) - backToPoints(before[i].fit);
  });
}

const sameColour = (piece, own) =>
  own[piece.k].filter((other) => family(other.tone) === family(piece.tone)).length;
const isPlenty = (count, total) => count >= PLENTY && count / Math.max(1, total) >= PLENTY_SHARE;

/**
 * Everything the page says about a possible purchase.
 * `own` may include ideas treated as bought; `real` is what is truly in the closet.
 */
function judge(piece, own, days, before, real = own) {
  const perDay = gains(piece, own, days, before);
  const same = sameColour(piece, own);
  const average = sum(perDay, (gain) => gain) / perDay.length;
  const others = { top: real.bot, bot: real.top }[piece.k];
  const mildDay = { feel: 20, uv: 3, rain: 0, occ: "everyday", me: days[0].me };
  const matches = (other) =>
    (piece.k === "top" ? together(piece, other, mildDay) : together(other, piece, mildDay)) > 0.35;
  return {
    ...piece,
    gain: average - 0.12 * same - (isPlenty(same, own[piece.k].length) ? 0.8 : 0),
    same: sameColour(piece, real),
    family: family(piece.tone),
    day: days[perDay.indexOf(Math.max(...perDay))], // the day it helps most
    of: others ? others.length : null,
    pairs: others ? others.filter(matches).length : null,
  };
}

/** The best few things to add, each chosen as if the ones before it were already bought. */
export function ideas(pieces, me, count = 6) {
  const days = sampleDays(me);
  const real = byKind(pieces);
  const options = IDEAS.flatMap((idea) =>
    idea.colours.map((colour) => ({ ...imagine(idea, COLOURS[colour], me), colour })),
  );
  const chosen = [];
  while (chosen.length < count) {
    const own = byKind([...pieces, ...chosen]);
    const before = closetValue(own, days);
    let best = null;
    for (const option of options) {
      if (chosen.some((idea) => idea.n === option.n)) continue;
      if (chosen.filter((idea) => idea.k === option.k).length >= 2) continue; // keep the list varied
      const result = judge(option, own, days, before, real);
      if (!best || result.gain > best.gain) best = result;
    }
    if (!best || best.gain < 0.03) break; // nothing left that makes a difference
    chosen.push(best);
  }
  return chosen;
}

/** Colours in each category, most common first, and the ones there are already plenty of. */
export function balance(pieces) {
  const result = {};
  for (const [kind, list] of Object.entries(byKind(pieces))) {
    const counts = {};
    for (const piece of list) counts[family(piece.tone)] = (counts[family(piece.tone)] || 0) + 1;
    const colours = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    result[kind] = {
      total: list.length,
      colours,
      plenty: colours.filter(([, n]) => isPlenty(n, list.length)),
    };
  }
  return result;
}

/** Is this worth buying? Adds `verdict`: "skip", "maybe" or "buy". */
export function check(pieces, me, name, tone) {
  const idea = IDEAS.find((option) => option.name === name);
  const days = sampleDays(me);
  const own = byKind(pieces);
  const result = judge(imagine(idea, tone, me), own, days, closetValue(own, days));
  let verdict = "maybe";
  if (isPlenty(result.same, own[result.k].length) || result.gain < 0.02) verdict = "skip";
  else if (result.gain > 0.2) verdict = "buy";
  return { ...result, verdict };
}
