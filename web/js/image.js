/** Working with photos and cut-outs on a canvas. */
import { lch, toHex } from "./colour.js";

export function makeCanvas(width, height, source) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  if (source) canvas.getContext("2d").drawImage(source, 0, 0, width, height);
  return canvas;
}

/** All pixels as [r, g, b, a, r, g, b, a, …]. */
export const pixelsOf = (canvas) =>
  canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;

/** A photo as a canvas, the right way up and no longer than `longest` pixels on any side. */
export async function loadPhoto(blob, longest) {
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
  const canvas = makeCanvas(
    Math.max(8, Math.round(bitmap.width * scale)),
    Math.max(8, Math.round(bitmap.height * scale)),
  );
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** WebP bytes. Safari can't write WebP and quietly returns PNG instead, which the server accepts too. */
export function toImageFile(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("could not encode"))),
      "image/webp",
      0.9,
    );
  });
}

/** Whether a picture has had its background removed already. */
export function isCutOut(canvas) {
  const pixels = pixelsOf(canvas);
  let clear = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 200) clear++;
  return clear / (pixels.length / 4) > 0.03;
}

/**
 * Cuts away the empty edges.
 * Returns the smaller canvas and where it sat, or null when next to nothing is left.
 */
export function trim(canvas) {
  const { width, height } = canvas;
  const pixels = pixelsOf(canvas);
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] <= 24) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  if (right - left < 8 || bottom - top < 8) return null;
  const x = Math.max(0, left - 2); // a little room, so soft edges aren't clipped
  const y = Math.max(0, top - 2);
  const trimmed = makeCanvas(Math.min(width, right + 3) - x, Math.min(height, bottom + 3) - y);
  trimmed.getContext("2d").drawImage(canvas, -x, -y);
  return { canvas: trimmed, at: [x, y] };
}

/** Browns, olives and rust: warm, muted and not too pale. */
function isEarthy(strength, lightness, hue) {
  const muted = strength > 8 && strength < 44;
  return muted && lightness < 58 && hue > 32 && hue < 105;
}

function median(values) {
  if (!values.length) return 0;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}

/** The longest unbroken stretch of cloth in one row of pixels: [start, length]. */
function longestRun(isCloth, y, width) {
  let best = [0, 0];
  let start = 0;
  for (let x = 0; x <= width; x++) {
    if (x < width && isCloth(x, y)) continue;
    if (x - start > best[1]) best = [start, x - start];
    start = x + 1;
  }
  return best;
}

/**
 * What the stage and the rules need to know about a cut-out:
 *   tone, L, C, earth   its main colour
 *   bw, ww              width of the body (tops) or waistband (bottoms), as a share of the picture
 *   ax                  where the middle of that is, so tops and bottoms line up
 *   dy                  empty space under the hem, so nothing seems to float
 * `hasBackground` is true when the photo could not be cut out.
 */
export function measure(canvas, kind, hasBackground) {
  const scale = Math.min(1, 200 / canvas.width);
  const width = Math.max(4, Math.round(canvas.width * scale));
  const height = Math.max(4, Math.round(canvas.height * scale));
  const pixels = pixelsOf(makeCanvas(width, height, canvas));
  const isCloth = (x, y) => pixels[(y * width + x) * 4 + 3] > 128;

  // With the background still there, only the middle of the photo is surely cloth.
  const margin = hasBackground ? 0.3 : 0;
  const rgb = [[], [], []];
  for (let y = Math.round(height * margin); y < height * (1 - margin); y++) {
    for (let x = Math.round(width * margin); x < width * (1 - margin); x++) {
      if (isCloth(x, y)) for (let c = 0; c < 3; c++) rgb[c].push(pixels[(y * width + x) * 4 + c]);
    }
  }
  const tone = toHex(rgb.map(median));
  const { L, C, h } = lch(tone);
  const result = {
    w: canvas.width,
    h: canvas.height,
    photo: hasBackground,
    tone,
    L: Math.round(L),
    C: Math.round(C),
    earth: isEarthy(C, L, h),
    bw: 0.78,
    ww: 0.8,
    ax: 0.5,
    dy: 0,
  };
  if (hasBackground || kind === "hat" || kind === "shoe") return result; // these are simply centred

  // Tops are measured just above the hem, bottoms at the waistband.
  const [from, to] = kind === "top" ? [0.8, 0.93] : [0.02, 0.09];
  const runs = [];
  for (let y = Math.floor(height * from); y < height * to; y++) {
    const run = longestRun(isCloth, y, width);
    if (run[1] > 2) runs.push(run);
  }
  if (!runs.length) return result;
  const share = median(runs.map(([, length]) => length / width));
  result.ax = Math.min(
    0.8,
    Math.max(0.2, median(runs.map(([start, length]) => (start + length / 2) / width))),
  );
  if (kind === "bot") {
    result.ww = Math.min(0.95, Math.max(0.3, share));
    return result;
  }
  result.bw = Math.min(0.92, Math.max(0.38, share));
  const middle = Math.round(result.ax * (width - 1));
  let hem = height - 1;
  while (hem > 0 && !isCloth(middle, hem)) hem--;
  result.dy = Math.min(0.15, 1 - (hem + 1) / height);
  return result;
}
