/**
 * Everything that is remembered between visits, saved as data/closet.json by the local server.
 *
 * The file could be edited by hand or come from an older version, so every value is checked
 * on the way in. The short property names are the saved format: renaming one needs a
 * migration for existing closets.
 */
import { api, getJson } from "./api.js";
import { toast } from "./dom.js";
import { KINDS } from "./kinds.js";
import { FIT, OCCASIONS, guess } from "./suggest.js";

export const state = {
  me: {}, //          answers about the owner
  met: false, //      whether the first-time questions were answered or skipped
  own: [], //         the owner's pieces
  edits: [], //       changed copies of demo pieces
  hidden: [], //      ids of hidden demo pieces
  dirty: [], //       ids of pieces in the wash
  off: [], //         optional categories that are switched off
  log: {}, //         outfits worn, by day: { "2026-12-23": [top, bottom, hat, shoes] }
  place: null, //     town for the forecast: { n: name, lat, lon }
  occ: "everyday", // chosen occasion
  when: "own", //     "today", "tomorrow" or "own"
  own_t: 24, //       temperature set by hand
  own_r: false, //    rain set by hand
};

/** The sample clothes, as they come. Edits to them live in state.edits. */
export let demoPieces = [];
/** Whether background removal is installed. */
export let hasRemover = false;

/* ── Questions about the owner ─────────────────────────────────────────── */

/** Each question: [title, { answer: label }]. Skin tone is a slider, so it isn't listed here. */
export const QUESTIONS = {
  front: [
    "Shape from the front, pick all that fit",
    {
      straight: "Straight",
      hips: "Wider hips",
      shoulders: "Wider shoulders",
      waist: "Defined waist",
      middle: "Fuller middle",
    },
  ],
  side: [
    "Shape from the side, pick all that fit",
    { even: "Even", chest: "Fuller chest", stomach: "Fuller stomach", seat: "Fuller seat" },
  ],
  stature: ["Height", { 1: "Shorter", 2: "Average", 3: "Taller" }],
  build: ["Build", { 1: "Slight", 2: "Medium", 3: "Broad", 4: "Fuller" }],
  under: [
    "Undertone",
    { cool: "Cool: veins look blue", neutral: "Neutral or not sure", warm: "Warm: veins look green" },
  ],
  hair: ["Hair levels", { full: "Full", thin: "Thinning or receding", bald: "Shaved or bald" }],
  cover: ["Hats", { no: "Only when the weather calls for it", yes: "I like to cover my head" }],
  temp: ["In the heat and cold", { "-1": "I get cold easily", 0: "About average", 1: "I get hot easily" }],
  climate: [
    "Weather where you live",
    { hot: "Hot all year", mixed: "Changes with the seasons", cool: "Mostly cool" },
  ],
  like: ["Fit you like, pick all that apply", FIT],
};

/** Questions that take several answers. */
export const MULTIPLE = ["front", "side", "like"];

/** Answers that rule each other out: choosing one switches the others off. */
export const CONTRADICTS = {
  straight: ["waist"],
  waist: ["straight", "middle"],
  middle: ["waist"],
  even: ["chest", "stomach", "seat"],
  chest: ["even"],
  stomach: ["even"],
  seat: ["even"],
};

export const DEEPEST_TONE = 9;
export const MADE_FOR = { men: "Men's", women: "Women's", unisex: "Unisex" };

/* ── Checking what comes in ────────────────────────────────────────────── */

const ID = /^[a-z0-9-]{2,32}$/;
const COLOUR = /^#[0-9a-f]{6}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const isId = (value) => typeof value === "string" && ID.test(value);
const textOf = (value, longest) => (typeof value === "string" ? value.slice(0, longest) : "");
const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

function numberOf(value, low, high, fallback) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(high, Math.max(low, value));
}

const checkIds = (value) => [...new Set(listOf(value).filter(isId))];

/** Only known answers survive, in the type the rules expect. */
export function checkProfile(value) {
  const answers = isObject(value) ? value : {};
  const profile = {};
  for (const [question, [, options]] of Object.entries(QUESTIONS)) {
    const given = [answers[question] ?? []].flat().map(String);
    const valid = [...new Set(given.filter((answer) => Object.hasOwn(options, answer)))];
    if (!valid.length) continue;
    if (MULTIPLE.includes(question)) profile[question] = valid;
    else profile[question] = Number.isNaN(Number(valid[0])) ? valid[0] : Number(valid[0]);
  }
  if (typeof answers.tone === "number" && answers.tone >= 0 && answers.tone <= DEEPEST_TONE) {
    profile.tone = answers.tone;
  }
  return profile;
}

/** Warmth, fit and occasions: as saved, or else guessed from the name. */
export function describe(piece) {
  const guessed = guess(piece.k, piece.n);
  const saved = listOf(piece.occ).filter((name) => Object.hasOwn(OCCASIONS, name));
  return {
    fit: oneOf(piece.fit, [1, 2, 3], guessed.fit),
    warm: oneOf(piece.warm, [1, 2, 3], guessed.warm),
    occ: saved.length ? saved : guessed.occ,
    wet: typeof piece.wet === "boolean" ? piece.wet : guessed.wet,
    told: piece.told === true || guessed.known, // false: ask the owner to fill it in
  };
}

