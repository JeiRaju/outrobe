/** The closet view: every piece, the photo folders, search and laundry. */
import { api } from "./api.js";
import { button, byId, count, el, icon, picture, press, toast } from "./dom.js";
import { openEditor } from "./editor.js";
import { emit, on } from "./events.js";
import { isUnreadable, lookForPhotos } from "./importer.js";
import { KINDS, ORDER } from "./kinds.js";
import { isDirty, nameOf, pieces, setDirty, sizeOf, wearCounts } from "./pieces.js";
import { show } from "./stage.js";
import { demoPieces, save, state } from "./state.js";
import { WARMTH } from "./suggest.js";

let filter = "all"; // "all", "wash" or a category

/* ── Folders and adding photos ─────────────────────────────────────────── */

export async function openFolder(kind) {
  try {
    await api(`api/open${kind ? `?kind=${kind}` : ""}`, { method: "POST" });
    const where = kind
      ? `Drop photos into the ${KINDS[kind].folder} folder. They appear here by themselves.`
      : "Pick the folder that matches, and drop your photos in.";
    toast(where, 6000);
  } catch {
    toast("The folder could not be opened. It is called photos, inside the app's folder.", 8000);
  }
}

/** Copies dropped files into a category's folder, then lets the importer pick them up. */
async function addFiles(kind, files) {
  if (!files.length) return;
  const before = new Set(state.own.map((piece) => piece.id));
  const ids = [];
  let refused = 0;
  toast(`Saving ${count(files.length, "photo")}…`, 60000);
  for (const file of files) {
    try {
      const path = `api/photos?kind=${kind}&name=${encodeURIComponent(file.name)}`;
      const response = await api(path, { method: "POST", body: file });
      ids.push((await response.json()).id);
    } catch {
      refused++;
    }
  }
  await lookForPhotos();

  const mine = state.own.filter((piece) => ids.includes(piece.id));
  const added = mine.filter((piece) => !before.has(piece.id));
  const known = mine.filter((piece) => before.has(piece.id));
  const parts = [];
  if (added.length) {
    parts.push(`${count(added.length, "piece")} added`);
    filter = kind;
    drawCloset();
  }
  if (known.length) {
    parts.push(`${known.map(nameOf).join(", ")} ${known.length > 1 ? "are" : "is"} already in your closet`);
  }
  if (refused) parts.push(`${count(refused, "file")} could not be used. Only photos can be added`);
  if (ids.some(isUnreadable)) parts.push("Some could not be read");
  toast(parts.join(". ") || "Nothing was added", 6000);
}

function makeDropZone(kind) {
  const { name, hint, icon: iconName } = KINDS[kind];
  const zone = el("div");
  const what = el("div", "what");
  const open = button("", null, () => openFolder(kind));
  what.append(icon(iconName), el("b", null, name), el("span", null, hint));
  open.append(icon("folder-open"), el("span", null, "Open folder"));
  open.setAttribute("aria-label", `Open the ${name} folder`);
  zone.append(what, open);
  zone.addEventListener("dragover", () => zone.classList.add("over"));
  zone.addEventListener("dragleave", (event) => {
    if (!zone.contains(event.relatedTarget)) zone.classList.remove("over");
  });
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    zone.classList.remove("over");
    addFiles(kind, [...event.dataTransfer.files]);
  });
  return zone;
}
byId("add").append(...ORDER.map(makeDropZone));

/* ── The pieces ────────────────────────────────────────────────────────── */

function matches(piece, search) {
  if (filter === "wash" && !isDirty(piece)) return false;
  if (filter !== "all" && filter !== "wash" && piece.k !== filter) return false;
  return `${nameOf(piece)} ${sizeOf(piece)}`.toLowerCase().includes(search);
}

function detailsOf(piece, worn) {
  if (!piece.told && !piece.demo) return "Add warmth and occasions"; // the name gave nothing away
  const parts = [WARMTH[piece.warm], sizeOf(piece)];
  if (worn[piece.id]) parts.push(`worn ${count(worn[piece.id], "time")}`);
  if (piece.demo) parts.push("demo");
  return parts.filter(Boolean).join(", ");
}

function makeCard(piece, worn) {
  const name = nameOf(piece);
  const dirty = isDirty(piece);
  const card = el("article", dirty ? "card dirty" : "card");

  const photo = button("pic", null, () => {
    show(piece.id);
    emit("go", "outfit");
  });
  const image = picture(piece);
  image.loading = "lazy";
  photo.append(image);
  photo.setAttribute("aria-label", `Put on: ${name}`);

  const round = (className, iconName, tip, onClick) => {
    const node = button(`ib ${className}`, null, onClick);
    node.append(icon(iconName));
    node.title = tip;
    node.setAttribute("aria-label", `${tip}: ${name}`);
    return node;
  };
  const wash = round("wash", "washing-machine", dirty ? "In the wash" : "Put in the wash", () =>
    setDirty(piece.id, !dirty),
  );
  press(wash, dirty);
  const edit = round("", "pencil-simple", piece.photo ? "Fix the cut-out" : "Edit", () =>
    openEditor(piece.id),
  );

  const text = el("div");
  const title = el("b", null, name);
  title.title = name; // long names are cut short
  text.append(title, el("small", null, detailsOf(piece, worn)));
  const foot = el("div", "t");
  foot.append(text, wash, edit);
  card.append(photo, foot);
  return card;
}

function makeFilters() {
  const options = [
    ["all", "All", pieces().length],
    ...ORDER.map((kind) => [kind, KINDS[kind].name, pieces().filter((piece) => piece.k === kind).length]),
    ["wash", "In the wash", pieces().filter(isDirty).length],
  ];
  return options.map(([value, name, amount]) => {
    const node = button("", `${name} ${amount}`, () => {
      filter = value;
      drawCloset();
    });
    press(node, filter === value);
    return node;
  });
}

export const demosShown = () => demoPieces.some((piece) => !state.hidden.includes(piece.id));

export function showDemos(visible) {
  state.hidden = visible ? [] : demoPieces.map((piece) => piece.id);
  save();
  emit("rebuild");
}

function drawDemoNote() {
  const visible = pieces().filter((piece) => piece.demo).length;
  const note = byId("demoNote");
  note.replaceChildren();
  if (visible) {
    note.append(
      `${count(visible, "demo piece")} in the closet. `,
      button("link", "Hide them all", () => showDemos(false)),
      " ",
    );
  }
  if (visible < demoPieces.length) {
    note.append(button("link", "Bring back hidden demo pieces", () => showDemos(true)));
  }
}

function drawCloset() {
  const search = byId("find").value.trim().toLowerCase();
  const { worn } = wearCounts();
  const list = pieces().filter((piece) => matches(piece, search));
  byId("chips").replaceChildren(...makeFilters());
  byId("laundry").disabled = !pieces().some(isDirty);
  byId("grid").replaceChildren(...list.map((piece) => makeCard(piece, worn)));
  if (!list.length) byId("grid").append(el("p", "muted", "Nothing here yet."));
  drawDemoNote();
}

byId("find").addEventListener("input", drawCloset);
byId("openDir").addEventListener("click", () => openFolder());
byId("laundry").addEventListener("click", () => {
  state.dirty = [];
  save();
  emit("refresh");
  toast("Everything is clean");
});
on("refresh", () => {
  if (!byId("v-closet").hidden) drawCloset();
});
