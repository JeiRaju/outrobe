/**
 * The stage: one reel of clothes per category, stacked into an outfit.
 *
 * Each reel is an endless row. `position` is where it is, `target` where it is heading, both
 * counted in pieces, so 2.5 is halfway between the third and fourth. They keep growing or
 * shrinking when a reel goes round; wrap() turns them back into an index.
 */
import { byId, el, picture, reducedMotion } from "./dom.js";
import { emit } from "./events.js";
import { KINDS, ORDER } from "./kinds.js";
import { gatherPieces, isDirty, pieceById, pieces } from "./pieces.js";
import { save, state } from "./state.js";

const stage = byId("stage");
const floor = byId("floor");

const SPIN_MS = 850;
const STEPS_BEFORE_STOP = 6; // a spin always passes a few pieces first
const OVERLAP = 0.035; // how far a top hangs over the waistband

// Sizes are in body units, so every piece is drawn to the same scale and proportions can be
// compared. `unit` turns them into pixels.
const SPACING = { hat: 0.36, top: 0.56, bot: 0.53, shoe: 0.4 }; // between neighbours
const LAYER = { shoe: 1, bot: 2, top: 3, hat: 4 }; // what covers what

let unit = 280;
let width = 0;
let height = 0;
let neighbours = 1; // how many pieces fit on each side
let boundaries = [0, 0, 0]; // where headwear, tops and bottoms end, for dragging

const wrap = (n, length) => ((n % length) + length) % length;

/** The shortest way round from one index to another, which may be backwards. */
function shortest(from, to, length) {
  const forwards = wrap(to - from, length);
  return forwards > length / 2 ? forwards - length : forwards;
}

export const reels = ORDER.map((kind) => ({
  kind,
  pieces: [],
  images: [],
  position: 0,
  target: 0,
  spin: null, //           { from, start, ms } while spinning
  locked: false,
  dragging: false,
  leftOut: false, //       true when nothing suits today, without switching the category off
  height: 0, //            of the piece on show, eased so the outfit doesn't jump
}));
export const reelOf = (kind) => reels.find((reel) => reel.kind === kind);

export const isOff = (reel) => reel.leftOut || state.off.includes(reel.kind);
export const isShown = (reel) => reel.pieces.length > 0 && !isOff(reel);
export const chosen = (reel) => (isShown(reel) ? reel.pieces[wrap(reel.target, reel.pieces.length)] : null);
export const isSpinning = () => reels.some((reel) => reel.spin);

/** Switches an optional category off or back on. */
export function setOff(reel, off) {
  if (!off) reel.leftOut = false;
  if (!KINDS[reel.kind].optional || state.off.includes(reel.kind) === off) return;
  state.off = state.off.filter((kind) => kind !== reel.kind);
  if (off) {
    state.off.push(reel.kind);
    reel.locked = false;
  }
  save();
}

/* ── Moving to a piece ─────────────────────────────────────────────────── */

export function step(reel, by) {
  if (isSpinning() || reel.pieces.length < 2 || !isShown(reel)) return;
  reel.target += by;
  emit("refresh");
  wake();
}

/** Brings one piece to the front. Returns false when it isn't in the closet any more. */
export function show(id) {
  const piece = pieceById(id);
  const reel = piece && reelOf(piece.k);
  const index = reel ? reel.pieces.findIndex((other) => other.id === id) : -1;
  if (index < 0) return false;
  setOff(reel, false);
  reel.target += shortest(reel.target, index, reel.pieces.length);
  return true;
}

/** Spins the reels to chosen pieces, given as { category: id }. Returns how many moved. */
export function spinTo(ids) {
  const start = performance.now();
  let moved = 0;
  for (const reel of reels) {
    const length = reel.pieces.length;
    const index = reel.pieces.findIndex((piece) => piece.id === ids[reel.kind]);
    if (index < 0 || length < 2 || reel.locked) continue;
    let distance = shortest(reel.target, index, length);
    if (distance === 0) continue;
    while (distance < STEPS_BEFORE_STOP + moved) distance += length;
    reel.target += distance;
    if (reducedMotion) reel.position = reel.target;
    else reel.spin = { from: reel.position, start, ms: SPIN_MS + 230 * moved }; // they stop one by one
    moved++;
  }
  emit("refresh");
  wake();
  return moved;
}

/* ── Drawing ───────────────────────────────────────────────────────────── */

