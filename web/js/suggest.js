/**
 * Which outfit suits the day. Rules only: no page code, so they can be tested on their own.
 *
 * How it decides:
 *   1. Every piece gets points for the day (warmth, occasion, colour in the sun, rain).
 *   2. Every top is tried with every bottom, adding points for how they look together
 *      and, more gently, for how they suit the owner.
 *   3. One of the good results is drawn at random, better ones more often.
 *      That keeps suggestions sensible without repeating the same outfit.
 *
 * @typedef {Object} Piece  Short names, because this is also the saved format.
 * @property {"top"|"bot"|"hat"|"shoe"} k  category
 * @property {string} n     name
 * @property {number} L     lightness of its main colour, 0 to 100
 * @property {number} C     strength of its main colour
 * @property {string} tone  its main colour, "#rrggbb"
 * @property {string} pat   pattern, or ""
 * @property {1|2|3} warm   light, medium or warm
 * @property {1|2|3} fit    slim, regular or loose
 * @property {string[]} occ occasions it is good for
 * @property {boolean} wet  fine in the rain
 *
 * @typedef {Object} Day
 * @property {number} feel  the warmest it will feel, in °C
 * @property {?number} low  the coolest it will feel
 * @property {number} uv    highest UV index
 * @property {number} rain  chance of rain, in %
 * @property {string} occ   the occasion
 * @property {Object} [me]  the owner's profile, every answer optional
 */
import { clamp, lch, skinAt } from "./colour.js";

/** Each occasion: [name, icon]. */
export const OCCASIONS = {
  everyday: ["Everyday", "house-simple"],
  beach: ["Beach", "island"],
  work: ["Work", "briefcase"],
  evening: ["Evening", "martini"],
  sport: ["Exercise", "barbell"],
};
/** How an occasion reads inside a sentence. */
export const OCCASION_TEXT = {
  everyday: "everyday wear",
  beach: "the beach",
  work: "work",
  evening: "an evening out",
  sport: "exercise",
};
export const WARMTH = { 1: "Light", 2: "Medium", 3: "Warm" };
export const FIT = { 1: "Slim", 2: "Regular", 3: "Loose" };

const RAINY = 50; // % chance from which rain counts
const HOT = 27; // °C from which dark clothes are mentioned
const DARK = 32; // lightness below which a piece counts as dark

/* ── A first guess from the name ───────────────────────────────────────── */

const LIGHT_WORDS =
  /linen|short.?sleeve|\btee\b|t-?shirt|tank|singlet|vest top|shorts|\bpolo\b|sandal|slides|flip|thongs|\bcap\b|visor|straw/;
const WARM_WORDS =
  /knit|half.?zip|jumper|sweater|hoodie|cardigan|jacket|coat|wool|merino|fleece|sweat|puffer|cord|beanie|boot|flannel/;
const SLIM_WORDS = /slim|skinny|fitted|tapered/;
const LOOSE_WORDS = /wide|pleat|relaxed|loose|oversize|boxy|baggy|easy|cargo/;
const RAINPROOF_SHOES = /boot|leather|rain|sandal|slides|flip|thongs/;

/** Words in a name, and the occasions they suggest on top of "everyday". */
const OCCASION_WORDS = {
  top: [
    [/tee\b|t-?shirt|tank|singlet/, ["beach", "sport"]],
    [/polo/, ["work", "evening"]],
    [/linen/, ["beach", "work", "evening"]],
    [/shirt/, ["work", "evening"]],
    [/knit|cardigan|merino|half.?zip/, ["work", "evening"]],
    [/jersey|gym|running/, ["sport"]],
  ],
  bot: [
    [/swim|board ?short/, ["beach", "sport"]],
    [/shorts/, ["beach", "sport"]],
    [/gym|running|jogger|track/, ["sport"]],
    [/chino|trouser|pleat|slack/, ["work", "evening"]],
    [/jean|denim/, ["evening"]],
  ],
  hat: [
    [/cap\b|visor/, ["beach", "sport"]],
    [/straw|bucket|brim|panama/, ["beach"]],
  ],
  shoe: [
    [/sandal|slides|flip|thongs/, ["beach"]],
    [/runner|trainer|gym/, ["sport"]],
    [/canvas/, ["beach", "evening"]],
    [/boot|loafer|oxford|derby|leather|dress/, ["work", "evening"]],
    [/sneaker/, ["evening"]],
  ],
};

