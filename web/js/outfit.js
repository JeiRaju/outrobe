/** The outfit view: suggestions, the four rows beside the stage, and logging what was worn. */
import {
  button,
  byId,
  capital,
  count,
  dayKey,
  el,
  enter,
  icon,
  picture,
  press,
  setIcon,
  toast,
} from "./dom.js";
import { emit, on } from "./events.js";
import { KINDS, LOG_ORDER, ORDER } from "./kinds.js";
import { isDirty, nameOf, pieces, setDirty, sizeOf, wearCounts } from "./pieces.js";
import * as stage from "./stage.js";
import { save, state } from "./state.js";
import { WARMTH, suggest } from "./suggest.js";
import { chosenDay } from "./weather.js";

/* ── The outfit on show ────────────────────────────────────────────────── */

export const currentOutfit = () =>
  Object.fromEntries(stage.reels.map((reel) => [reel.kind, stage.chosen(reel)]));

/** An outfit as it is saved in the log: ids in LOG_ORDER, "" where nothing is worn. */
const toLog = (outfit) => LOG_ORDER.map((kind) => (outfit[kind] ? outfit[kind].id : ""));
export const fromLog = (ids) => Object.fromEntries(LOG_ORDER.map((kind, i) => [kind, ids[i]]));
const sameOutfit = (a, b) => Boolean(a && b) && LOG_ORDER.every((_, i) => (a[i] || "") === (b[i] || ""));

export const outfitKey = () => toLog(currentOutfit()).join();
export const wornToday = () => state.log[dayKey()];

/** Shows an outfit from the log. */
export function wearAgain(ids) {
  if (stage.isSpinning()) return;
  let missing = 0;
  for (const [kind, id] of Object.entries(fromLog(ids))) {
    if (id && !stage.show(id)) missing++;
    if (!id && KINDS[kind].optional) stage.reelOf(kind).leftOut = true;
  }
  emit("go", "outfit");
  if (missing)
    toast(`${count(missing, "piece")} from that day ${missing === 1 ? "is" : "are"} no longer in the closet`);
}

/* ── Suggesting ────────────────────────────────────────────────────────── */

/** What may be picked for a category: clean pieces, or everything when it's all in the wash. */
function choices(reel) {
  if (reel.locked && stage.chosen(reel)) return [stage.chosen(reel)];
  const clean = reel.pieces.filter((piece) => !isDirty(piece));
  return clean.length ? clean : reel.pieces;
}

const pools = () =>
  Object.fromEntries(
    stage.reels.map((reel) => [reel.kind, state.off.includes(reel.kind) ? [] : choices(reel)]),
  );

/** The day, plus what the rules should avoid repeating. */
function dayForRules() {
  const recent = new Set();
  const today = new Date();
  for (let ago = 1; ago <= 3; ago++) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago);
    for (const id of state.log[dayKey(day)] || []) if (id) recent.add(id);
  }
  return {
    ...chosenDay(),
    recent,
    now: Object.values(currentOutfit()).flatMap((piece) => (piece ? [piece.id] : [])),
    locked: new Set(stage.reels.filter((reel) => reel.locked).map((reel) => reel.kind)),
  };
}

/** Spins to an outfit. Returns how many categories changed. */
function putOn(outfit) {
  const ids = {};
  for (const reel of stage.reels) {
    const piece = outfit[reel.kind];
    if (piece) ids[reel.kind] = piece.id;
    // Nothing suits the day, such as no hat for work: go without, just this once.
    if (KINDS[reel.kind].optional && !state.off.includes(reel.kind) && reel.pieces.length)
      reel.leftOut = !piece;
  }
  return stage.spinTo(ids);
}

export const putOnSuggestion = () => putOn(suggest(pools(), dayForRules()));

export function suggestNow() {
  if (stage.isSpinning()) return;
  if (!putOnSuggestion()) toast("This is already the best match. Unlock a category or add more pieces.");
}

/** Any clean pieces, whatever the weather. */
function surprise() {
  if (stage.isSpinning()) return;
  const ids = {};
  for (const reel of stage.reels) {
    if (!stage.isShown(reel) || reel.locked) continue;
    const others = choices(reel).filter((piece) => piece !== stage.chosen(reel));
    if (others.length) ids[reel.kind] = others[Math.floor(Math.random() * others.length)].id;
  }
  if (!stage.spinTo(ids)) toast("Nothing to change. Unlock a category or add more pieces.");
}