/** Width and height of a piece in body units. */
function bodySize(piece) {
  const ratio = piece.h / piece.w;
  const wide = {
    top: 0.5 / piece.bw, // bodies and waistbands get the same width, whatever the sleeves do
    bot: 0.4 / piece.ww,
    hat: Math.min(0.33, 0.25 / ratio),
    shoe: Math.min(0.42, 0.23 / ratio),
  }[piece.k];
  const tallest = piece.k === "bot" ? 1.12 : 1.02;
  const scale = Math.min(1, tallest / (wide * ratio));
  return { width: wide * scale, height: wide * scale * ratio };
}

const heightOnShow = (reel) => {
  const piece = chosen(reel);
  return piece ? bodySize(piece).height : 0;
};

/** Fits the outfit to the space there is. Call when the window or the clothes change. */
export function resize() {
  width = stage.clientWidth;
  height = stage.clientHeight;
  if (!height) return; // another view is open
  const tallest = Object.fromEntries(
    reels.map((reel) => [reel.kind, Math.max(0, ...reel.pieces.map((piece) => bodySize(piece).height))]),
  );
  const outfit = Math.max(1.6, tallest.hat + tallest.top + tallest.bot + tallest.shoe - 2 * OVERLAP);
  unit = Math.min(430, width / 1.35, (height - 44) / outfit);
  neighbours = Math.min(4, Math.max(1, Math.floor((width / unit - 0.3) / (2 * SPACING.top))));
  for (const reel of reels) {
    reel.pieces.forEach((piece, i) => {
      const size = bodySize(piece);
      reel.images[i].style.width = `${size.width * unit}px`;
      reel.images[i].style.height = `${size.height * unit}px`;
    });
    reel.height = heightOnShow(reel);
  }
}

/** Where each category sits, following the pieces on show: hats rest on collars, shoes under hems. */
function layout() {
  const [hat, top, bot, shoe] = reels.map((reel) => reel.height);
  const outfit = (hat + top + bot + shoe - 2 * OVERLAP) * unit;
  const waist = (height - outfit) / 2 + (hat + top - OVERLAP) * unit;
  return {
    hat: waist + (OVERLAP - top) * unit - 3, //   the brim
    top: waist + OVERLAP * unit, //               the hem
    waist,
    bot: waist - OVERLAP * unit, //               the waistband
    shoe: waist + (bot - 1.6 * OVERLAP) * unit, // the top of the shoes
    ground: waist + (bot - 1.6 * OVERLAP + (shoe || 2.6 * OVERLAP)) * unit,
  };
}

/** How visible a piece is: solid near the middle, fading at the ends of the row. */
function opacityAt(away, length) {
  const fade = away <= neighbours ? 1 : Math.max(0, 1 - (away - neighbours) / 0.7);
  // In a short row, the piece that is changing sides fades out before it jumps across.
  const seam = length < 5 ? Math.min(1, Math.max(0, (length / 2 - away) / 0.4)) : 1;
  return fade * seam;
}

function draw() {
  const at = layout();
  boundaries = [at.hat, at.waist, at.shoe];
  for (const reel of reels) {
    const visible = isShown(reel);
    const hangsFromBelow = reel.kind === "hat" || reel.kind === "top"; // placed by its lower edge
    reel.pieces.forEach((piece, i) => {
      const style = reel.images[i].style;
      const offset = shortest(reel.position, i, reel.pieces.length);
      const away = Math.abs(offset);
      const opacity = visible ? opacityAt(away, reel.pieces.length) : 0;
      style.visibility = opacity > 0.01 ? "visible" : "hidden";
      if (opacity <= 0.01) return;

      const size = bodySize(piece);
      const centre = piece.k === "top" || piece.k === "bot" ? piece.ax : 0.5;
      const x = width / 2 + (offset * SPACING[reel.kind] - centre * size.width) * unit;
      const lift = hangsFromBelow ? size.height * unit * (piece.k === "top" ? 1 - piece.dy : 1) : 0;
      const scale = 1 - 0.4 * Math.min(away, 1); // neighbours are smaller
      style.transformOrigin = `${centre * 100}% ${hangsFromBelow ? 100 : 0}%`;
      style.transform = `translate(${x}px, ${at[reel.kind] - lift}px) scale(${scale})`;
      style.opacity = opacity;
      const depth = [20, 10, 0][Math.min(2, Math.round(away))];
      style.zIndex = LAYER[reel.kind] + depth;
    });
  }
  floor.style.transform = `translate(${width / 2 - 50}px, ${at.ground - 15}px) scaleX(${unit / 128})`;
}

/* ── Animation ─────────────────────────────────────────────────────────── */

let animating = false;
let lastTime = 0;

/** Moves a value part of the way to its goal, equally smooth at any frame rate. */
function ease(value, goal, speed, seconds) {
  const next = goal + (value - goal) * Math.exp(-speed * seconds);
  return Math.abs(goal - next) < 0.001 ? goal : next;
}