/** Warmth, fit and occasions guessed from a piece's name. The owner can correct them. */
export function guess(kind, name) {
  const text = String(name || "").toLowerCase();
  const light = LIGHT_WORDS.test(text);
  const heavy = WARM_WORDS.test(text);
  let known = light || heavy;

  let warm = kind === "hat" ? 1 : 2;
  if (light && heavy) warm = 2;
  else if (light) warm = 1;
  else if (heavy) warm = 3;

  let occ = ["everyday"];
  for (const [words, occasions] of OCCASION_WORDS[kind] || []) {
    if (!words.test(text)) continue;
    occ.push(...occasions);
    known = true;
    if (kind !== "top") break; // "linen shirt" is both, but "leather boots" need only one match
  }
  if (/swim/.test(text)) occ = ["beach", "sport"];

  let fit = 2;
  if (SLIM_WORDS.test(text)) fit = 1;
  else if (LOOSE_WORDS.test(text)) fit = 3;

  return { fit, warm, occ: [...new Set(occ)], wet: kind !== "shoe" || RAINPROOF_SHOES.test(text), known };
}

/* ── Points ────────────────────────────────────────────────────────────── */

/** Warmth to aim for: 3 at 12° falling to 1 at 26°, shifted for people who feel hot or cold easily. */
const idealWarmth = (day) => clamp(3 - (day.feel + 3 * ((day.me && day.me.temp) || 0) - 12) / 7, 1, 3);
/** 0 below 24°, rising to 1 at 32°. */
const heatOf = (day) => clamp((day.feel - 24) / 8, 0, 1);
const isWet = (day) => day.rain >= RAINY;
const isCold = (day) => day.feel < 14;
const darkness = (piece) => clamp((50 - piece.L) / 50, 0, 1);

// Dark cloth soaks up sun. It matters most on top, least on the feet.
const SUN_WEIGHT = { top: 5, bot: 2.5, hat: 1.5, shoe: 0.5 };

/** Points for one piece on a day. 0 is ideal, lower is worse. */
export function score(piece, day) {
  const heat = heatOf(day);
  const target = piece.k === "hat" ? (isCold(day) ? 3 : 1) : idealWarmth(day);
  const off = piece.warm - target;

  // Too warm is worse than too light, and worse still in the heat.
  let points = off > 0 ? -off * off * (2 + 2 * heat) : -off * off * 1.6;
  if (piece.k === "shoe") points *= 0.4;

  if (!piece.occ.includes(day.occ)) points -= day.occ === "everyday" ? 2 : 6;
  points -= heat * darkness(piece) * SUN_WEIGHT[piece.k];
  if (day.occ === "beach") points -= darkness(piece) * 1.5;

  if (isWet(day)) {
    if (!piece.wet) points -= 3;
    if (piece.k === "bot" && piece.L > 65) points -= 1.5; // pale trousers show splashes
  }
  if (day.recent && day.recent.has(piece.id)) points -= 1.5; // worn in the last few days
  if (day.now && day.now.includes(piece.id)) points -= 1.2; // already on screen
  return points;
}

/** Points for a top and bottom together. */
export function together(top, bottom, day) {
  let points = 0.8 * Math.min(1, Math.abs(top.L - bottom.L) / 30); // some contrast is good
  if (top.L < DARK && bottom.L < DARK) points -= 7 * heatOf(day); // all dark in the heat
  if (top.pat && bottom.pat) points -= 3; // two patterns
  if (top.C > 30 && bottom.C > 30) points -= 1.5; // two strong colours
  const personalPoints = advice(top, bottom, day.me).reduce((sum, [value]) => sum + value, 0);
  return points + clamp(personalPoints, -2, 2); // the profile never outweighs the weather
}

/* ── The owner ─────────────────────────────────────────────────────────── */

/**
 * Common styling advice for a body and colouring, as [points, reason] pairs.
 * An empty reason counts towards the points but is never shown.
 */