/* ── "Also right for this day" ─────────────────────────────────────────── */

const ALTERNATIVES = 4;
let shownFor = "";

/** Up to four other outfits with different tops, or the same top if there aren't enough. */
function findAlternatives(outfit, day) {
  const seen = [outfit];
  const found = [];
  const from = pools();
  for (let attempt = 0; attempt < 60 && found.length < ALTERNATIVES; attempt++) {
    const other = suggest(from, day);
    if (!other.top || !other.bot) break;
    const relaxed = attempt >= 40;
    const known = seen.some((o) => o.top === other.top && (!relaxed || o.bot === other.bot));
    if (known) continue;
    seen.push(other);
    found.push(other);
  }
  return found;
}

function drawAlternatives(outfit) {
  const day = dayForRules();
  const { feel, rain, uv, occ } = day;
  const ids = toLog(outfit).slice(0, 2);
  const key = JSON.stringify([
    feel,
    rain,
    uv,
    occ,
    state.me,
    state.dirty,
    state.off,
    [...day.locked],
    pieces().length,
    ids,
  ]);
  if (key === shownFor) return; // nothing that matters changed, so keep the ones on screen
  shownFor = key;
  const found = findAlternatives(outfit, day);
  byId("alts").replaceChildren(
    ...found.map((other) => {
      const names = ORDER.flatMap((kind) => (other[kind] ? [nameOf(other[kind])] : [])).join(", ");
      const node = button("", null, () => !stage.isSpinning() && putOn(other));
      node.append(stage.miniature(fromLog(toLog(other))));
      node.title = names;
      node.setAttribute("aria-label", `Put on: ${names}`);
      return node;
    }),
  );
  byId("more").style.visibility = found.length ? "" : "hidden";
  enter(byId("alts").children, { opacity: [0, 1], x: [16, 0] });
}

/* ── The four rows ─────────────────────────────────────────────────────── */

function makeRow(reel) {
  const kind = KINDS[reel.kind];
  const row = {
    reel,
    root: el("div", "piece"),
    thumb: el("div", "th"),
    name: el("b"),
    meta: el("small"),
    shown: null,
  };
  const text = el("div");
  const arrows = el("div", "row");
  const tools = el("div", "row tools");

  const arrow = (iconName, by, word) => {
    const node = button("ib", null, () => stage.step(reel, by));
    node.append(icon(iconName));
    node.setAttribute("aria-label", `${word}, ${kind.name}`);
    arrows.append(node);
    return node;
  };
  const tool = (className, onClick) => {
    const node = button(className, null, onClick);
    node.append(el("span"));
    tools.append(node);
    return node;
  };

  row.previous = arrow("caret-left", -1, "Previous");
  row.next = arrow("caret-right", 1, "Next");
  row.lock = tool("lock", () => {
    reel.locked = !reel.locked;
    emit("refresh");
  });
  row.wash = tool("wash", () => {
    const piece = stage.chosen(reel);
    if (piece) setDirty(piece.id, !isDirty(piece));
  });
  if (kind.optional) {
    row.skip = tool("skip", () => {
      const off = stage.isOff(reel);
      reel.leftOut = false;
      stage.setOff(reel, !off);
      emit("refresh");
      stage.wake();
    });
  }
  text.append(row.name, row.meta);
  row.root.append(row.thumb, text, arrows, tools);
  byId("rows").append(row.root);
  return row;
}
const rows = stage.reels.map(makeRow);

function setTool(node, { on, iconName, text, disabled }) {
  press(node, on);
  setIcon(node, iconName);
  node.lastChild.textContent = text;
  node.disabled = disabled;
}

function detailsOf(piece, worn) {
  const parts = [WARMTH[piece.warm], sizeOf(piece)];
  if (worn[piece.id]) parts.push(`worn ${count(worn[piece.id], "time")}`);
  return parts.filter(Boolean).join(", ");
}

function emptyText(reel, off) {
  if (!off) return "Add photos in Closet";
  return reel.leftOut ? "None suits this day" : "Left out";
}

