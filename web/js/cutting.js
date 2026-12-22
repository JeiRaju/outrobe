/** Turns a photo into a cut-out, with the best method there is. Used by the importer and the editor. */
import { api } from "./api.js";
import { cutByColour } from "./colour-cut.js";
import { isCutOut, loadPhoto, makeCanvas, toImageFile } from "./image.js";
import { hasRemover } from "./state.js";

/** Long side of a photo while it is worked on. Enough for the largest size on screen. */
export const PHOTO_SIZE = 960;
const MOST_POINTS = 390; // the server accepts up to 400

/** The photo's own pixels, wherever `mask` is solid. */
function through(photo, mask) {
  const layer = makeCanvas(photo.width, photo.height, photo);
  const context = layer.getContext("2d");
  context.globalCompositeOperation = "destination-in";
  context.drawImage(mask, 0, 0, photo.width, photo.height);
  return layer;
}

/**
 * Asks the local server to remove the background.
 * `outline` limits it to part of the photo. Returns null when nothing stood out.
 */
export async function removeBackground(blob, photo, outline) {
  if (!hasRemover) return null;
  let path = "api/cutout";
  if (outline) {
    const step = Math.ceil(outline.length / MOST_POINTS);
    const points = outline.filter((_, i) => i % step === 0);
    path += "?area=" + points.map((point) => point.map((v) => v.toFixed(4)).join(",")).join(";");
  }
  try {
    const response = await api(path, { method: "POST", body: blob });
    return through(photo, await loadPhoto(await response.blob(), PHOTO_SIZE));
  } catch (error) {
    if (error.status === 422) return null; // it worked, but found nothing
    throw error;
  }
}

/** The automatic cut. `layer` is null when the background has to stay; `note` says why. */
export async function cutAutomatically(blob, photo) {
  if (isCutOut(photo)) return { layer: photo, note: "" };
  const layer = await removeBackground(blob, photo);
  return layer ? { layer, note: "" } : cutByColour(photo);
}

export const saveCutOut = async (id, canvas) =>
  api(`api/cut/${id}`, { method: "PUT", body: await toImageFile(canvas) });