function advice(top, bottom, me) {
  if (!me) return [];
  const notes = [];
  const add = (points, reason) => notes.push([points, reason]);
  const has = (question, answer) => !!me[question] && me[question].includes(answer);

  const contrast = top.L - bottom.L; // above 0: lighter on top
  const closeTones = Math.abs(contrast) < 18;
  const fullMiddle = has("front", "middle") || has("side", "stomach");
  const balanced = has("front", "hips") && has("front", "shoulders"); // wide at both ends
  const looseAllOver = top.fit === 3 && bottom.fit === 3;

  if (me.stature === 1) {
    if (closeTones) add(0.6, "Close tones from top to bottom make you look taller.");
    if (looseAllOver) add(-0.8, "Loose on top and bottom can swamp a shorter frame.");
  }
  if (me.stature === 3 && !closeTones) add(0.3, "The contrast breaks up a tall frame nicely.");

  if (has("front", "hips") && !balanced) {
    if (contrast > 10) add(0.7, "Lighter on top balances your hips.");
    if (bottom.fit === 1) add(-0.6, "Slim bottoms put the focus on your hips.");
  }
  if (has("front", "shoulders") && !balanced) {
    if (contrast < -5) add(0.7, "Darker on top balances your shoulders.");
    if (bottom.fit === 3) add(0.4, "Looser bottoms balance your shoulders.");
  }
  if (has("front", "straight") && !closeTones)
    add(0.4, "The change of tone gives a straight shape a waistline.");
  if (has("front", "waist") && top.fit === 3) add(-0.4, "A loose top hides your waist.");

  if (fullMiddle) {
    if (top.fit === 1) add(-0.9, "A slim top clings around your middle.");
    if (closeTones) add(0.5, "Close tones make one clean line over your middle.");
  }
  if (has("side", "chest") && top.fit === 1) add(-0.5, "A slim top may pull across your chest.");
  if (has("side", "seat") && bottom.fit === 1) add(-0.6, "Slim bottoms may pull at the back.");

  if (me.build === 1 && looseAllOver) add(-0.7, "Loose on top and bottom can hang off a slight build.");
  if (me.build >= 3 && top.fit === 1 && !fullMiddle)
    add(-0.5, "A regular cut would sit better than this slim top.");

  const colour = lch(top.tone || "#777777"); // the top sits next to the face
  if (me.tone != null) {
    const gap = Math.abs(colour.L - lch(skinAt(me.tone, me.under)).L);
    if (gap < 12 && colour.C < 28)
      add(-0.9, "This top is close to your skin tone, so it can look flat near your face.");
    else if (gap > 35) add(0.4, "This top stands out well against your skin tone.");
  }
  if (colour.C > 12 && (me.under === "warm" || me.under === "cool")) {
    const warmColour = colour.h > 20 && colour.h < 125;
    const coolColour = colour.h > 170 && colour.h < 345;
    if (me.under === "warm" ? warmColour : coolColour) {
      add(0.5, `A ${me.under} colour near your face suits your undertone.`);
    } else if (warmColour || coolColour) add(-0.3, "");
  }

  if (me.like && me.like.length) {
    const distance = (fit) => Math.min(...me.like.map((liked) => Math.abs(fit - liked)));
    const off = distance(top.fit) + distance(bottom.fit);
    if (off) add(-0.4 * off, "");
  }
  return notes;
}

/** Up to two lines on how an outfit suits the owner: [text, whether it is something to watch]. */
export function personal(outfit, me) {
  if (!outfit.top || !outfit.bot) return [];
  return advice(outfit.top, outfit.bot, me)
    .filter(([, reason]) => reason)
    .sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]))
    .slice(0, 2)
    .map(([points, reason]) => [reason, points < 0]);
}

/* ── Choosing ──────────────────────────────────────────────────────────── */

/** Draws one value at random. Better scores are likelier, and poor ones never come up. */
function draw(options, random) {
  if (!options.length) return null;
  const best = Math.max(...options.map((option) => option.points));
  const good = options
    .filter((option) => option.points > best - 3.5)
    .map((option) => ({ ...option, weight: Math.exp((option.points - best) / 1.1) }));
  let left = random() * good.reduce((sum, option) => sum + option.weight, 0);
  for (const option of good) {
    left -= option.weight;
    if (left <= 0) return option.value;
  }
  return good[good.length - 1].value;
}

const needsCover = (me) => !!me && (me.hair === "thin" || me.hair === "bald");

