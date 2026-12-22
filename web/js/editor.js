/** The edit window: name, category, size and so on. The picture side is in cut-editor.js. */
import { api } from "./api.js";
import { closeCut, finishedCut, openCut, savedCut, serverId } from "./cut-editor.js";
import { saveCutOut } from "./cutting.js";
import { button, byId, choice, press, toast } from "./dom.js";
import { emit, on } from "./events.js";
import { measure } from "./image.js";
import { KINDS, ORDER } from "./kinds.js";
import { pieceById } from "./pieces.js";
import { MADE_FOR, save, state } from "./state.js";
import { FIT, OCCASIONS, WARMTH } from "./suggest.js";

const LETTER_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];
/** Quick choices per category, and an example for typing anything else. */
const SIZES = {
  top: [LETTER_SIZES, "or type it, like 40 or 4XL"],
  bot: [LETTER_SIZES, "or type it, like W32 L30"],
  hat: [["S/M", "L/XL", "One size"], "or type it, like 58 cm"],
  shoe: [[], "like EU 42 or US 9"],
};

const dialog = byId("edit");
const form = byId("eForm");
let piece = null; // the one being edited

/* ── The form ──────────────────────────────────────────────────────────── */

function fill(boxId, type, name, options) {
  byId(boxId).append(...options.map(([value, text]) => choice(type, name, value, text).label));
}
fill(
  "eKind",
  "radio",
  "kind",
  ORDER.map((kind) => [kind, KINDS[kind].name]),
);
fill("eWho", "radio", "who", [["", "Not set"], ...Object.entries(MADE_FOR)]);
fill("eWarm", "radio", "warm", Object.entries(WARMTH));
fill("eFit", "radio", "fit", Object.entries(FIT));
fill("eOcc", "checkbox", "occ", [
  ...Object.entries(OCCASIONS).map(([key, [name]]) => [key, name]),
  ["wet", "Rain"],
]);

const inputs = (name) => [...form.querySelectorAll(`input[name=${name}]`)];
const chosen = (name) => (inputs(name).find((input) => input.checked) || { value: "" }).value;
const choose = (name, value) => {
  for (const input of inputs(name)) input.checked = input.value === String(value);
};

function drawSizes() {
  const field = byId("eSize");
  const [quick, hint] = SIZES[chosen("kind")];
  const current = field.value.trim().toUpperCase();
  field.placeholder = hint;
  byId("eSizes").replaceChildren(
    ...quick.map((size) => {
      const isCurrent = current === size.toUpperCase();
      const node = button("", size, () => {
        field.value = isCurrent ? "" : size;
        drawSizes();
      });
      press(node, isCurrent);
      return node;
    }),
  );
}

export function openEditor(id) {
  piece = pieceById(id);
  if (!piece) return;
  byId("eName").value = piece.n;
  byId("eSize").value = piece.size;
  choose("kind", piece.k);
  choose("warm", piece.warm);
  choose("fit", piece.fit);
  choose("who", piece.who);
  for (const input of inputs("occ")) {
    input.checked = input.value === "wet" ? piece.wet : piece.occ.includes(input.value);
  }
  byId("eRemove").textContent = piece.demo ? "Hide demo piece" : "Remove";
  byId("eReset").hidden = !(piece.demo && state.edits.some((edit) => edit.id === id));
  byId("eSave").disabled = false;
  drawSizes();
  dialog.showModal();
  byId("eBody").scrollTop = 0;
  openCut(piece);
}

/* ── Saving and removing ───────────────────────────────────────────────── */

const say = (message) => (byId("eMsg").textContent = message);

/** What the form says, in the saved format. */
function readForm() {
  const ticked = inputs("occ").flatMap((input) => (input.checked ? [input.value] : []));
  const occasions = ticked.filter((value) => value !== "wet");
  const kind = chosen("kind");
  return {
    k: kind,
    n: byId("eName").value.trim() || KINDS[kind].one,
    size: byId("eSize").value.trim(),
    who: chosen("who"),
    warm: Number(chosen("warm")),
    fit: Number(chosen("fit")),
    occ: occasions.length ? occasions : ["everyday"],
    wet: ticked.includes("wet"),
    told: true,
  };
}

async function saveEdits(event) {
  event.preventDefault();
  if (byId("eSave").disabled) return; // still cutting
  const cut = finishedCut();
  if (cut === null) return say("There is nothing left of the piece. Bring some of it back first.");
  byId("eSave").disabled = true;
  const { demo, src: _src, ...before } = piece;
  const details = readForm();
  let measured = {};
  try {
    if (cut) {
      await saveCutOut(serverId(piece), cut.canvas);
      measured = { ...measure(cut.canvas, details.k, cut.hasBackground), cv: before.cv + 1, at: cut.at };
    } else if (details.k !== before.k && savedCut()) {
      measured = measure(savedCut(), details.k, before.photo); // each category is measured differently
    }
    const list = demo ? state.edits : state.own;
    const edited = { ...before, ...measured, ...details };
    const index = list.findIndex((other) => other.id === edited.id);
    if (index < 0) list.push(edited);
    else list[index] = edited;
    await save();
  } catch {
    byId("eSave").disabled = false;
    return say("Could not save. Close this tab and open Outrobe again.");
  }
  dialog.close();
  emit("rebuild", before.id);
  toast("Saved");
}

/** Puts a demo piece back to how it came. */
async function undoEdits() {
  const { id } = piece;
  try {
    await api(`api/piece/${serverId(piece)}`, { method: "DELETE" });
  } catch {
    return say("Could not undo the edits.");
  }
  state.edits = state.edits.filter((edit) => edit.id !== id);
  await save();
  dialog.close();
  emit("rebuild", id);
  toast("Back to the original");
}

async function removePiece() {
  const { id, demo } = piece;
  if (demo) {
    state.hidden.push(id);
    save();
    dialog.close();
    emit("rebuild");
    toast("Hidden. Bring it back at the bottom of Closet.");
    return;
  }
  if (byId("eRemove").textContent === "Remove") {
    byId("eRemove").textContent = "Really remove?";
    return;
  }
  try {
    await api(`api/piece/${id}`, { method: "DELETE" });
  } catch {
    return say("Could not remove it.");
  }
  state.own = state.own.filter((other) => other.id !== id);
  state.dirty = state.dirty.filter((other) => other !== id);
  await save();
  dialog.close();
  emit("rebuild");
  toast("Removed. Its photo is in photos/removed.");
}

form.addEventListener("submit", saveEdits);
byId("eSize").addEventListener("input", drawSizes);
for (const input of inputs("kind")) input.addEventListener("change", drawSizes);
byId("eCancel").addEventListener("click", () => dialog.close());
byId("eReset").addEventListener("click", undoEdits);
byId("eRemove").addEventListener("click", removePiece);
dialog.addEventListener("close", () => {
  if (!dialog.open) closeCut(); // "close" arrives late: the window may already be open again
});
on("cutting", (busy) => (byId("eSave").disabled = busy));
