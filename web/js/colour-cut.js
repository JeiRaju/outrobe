/**
 * Cuts a piece out by colour alone. It is the backup for when background removal isn't
 * installed or finds nothing, and the "By colour" choice in the editor.
 *
 * Steps:
 *   1. Shrink the photo and look at its border: whatever colours are common there are background.
 *   2. Work out how far every pixel is from those colours.
 *   3. Find the distance that best separates the two groups (Otsu's method).
 *   4. Starting from the edges, clear everything closer than that. Pale buttons on a pale
 *      floor survive, because the flood can't reach them through the cloth.
 *   5. Keep the biggest shape, then scale it back up with soft edges.
 *
 * Works best on a plain floor, bed or wall. When it can't tell the two apart it says so.
 */
import { makeCanvas, pixelsOf } from "./image.js";

const WORK_SIZE = 280; // pixels on the long side: plenty for a shape, and fast

/** Oklab: colours that look equally different are equally far apart. */
function toOklab(r, g, b) {
  const [R, G, B] = [r, g, b].map((v) => (v / 255) ** 2.2);
  const l = Math.cbrt(0.4122 * R + 0.5363 * G + 0.0515 * B);
  const m = Math.cbrt(0.2119 * R + 0.6807 * G + 0.1074 * B);
  const s = Math.cbrt(0.0883 * R + 0.2817 * G + 0.63 * B);
  return [
    0.2105 * l + 0.7936 * m - 0.0041 * s,
    1.978 * l - 2.4286 * m + 0.4506 * s,
    0.0259 * l + 0.7828 * m - 0.8087 * s,
  ];
}

/** Lightness counts for less than hue, so soft shadows on the floor still look like floor. */
const distance = (p, q) => Math.hypot(0.55 * (p[0] - q[0]), p[1] - q[1], p[2] - q[2]);

/** The colours that make up the border, ignoring rare ones such as a sleeve touching the edge. */
function borderColours(colours, width, height) {
  const ring = Math.max(2, Math.round(Math.min(width, height) * 0.03));
  const buckets = new Map();
  let total = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= ring && y >= ring && x < width - ring && y < height - ring) continue;
      const colour = colours[y * width + x];
      const key = colour.map((v) => Math.round(v / 0.05)).join();
      const bucket = buckets.get(key) || { n: 0, sum: [0, 0, 0] };
      bucket.n++;
      colour.forEach((v, i) => (bucket.sum[i] += v));
      buckets.set(key, bucket);
      total++;
    }
  }
  return [...buckets.values()]
    .filter((bucket) => bucket.n > total * 0.03)
    .map((bucket) => bucket.sum.map((v) => v / bucket.n));
}

/** Otsu's method: the cut-off that makes the groups on either side as uniform as possible. */
function bestCutoff(values) {
  const BINS = 128;
  const highest = values.reduce((most, v) => Math.max(most, v), 0) || 1; // too many values for Math.max(...)
  const histogram = new Array(BINS).fill(0);
  for (const v of values) histogram[Math.min(BINS - 1, Math.floor((v / highest) * BINS))]++;
  const mean = histogram.reduce((sum, n, i) => sum + n * i, 0);
  let below = 0;
  let belowSum = 0;
  let best = 0;
  let cutoff = 0;
  histogram.forEach((n, i) => {
    below += n;
    belowSum += n * i;
    const above = values.length - below;
    if (!below || !above) return;
    const between = below * above * (belowSum / below - (mean - belowSum) / above) ** 2;
    if (between > best) [best, cutoff] = [between, i + 1];
  });
  return (cutoff / BINS) * highest;
}

/** Visits every pixel connected to the starting ones for which `accept` is true. */
function flood(starts, width, height, accept) {
  const reached = new Uint8Array(width * height);
  const queue = [];
  const visit = (i) => {
    if (reached[i] || !accept(i)) return;
    reached[i] = 1;
    queue.push(i);
  };
  starts.forEach(visit);
  for (let next = 0; next < queue.length; next++) {
    const i = queue[next];
    const x = i % width;
    if (x > 0) visit(i - 1);
    if (x < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i < width * (height - 1)) visit(i + width);
  }
  return { reached, size: queue.length };
}

/** Keeps only the biggest connected shape in a mask. */
function biggestShape(mask, width, height) {
  const done = new Uint8Array(mask.length);
  let best = { reached: new Uint8Array(mask.length), size: 0 };
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || done[i]) continue;
    const shape = flood([i], width, height, (j) => mask[j] === 1);
    shape.reached.forEach((on, j) => on && (done[j] = 1));
    if (shape.size > best.size) best = shape;
  }
  return best;
}

/**
 * @param {HTMLCanvasElement} photo
 * @param {number} tolerance  0 cuts away little, 100 a lot, 50 is automatic
 * @returns {{layer: ?HTMLCanvasElement, note: string}} the photo with a clear background,
 *   the same size as the original, or no layer and the reason why
 */
export function cutByColour(photo, tolerance = 50) {
  const scale = Math.min(1, WORK_SIZE / Math.max(photo.width, photo.height));
  const width = Math.max(8, Math.round(photo.width * scale));
  const height = Math.max(8, Math.round(photo.height * scale));
  const pixels = pixelsOf(makeCanvas(width, height, photo));
  const colours = Array.from({ length: width * height }, (_, i) =>
    toOklab(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]),
  );

  const background = borderColours(colours, width, height);
  const distances = colours.map((colour) => Math.min(...background.map((other) => distance(colour, other))));
  const cutoff = bestCutoff(distances) * 2 ** ((tolerance - 50) / 25);

  const edges = [];
  for (let x = 0; x < width; x++) edges.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) edges.push(y * width, y * width + width - 1);
  const outside = flood(edges, width, height, (i) => distances[i] < cutoff).reached;
  const piece = biggestShape(
    outside.map((on) => 1 - on),
    width,
    height,
  );

  const share = piece.size / (width * height);
  if (!background.length || share > 0.93) {
    return {
      layer: null,
      note: "The piece and the background are too close in colour to separate. A plain floor or bed sheet works best.",
    };
  }
  if (share < 0.03) return { layer: null, note: "Nothing stood out from the background." };

  // Draw the small shape at full size. Smoothing gives soft edges instead of steps.
  const mask = makeCanvas(width, height);
  const maskContext = mask.getContext("2d");
  const maskPixels = maskContext.createImageData(width, height);
  piece.reached.forEach((on, i) => (maskPixels.data[i * 4 + 3] = on ? 255 : 0));
  maskContext.putImageData(maskPixels, 0, 0);
  const layer = makeCanvas(photo.width, photo.height, photo);
  const context = layer.getContext("2d");
  context.globalCompositeOperation = "destination-in"; // keep the photo only where the shape is
  context.imageSmoothingQuality = "high";
  context.drawImage(mask, 0, 0, photo.width, photo.height);
  return { layer, note: "" };
}