/** Whether a hat makes sense at all today, for the weather or because the owner likes one. */
function hatSuits(hat, day) {
  const useful =
    hat.occ.includes(day.occ) ||
    (day.occ !== "work" && needsCover(day.me) && (day.me.cover || day.uv >= 3 || isCold(day)));
  return useful && Math.abs(hat.warm - (isCold(day) ? 3 : 1)) < 2;
}

/**
 * Picks an outfit for the day.
 * @param {Object<string, Piece[]>} pools  clean pieces per category. A locked category holds
 *   one piece, a skipped one is empty.
 * @returns {{top: ?Piece, bot: ?Piece, hat: ?Piece, shoe: ?Piece}}
 */
export function suggest(pools, day, random = Math.random) {
  const rated = (kind) => (pools[kind] || []).map((value) => ({ value, points: score(value, day) }));
  const tops = rated("top");
  const bottoms = rated("bot");
  const pairs = tops.flatMap((top) =>
    bottoms.map((bottom) => ({
      value: [top.value, bottom.value],
      points: top.points + bottom.points + together(top.value, bottom.value, day),
    })),
  );
  const [top, bot] = pairs.length ? draw(pairs, random) : [draw(tops, random), draw(bottoms, random)];
  const shoe = draw(rated("shoe"), random);
  const hats = rated("hat");
  const hatLocked = hats.length === 1 && day.locked && day.locked.has("hat");
  const hat = draw(hatLocked ? hats : hats.filter((option) => hatSuits(option.value, day)), random);
  return { top, bot, shoe, hat };
}

/* ── Explaining ────────────────────────────────────────────────────────── */

/** What to know about an outfit on that day, most urgent first: [text, whether to watch it]. */
export function explain(outfit, day) {
  const { top, bot, shoe, hat } = outfit;
  if (!top || !bot) return [];
  const lines = [];
  const good = (text) => lines.push([text, false]);
  const watch = (text) => lines.push([text, true]);
  const degrees = Math.round(day.feel) + "°";
  const uv = Math.round(day.uv);

  const unsuited = [top, bot, shoe, hat].filter((piece) => piece && !piece.occ.includes(day.occ));
  if (unsuited.length) {
    const plural = unsuited.length > 1 || unsuited[0].k === "bot" || unsuited[0].k === "shoe";
    const names = unsuited.map((piece) => piece.n).join(" and ");
    watch(`${names} ${plural ? "aren't" : "isn't"} marked for ${OCCASION_TEXT[day.occ]}.`);
  }

  if (day.feel >= HOT) {
    if (top.L < DARK && bot.L < DARK)
      watch(`Dark from top to bottom at ${degrees} will feel hotter in the sun.`);
    else if (top.L >= 50) good(`A pale top reflects the sun at ${degrees}.`);
    else if (top.L < DARK) watch(`This top is dark for ${degrees}.`);
  }

  const ideal = idealWarmth(day);
  if (top.warm - ideal > 0.9) watch(`The top is warm for ${degrees}.`);
  else if (ideal - top.warm > 0.9) watch(`The top is light for ${degrees}. Add a layer.`);
  else
    good(
      `${{ 1: "Light fabric", 2: "Medium weight", 3: "A warm layer" }[top.warm]} on top suits ${degrees}.`,
    );
  if (hat && hat.warm === 3 && day.feel >= 22) watch(`${hat.n} is too warm for ${degrees}.`);

  if (isWet(day)) {
    const chance = Math.round(day.rain) + "% chance of rain";
    if (shoe && !shoe.wet) watch(`${chance}, and these shoes would soak.`);
    else good(`${chance}. Take an umbrella.`);
  }

  if (needsCover(day.me) && day.uv >= 3) {
    if (hat) good(`The hat protects your scalp: UV reaches ${uv}.`);
    else watch(`UV reaches ${uv}. Cover your scalp with a hat or sunscreen.`);
  } else if (needsCover(day.me) && day.feel < 12 && !hat) {
    watch(`A beanie would keep your head warm at ${degrees}.`);
  } else if (day.uv >= 6) {
    if (hat && hat.warm < 3) good(`Good call on the hat: UV reaches ${uv}.`);
    else watch(`UV reaches ${uv}. Wear a hat and sunscreen.`);
  }

  if (day.low != null && day.feel - day.low >= 9) {
    good(`It drops to ${Math.round(day.low)}° later. Bring something warmer.`);
  }
  return lines.sort((a, b) => b[1] - a[1]).slice(0, 4);
}
