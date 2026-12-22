/** Finds new photos in the folders, cuts them out and adds them to the closet. */
import { api, getJson } from "./api.js";
import { cutAutomatically, saveCutOut, PHOTO_SIZE } from "./cutting.js";
import { byId, count, pause, toast } from "./dom.js";
import { emit } from "./events.js";
import { loadPhoto, measure, trim } from "./image.js";
import { KINDS } from "./kinds.js";
import { checkPieces, isLoaded, save, state } from "./state.js";

const unreadable = new Map(); // photo id to file name, so a broken photo isn't tried every few seconds
let current = null;
let lookAgain = false;

export const isUnreadable = (id) => unreadable.has(id);

/** "blue_shirt.jpg" becomes "blue shirt". Camera names like IMG_2041 become "Top 3". */
export function nameFromFile(file, kind, number) {
  const name = file
    .replace(/\.\w+$/, "")
    .replace(/[_\s]+/g, " ")
    .trim();
  const fromCamera = /\d{4}/.test(name) || /^(img|dsc|pxl|image|photo|whatsapp)\b/i.test(name);
  return !name || fromCamera ? `${KINDS[kind].one} ${number}` : name.slice(0, 60);
}

async function addPhoto(photo) {
  const blob = await (await api(`api/photo/${photo.id}`)).blob();
  const whole = await loadPhoto(blob, PHOTO_SIZE);
  const { layer } = await cutAutomatically(blob, whole);
  const cut = (layer && trim(layer)) || { canvas: whole, at: [0, 0] };
  const measured = measure(cut.canvas, photo.kind, cut.canvas === whole);
  await saveCutOut(photo.id, cut.canvas);
  const number = state.own.filter((piece) => piece.k === photo.kind).length + 1;
  const name = nameFromFile(photo.name, photo.kind, number);
  const [piece] = checkPieces([{ ...measured, id: photo.id, k: photo.kind, n: name, at: cut.at }]);
  state.own.push(piece);
  return piece;
}

async function lookOnce() {
  const photos = await getJson("api/photos");
  const known = new Set(state.own.map((piece) => piece.id));
  // The same photo copied into two folders has one id, and is added once.
  const fresh = photos.filter(({ id }) => !unreadable.has(id) && !known.has(id) && known.add(id));
  const added = [];
  let failed = 0;
  for (const [i, photo] of fresh.entries()) {
    toast(`Cutting out photo ${i + 1} of ${fresh.length}…`, 60000);
    await pause(20); // lets the message appear before the heavy work
    try {
      added.push(await addPhoto(photo));
    } catch {
      unreadable.set(photo.id, photo.name);
      failed++;
    }
  }
  const names = photos.filter(({ id }) => unreadable.has(id)).map(({ name }) => name);
  byId("unread").textContent = names.length
    ? `Could not read ${names.join(", ")}. Save it as JPG or PNG and it will be added.`
    : "";
  if (!fresh.length) return;
  if (added.length) {
    await save();
    emit("rebuild", added[added.length - 1].id);
  }
  const uncut = added.filter((piece) => piece.photo).length;
  const parts = [`${count(added.length, "piece")} added`];
  if (uncut) parts.push(`${uncut} still with background: press the pencil in Closet`);
  if (failed) parts.push(`${failed} could not be read`);
  toast(parts.join(". "), 6000);
}

/**
 * Looks for new photos. Runs at the start, every few seconds while the page is showing, and
 * after photos are dropped in. Asking while it is busy makes it look once more at the end.
 */
export function lookForPhotos() {
  if (!isLoaded() || byId("edit").open) return Promise.resolve();
  if (current) {
    lookAgain = true;
    return current;
  }
  current = (async () => {
    try {
      do {
        lookAgain = false;
        await lookOnce();
      } while (lookAgain);
    } catch {
      byId("unread").textContent = "The photos folder could not be read.";
    }
    current = null;
  })();
  return current;
}
