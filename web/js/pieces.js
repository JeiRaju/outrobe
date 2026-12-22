/** The clothes on show: the owner's own plus the demo pieces that aren't hidden. */
import { KINDS } from "./kinds.js";
import { MADE_FOR, demoPieces, save, state } from "./state.js";
import { emit } from "./events.js";

let shown = [];
const everything = new Map(); // hidden demo pieces included, so the history can still show them

export const pieces = () => shown;
export const pieceById = (id) => everything.get(id);

/** Rebuilds the list from the saved state. */
export function gatherPieces() {
  // The version in the address makes the browser fetch a new cut-out instead of its old copy.
  const own = state.own.map((piece) => ({ ...piece, src: `cutouts/${piece.id}.webp?v=${piece.cv}` }));
  const demo = demoPieces.map((original) => {
    const edited = state.edits.find((piece) => piece.id === original.id);
    if (!edited) return original;
    const src = edited.cv ? `cutouts/d-${edited.id}.webp?v=${edited.cv}` : original.src;
    return { ...edited, demo: true, src };
  });
  shown = [...own, ...demo.filter((piece) => !state.hidden.includes(piece.id))];
  everything.clear();
  for (const piece of [...demo, ...shown]) everything.set(piece.id, piece);
}

export const nameOf = (piece) => piece.n || KINDS[piece.k].one;
export const sizeOf = (piece) => [piece.size, MADE_FOR[piece.who]].filter(Boolean).join(" ");
export const isDirty = (piece) => Boolean(piece) && state.dirty.includes(piece.id);

export function setDirty(id, dirty) {
  state.dirty = state.dirty.filter((other) => other !== id);
  if (dirty) state.dirty.push(id);
  save();
  emit("refresh");
}

/** How often each piece was worn, and which tops and bottoms were worn together ("top|bottom"). */
export function wearCounts() {
  const worn = {};
  const pairs = new Set();
  for (const outfit of Object.values(state.log)) {
    for (const id of outfit) if (id) worn[id] = (worn[id] || 0) + 1;
    pairs.add(`${outfit[0]}|${outfit[1]}`);
  }
  return { worn, pairs };
}