/** Moves one reel. Returns "moving", "landed" (a spin just ended) or "still". */
function moveReel(reel, time, seconds) {
  const goalHeight = heightOnShow(reel);
  reel.height = reducedMotion ? goalHeight : ease(reel.height, goalHeight, 9, seconds);
  if (reel.dragging) return "moving";
  if (reel.spin) {
    const progress = Math.min(1, Math.max(0, (time - reel.spin.start) / reel.spin.ms));
    const slowing = 1 - (1 - progress) ** 4;
    reel.position = reel.spin.from + (reel.target - reel.spin.from) * slowing;
    if (progress < 1) return "moving";
    reel.position = reel.target;
    reel.spin = null;
    return "landed";
  }
  reel.position = reducedMotion ? reel.target : ease(reel.position, reel.target, 11, seconds);
  return reel.position === reel.target && reel.height === goalHeight ? "still" : "moving";
}

function animate(time) {
  const seconds = Math.min(0.034, Math.max(0, time - lastTime) / 1000);
  lastTime = time;
  const results = reels.map((reel) => moveReel(reel, time, seconds));
  draw();
  if (results.includes("landed")) emit("refresh");
  animating = results.some((result) => result !== "still");
  if (animating) requestAnimationFrame(animate);
}

/** Starts the animation if it isn't running. It stops by itself when nothing moves. */
export function wake() {
  if (animating) return;
  animating = true;
  lastTime = performance.now();
  requestAnimationFrame(animate);
}

/** Puts the current clothes on the reels, keeping each reel where it was or showing `focus`. */
export function rebuildStage(focus) {
  gatherPieces();
  for (const reel of reels) {
    const before = reel.pieces.length ? reel.pieces[wrap(reel.target, reel.pieces.length)].id : null;
    reel.images.forEach((image) => image.remove());
    reel.pieces = pieces().filter((piece) => piece.k === reel.kind);
    reel.images = reel.pieces.map(picture);
    stage.prepend(...reel.images);
    const indexOf = (id) => reel.pieces.findIndex((piece) => piece.id === id);
    reel.target = Math.max(0, indexOf(focus) >= 0 ? indexOf(focus) : indexOf(before));
    reel.position = reel.target;
    reel.spin = null;
    if (reel.pieces.length < 2) reel.locked = false;
  }
  resize();
  emit("refresh");
  wake();
}

export function markDirty() {
  for (const reel of reels) {
    reel.images.forEach((image, i) => image.classList.toggle("dirty", isDirty(reel.pieces[i])));
  }
}

/* ── Dragging and clicking ─────────────────────────────────────────────── */

let drag = null; // { reel, startX, startPosition, moved }

function reelAt(event) {
  const y = event.clientY - stage.getBoundingClientRect().top;
  const row = boundaries.findIndex((boundary) => y < boundary);
  return reels[row < 0 ? reels.length - 1 : row];
}

stage.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || isSpinning()) return;
  const reel = reelAt(event);
  if (!isShown(reel)) return;
  drag = { reel, startX: event.clientX, startPosition: reel.position, moved: false };
  stage.setPointerCapture(event.pointerId);
});

stage.addEventListener("pointermove", (event) => {
  if (!drag || drag.reel.pieces.length < 2) return;
  const distance = event.clientX - drag.startX;
  if (!drag.moved && Math.abs(distance) < 6) return; // a shaky click is still a click
  drag.moved = true;
  drag.reel.dragging = true;
  drag.reel.position = drag.startPosition - distance / (SPACING[drag.reel.kind] * unit);
  stage.classList.add("drag");
  wake();
});

function endDrag(event) {
  if (!drag) return;
  const { reel, moved } = drag;
  drag = null;
  reel.dragging = false;
  stage.classList.remove("drag");
  if (moved) {
    reel.target = Math.round(reel.position);
    emit("refresh");
    wake();
  } else if (event.type === "pointerup") {
    // A click on a neighbour brings it to the middle.
    const fromCentre = event.clientX - stage.getBoundingClientRect().left - width / 2;
    const places = Math.round(fromCentre / (SPACING[reel.kind] * unit));
    if (places) step(reel, places);
  }
}
stage.addEventListener("pointerup", endDrag);
stage.addEventListener("pointercancel", endDrag);

/** A small picture of an outfit, from the ids in its log entry keyed by category. */
export function miniature(idByKind) {
  const heights = { hat: "16%", top: "37%", bot: "40%", shoe: "14%" };
  const box = el("div", "fit");
  for (const kind of ORDER) {
    const piece = pieceById(idByKind[kind]);
    if (!piece) continue;
    const image = picture(piece);
    image.style.height = heights[kind];
    box.append(image);
  }
  return box;
}