function checkPiece(piece) {
  return {
    id: piece.id,
    k: piece.k,
    n: textOf(piece.n, 60),
    size: textOf(piece.size, 14),
    who: Object.hasOwn(MADE_FOR, piece.who) ? piece.who : "",
    // the cut-out: its size, a version that changes with every new cut, and where it sat in the photo
    w: numberOf(piece.w, 8, 4000, 600),
    h: numberOf(piece.h, 8, 4000, 600),
    cv: numberOf(piece.cv, 0, 1e9, 0),
    at: listOf(piece.at).length === 2 ? piece.at.map((edge) => numberOf(edge, 0, 4000, 0)) : null,
    photo: Boolean(piece.photo), // true while the background is still there
    // where the body or waistband is, as shares of the picture (see measure() in image.js)
    bw: numberOf(piece.bw, 0.2, 1, 0.7),
    ww: numberOf(piece.ww, 0.2, 1, 0.7),
    ax: numberOf(piece.ax, 0, 1, 0.5),
    dy: numberOf(piece.dy, 0, 0.3, 0),
    // colour
    tone: COLOUR.test(piece.tone) ? piece.tone : "#777777",
    L: numberOf(piece.L, 0, 100, 40),
    C: numberOf(piece.C, 0, 150, 5),
    earth: Boolean(piece.earth),
    denim: Boolean(piece.denim),
    pat: textOf(piece.pat, 20),
    ...describe(piece),
  };
}

export function checkPieces(value) {
  const seen = new Set();
  return listOf(value)
    .filter((piece) => {
      if (!isObject(piece) || !isId(piece.id) || !Object.hasOwn(KINDS, piece.k) || seen.has(piece.id))
        return false;
      seen.add(piece.id);
      return true;
    })
    .map(checkPiece);
}

function checkLog(value) {
  const isOutfit = (ids) =>
    Array.isArray(ids) && ids.length >= 2 && ids.length <= 8 && ids.every((id) => id === "" || isId(id));
  const entries = Object.entries(isObject(value) ? value : {});
  return Object.fromEntries(entries.filter(([day, ids]) => DATE.test(day) && isOutfit(ids)));
}

function checkPlace(value) {
  if (!isObject(value) || typeof value.lat !== "number" || typeof value.lon !== "number") return null;
  return {
    n: textOf(value.n, 80),
    lat: numberOf(value.lat, -90, 90, 0),
    lon: numberOf(value.lon, -180, 180, 0),
  };
}

/** Turns whatever was saved into a complete, valid state. */
export function checkState(saved) {
  const s = isObject(saved) ? saved : {};
  return {
    me: checkProfile(s.me),
    met: s.met === true,
    own: checkPieces(s.own),
    edits: checkPieces(s.edits),
    hidden: checkIds(s.hidden),
    dirty: checkIds(s.dirty),
    off: checkIds(s.off).filter((kind) => KINDS[kind] && KINDS[kind].optional),
    log: checkLog(s.log),
    place: checkPlace(s.place),
    occ: Object.hasOwn(OCCASIONS, s.occ) ? s.occ : "everyday",
    when: oneOf(s.when, ["today", "tomorrow", "own"], "own"),
    own_t: numberOf(s.own_t, -5, 42, 24),
    own_r: s.own_r === true,
  };
}

/* ── Loading and saving ────────────────────────────────────────────────── */

let revision = 0; // goes up with every save, so two open tabs can't overwrite each other
let loaded = false;
let saving = null;
let saveAgain = false;

export const isLoaded = () => loaded;

export async function loadState() {
  try {
    const [saved, demo, server] = await Promise.all(["api/state", "api/demo", "api/ping"].map(getJson));
    Object.assign(state, checkState(saved.state));
    demoPieces = checkPieces(demo).map((piece) => ({ ...piece, demo: true, src: `demo/${piece.id}.webp` }));
    hasRemover = server.ai === true;
    revision = saved.rev;
    loaded = true;
  } catch {
    toast("Outrobe could not read its files. Close this tab and open it again.", 60000);
  }
}

/**
 * Saves the whole state. Calls made while a save is under way are combined into one more
 * save afterwards. Resolves once everything is on disk.
 */
export function save() {
  if (!loaded) return Promise.resolve(); // never write over a closet that could not be read
  if (saving) {
    saveAgain = true;
    return saving;
  }
  saving = (async () => {
    do {
      saveAgain = false;
      await saveOnce();
    } while (saveAgain);
    saving = null;
  })();
  return saving;
}

async function saveOnce() {
  try {
    const response = await api("api/state", {
      method: "PUT",
      body: JSON.stringify({ rev: revision, state }),
    });
    revision = (await response.json()).rev;
  } catch (error) {
    if (error.status === 409)
      location.reload(); // another tab saved first: show what it saved
    else toast("That change was not saved. Close this tab and open Outrobe again.");
  }
}