function drawRow(row, worn) {
  const { reel } = row;
  const kind = KINDS[reel.kind];
  const piece = stage.chosen(reel);
  const spinning = stage.isSpinning();
  const off = stage.isOff(reel);
  const alone = reel.pieces.length < 2;

  row.name.textContent = piece ? nameOf(piece) : kind.name;
  row.meta.textContent = piece ? detailsOf(piece, worn) : emptyText(reel, off);
  row.previous.disabled = row.next.disabled = alone || !stage.isShown(reel) || spinning;
  setTool(row.lock, {
    on: reel.locked,
    iconName: reel.locked ? "lock-simple" : "lock-simple-open",
    text: reel.locked ? "Locked" : "Lock",
    disabled: alone || off || spinning,
  });
  setTool(row.wash, {
    on: isDirty(piece),
    iconName: "washing-machine",
    text: isDirty(piece) ? "In the wash" : "Wash",
    disabled: !piece || spinning,
  });
  if (row.skip) {
    setTool(row.skip, {
      on: off,
      iconName: off ? "eye" : "eye-slash",
      text: off ? "Add" : "Skip",
      disabled: !reel.pieces.length || spinning,
    });
  }

  const shown = piece ? piece.src : "";
  if (spinning || row.shown === shown) return;
  row.shown = shown;
  row.thumb.replaceChildren(piece ? picture(piece) : icon(kind.icon));
  enter(row.thumb.children, { opacity: [0, 1], scale: [0.8, 1] });
}

/* ── Colours and logging ───────────────────────────────────────────────── */

/** What the two main colours do together. A description, not a verdict. */
export function describeColours(top, bottom) {
  const contrast = top.L - bottom.L;
  const parts = [];
  if (top.L < 22 && bottom.L < 22) parts.push("dark from top to bottom");
  else if (Math.abs(contrast) < 10) parts.push("close in tone");
  else if (Math.abs(contrast) < 25) parts.push("a gentle contrast");
  else parts.push(contrast > 0 ? "a light top with darker bottoms" : "a dark top with lighter bottoms");
  if (top.earth && bottom.earth) parts.push("both earthy");
  else if (top.C > 40) parts.push("the top stands out");
  if (top.pat && bottom.pat) parts.push("two patterns");
  else if (top.pat || bottom.pat) parts.push("one pattern");
  return capital(parts.join(", "));
}

function toggleWorn() {
  const today = dayKey();
  const outfit = toLog(currentOutfit());
  if (sameOutfit(state.log[today], outfit)) {
    delete state.log[today];
    toast("Taken off today's log");
  } else {
    state.log[today] = outfit;
    toast("Logged for today");
  }
  save();
  emit("refresh");
}

function drawOutfit() {
  const outfit = currentOutfit();
  const complete = Boolean(outfit.top && outfit.bot);
  const spinning = stage.isSpinning();
  const { worn } = wearCounts();
  for (const row of rows) drawRow(row, worn);
  stage.markDirty();

  byId("swatches").replaceChildren(
    ...ORDER.flatMap((kind) => {
      if (!outfit[kind]) return [];
      const band = el("i");
      band.style.background = outfit[kind].tone;
      return [band];
    }),
  );
  let description = "Add a top and a bottom to start.";
  if (spinning) description = "…";
  else if (complete) description = describeColours(outfit.top, outfit.bot);
  byId("lookRead").textContent = description;

  const logged = complete && sameOutfit(wornToday(), toLog(outfit));
  byId("wear").textContent = logged ? "Worn today ✓" : "Wear today";
  byId("wear").disabled = !complete || spinning;
  press(byId("wear"), logged);
  byId("shuffle").disabled = byId("suggest").disabled = spinning;
  if (!spinning && !byId("v-outfit").hidden) drawAlternatives(outfit);
}

byId("wear").addEventListener("click", toggleWorn);
byId("shuffle").addEventListener("click", surprise);
byId("suggest").addEventListener("click", suggestNow);
on("refresh", drawOutfit);

/** The row an element is in, for the arrow keys. */
export const reelContaining = (node) => (rows.find((row) => row.root.contains(node)) || {}).reel;
export const rowElements = () => rows.map((row) => row.root);
