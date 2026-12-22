/**
 * The picture side of the edit window: choosing how to cut, drawing an outline, and touching
 * up with a brush.
 *
 * Three canvases matter, all the size of the photo:
 *   photo   the original
 *   layer   the photo with its background cleared; null until something is cut or brushed
 *   source  what "Bring back" paints with, usually the photo
 *
 * Outline points are stored as shares of the photo (0 to 1), so they survive resizing.
 */
import { api } from "./api.js";
import { cutByColour } from "./colour-cut.js";
import { cutAutomatically, removeBackground, PHOTO_SIZE } from "./cutting.js";
import { byId, pause, press } from "./dom.js";
import { emit } from "./events.js";
import { isCutOut, loadPhoto, makeCanvas, trim } from "./image.js";
import { closest, gap, gapToLine, importantPoints } from "./outline.js";

const canvas = byId("ePrev");
const context = canvas.getContext("2d");
const methods = [...document.querySelectorAll("#eForm input[name=how]")];

const INK = "#1f1512";
const WINE = "#7a1b2c";
const MOST_LINE_UNDOS = 60;
const MOST_STROKE_UNDOS = 12; // each one is a full copy of the picture

const blank = () => ({
  piece: null,
  blob: null, //     the original file
  photo: null,
  saved: null, //    the cut-out as it is now
  layer: null,
  source: null,
  method: "",
  tool: "", //       "", "line", "erase" or "restore"
  points: [],
  closed: false,
  lineUndo: [],
  strokeUndo: [],
  pointer: null, //  where the pointer is, as shares of the picture
  action: null, //   what a held-down pointer is doing
});
let cut = blank();
let turn = 0; // goes up whenever running work is out of date, so its result is ignored
let toleranceTimer = 0;

const say = (message) => (byId("eMsg").textContent = message);

/** The piece's id on the server. Demo pieces have a prefix, so their edits are kept apart. */
export const serverId = (piece) => (piece.demo ? `d-${piece.id}` : piece.id);

/* ── Opening and closing ───────────────────────────────────────────────── */

async function loadSaved(piece) {
  const image = new Image();
  image.src = piece.src;
  await image.decode();
  return makeCanvas(image.naturalWidth, image.naturalHeight, image);
}

export async function openCut(piece) {
  closeCut();
  cut.piece = piece;
  const mine = turn;
  byId("eTol").value = 50;
  for (const input of methods) input.checked = false;
  say("");
  canvas.width = canvas.height = 8;
  updateTools();
  try {
    const saved = await loadSaved(piece);
    if (mine !== turn) return;
    cut.saved = saved;
    draw();
  } catch {
    // The cut-out is missing. It can still be made again from the photo.
  }
  try {
    const blob = await (await api(`api/photo/${serverId(piece)}`)).blob();
    const photo = await loadPhoto(blob, PHOTO_SIZE);
    if (mine !== turn) return;
    Object.assign(cut, { blob, photo });
  } catch {
    if (mine !== turn) return;
    say(
      "The original photo is no longer in the photos folder, so it can't be cut again. Everything else can change.",
    );
  }
  updateTools();
}

/** Forgets everything, which also frees the memory of the canvases. */
export function closeCut() {
  turn++;
  clearTimeout(toleranceTimer);
  cut = blank();
}

const trimmedLayer = () => (isCutOut(cut.layer) ? trim(cut.layer) : { canvas: cut.layer, at: [0, 0] });

/**
 * The new cut-out for saving: { canvas, at, hasBackground }.
 * Undefined when the picture wasn't changed, null when nothing is left of the piece.
 */
export function finishedCut() {
  if (!cut.layer) return undefined;
  const result = trimmedLayer();
  if (!result) return null;
  const inPhoto = cut.source === cut.photo; // otherwise the position means nothing
  return { canvas: result.canvas, at: inPhoto ? result.at : null, hasBackground: !isCutOut(cut.layer) };
}
export const savedCut = () => cut.saved;

/* ── Drawing ───────────────────────────────────────────────────────────── */

/** Canvas pixels per screen pixel. Lines and handles keep the same size on every photo. */
const density = () => canvas.width / (canvas.getBoundingClientRect().width || canvas.width);

/** Shares of the picture to screen pixels. */
const toScreen = ([x, y]) => [(x * canvas.width) / density(), (y * canvas.height) / density()];

function clearTo({ width, height }) {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  } else context.clearRect(0, 0, width, height);
}

function tracePath(target, width, height) {
  target.beginPath();
  for (const [x, y] of cut.points) target.lineTo(x * width, y * height);
  if (cut.closed) target.closePath();
}

function circle(x, y, radius, { fill, stroke, width }) {
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  if (fill) {
    context.fillStyle = fill;
    context.fill();
  }
  if (stroke) {
    context.strokeStyle = stroke;
    context.lineWidth = width;
    context.stroke();
  }
}

/** A white line with a darker one on top shows up on any photo. */
function strokeTwice(size, colour) {
  for (const [style, width] of [
    ["#fff", 4.5],
    [colour, 2],
  ]) {
    context.strokeStyle = style;
    context.lineWidth = width * size;
    context.stroke();
  }
}

function drawOutline() {
  const { width, height } = cut.photo;
  clearTo(cut.photo);
  const size = density();
  context.drawImage(cut.photo, 0, 0);
  context.lineJoin = "round";
  if (cut.closed) {
    tracePath(context, width, height);
    context.rect(0, 0, width, height);
    context.fillStyle = "rgb(31 21 18 / 0.55)"; // darken everything outside
    context.fill("evenodd");
  }
  if (cut.points.length) {
    tracePath(context, width, height);
    const drawing = !cut.closed && cut.pointer && !cut.action;
    if (drawing) context.lineTo(cut.pointer[0] * width, cut.pointer[1] * height);
    strokeTwice(size, WINE);
  }
  cut.points.forEach(([x, y], i) => {
    const isStart = i === 0 && !cut.closed; // bigger, because clicking it closes the outline
    circle(x * width, y * height, (isStart ? 7 : 4) * size, {
      fill: isStart ? WINE : "#fff",
      stroke: isStart ? "#fff" : WINE,
      width: 1.5 * size,
    });
  });
  if (cut.method === "hand" && cut.pointer) drawMagnifier(size);
}

/** Three times enlarged, in the corner away from the pointer. */
function drawMagnifier(size) {
  const ZOOM = 3;
  const { width, height } = cut.photo;
  const [x, y] = [cut.pointer[0] * width, cut.pointer[1] * height];
  const radius = 70 * size;
  const edge = radius + 10 * size;
  const centreX = cut.pointer[0] < 0.5 ? width - edge : edge;
  context.save();
  circle(centreX, edge, radius, { fill: "#fff" });
  context.clip();
  context.translate(centreX - x * ZOOM, edge - y * ZOOM);
  context.scale(ZOOM, ZOOM);
  context.drawImage(cut.photo, 0, 0);
  tracePath(context, width, height);
  context.strokeStyle = WINE;
  context.lineWidth = 0.6 * size;
  context.stroke();
  context.restore();
  circle(centreX, edge, radius, { stroke: "#fff", width: 3 * size });
  circle(centreX, edge, 3 * size, { stroke: WINE, width: 1.5 * size });
}

function drawBrushing() {
  clearTo(cut.layer);
  context.globalAlpha = 0.28; // what was cut away stays faintly visible, to paint it back
  context.drawImage(cut.source, 0, 0);
  context.globalAlpha = 1;
  context.drawImage(cut.layer, 0, 0);
  if (!cut.pointer) return;
  const [x, y] = [cut.pointer[0] * canvas.width, cut.pointer[1] * canvas.height];
  context.beginPath();
  context.arc(x, y, brushSize() / 2, 0, 2 * Math.PI);
  strokeTwice(density() * 0.75, INK);
}

function draw() {
  if (cut.tool === "line") return drawOutline();
  if (cut.tool) return drawBrushing();
  const result = cut.layer ? trimmedLayer() : { canvas: cut.saved };
  if (!result || !result.canvas) return;
  clearTo(result.canvas);
  context.drawImage(result.canvas, 0, 0);
}

/** Shows the buttons that make sense right now. */
function updateTools() {
  const outlining = cut.tool === "line";
  const hasPicture = Boolean(cut.saved || cut.layer);
  const byOutline = cut.method === "area" || cut.method === "hand";
  canvas.classList.toggle("draw", Boolean(cut.tool));
  for (const input of methods) input.disabled = !cut.photo;
  byId("eLine").hidden = !outlining;
  byId("eCut").disabled = cut.points.length < 3;
  byId("eCut").textContent = cut.method === "hand" ? "Cut along my outline" : "Find it inside my outline";
  byId("eUndo").disabled = !cut.lineUndo.length;
  byId("eTolRow").hidden = cut.method !== "colour" || Boolean(cut.tool);
  byId("eTouch").hidden = outlining || !hasPicture;
  byId("eRedraw").hidden = !byOutline || !cut.points.length;
  press(byId("eErase"), cut.tool === "erase");
  press(byId("eBack"), cut.tool === "restore");
  byId("eUnstroke").hidden = !cut.strokeUndo.length;
  byId("eSizeRow").hidden = outlining || !cut.tool;
}

function refreshView() {
  updateTools();
  draw();
}

/* ── Cutting ───────────────────────────────────────────────────────────── */

/** Clears everything outside the outline. */
function insideOutline(picture) {
  const layer = makeCanvas(picture.width, picture.height, picture);
  const target = layer.getContext("2d");
  target.globalCompositeOperation = "destination-in";
  tracePath(target, layer.width, layer.height);
  target.fill();
  return layer;
}

/** Without background removal, cut by colour using only the part around the outline. */
function colourInsideOutline() {
  const { photo } = cut;
  const xs = cut.points.map(([x]) => x * photo.width);
  const ys = cut.points.map(([, y]) => y * photo.height);
  const [left, top] = [Math.min(...xs), Math.min(...ys)].map(Math.floor);
  const part = makeCanvas(
    Math.max(8, Math.ceil(Math.max(...xs)) - left),
    Math.max(8, Math.ceil(Math.max(...ys)) - top),
  );
  part.getContext("2d").drawImage(photo, -left, -top);
  const found = cutByColour(part).layer;
  if (!found) return null;
  const layer = makeCanvas(photo.width, photo.height);
  layer.getContext("2d").drawImage(found, left, top);
  return layer;
}

/** Each method returns { layer, note }. */
const cutters = {
  async auto() {
    const { layer, note } = await cutAutomatically(cut.blob, cut.photo);
    return { layer: layer || cut.photo, note: note || "Not quite right? Draw an outline around the piece." };
  },
  async area() {
    const found = (await removeBackground(cut.blob, cut.photo, cut.points)) || colourInsideOutline();
    return {
      layer: insideOutline(found || cut.photo),
      note: found
        ? "Not quite right? Adjust the outline, touch it up, or choose By hand."
        : "Nothing stood out inside the outline, so it was cut along your line.",
    };
  },
  hand: () => ({
    layer: insideOutline(cut.photo),
    note: "Need a gap opened up, such as under an arm? Use Erase.",
  }),
  colour() {
    const { layer, note } = cutByColour(cut.photo, Number(byId("eTol").value));
    return { layer: layer || cut.photo, note };
  },
  keep: () => ({ layer: cut.photo, note: "" }),
};

async function cutNow() {
  if (!cut.photo) return;
  const mine = ++turn;
  cut.tool = "";
  if (cut.method === "area" || cut.method === "hand") cut.closed = true;
  updateTools();
  say("Cutting out…");
  emit("cutting", true);
  await pause(20); // lets the message appear before the heavy work
  try {
    if (mine !== turn) return;
    const { layer, note } = await cutters[cut.method]();
    if (mine !== turn) return; // another method was chosen, or the window was closed
    // A copy, because the brush paints on it.
    Object.assign(cut, {
      layer: makeCanvas(layer.width, layer.height, layer),
      source: cut.photo,
      strokeUndo: [],
      tool: "",
    });
    refreshView();
    say(note);
  } catch {
    if (mine !== turn) return;
    say("That did not work. Try another way.");
    updateTools();
  }
  emit("cutting", false);
}

/* ── Outline ───────────────────────────────────────────────────────────── */

const READY = "Now press the button below the picture. You can still drag any point.";

function startOutline() {
  turn++;
  cut.tool = "line";
  cut.pointer = null;
  emit("cutting", false);
  refreshView();
  if (cut.closed) say("Drag any point to adjust, or click on the line to add one.");
  else if (cut.method === "hand") {
    say("Click point by point along the edge, or hold and trace it. Finish at the first point.");
  } else say("Draw roughly around the piece, a little outside its edge.");
}

function rememberOutline() {
  cut.lineUndo.push({ points: cut.points.map((point) => [...point]), closed: cut.closed });
  if (cut.lineUndo.length > MOST_LINE_UNDOS) cut.lineUndo.shift();
}

/** Decides what pressing the pointer does: finish, move a point, add one, or start tracing. */
function pressOutline(point) {
  const { points } = cut;
  const here = toScreen(point);
  const onScreen = points.map(toScreen);

  if (!cut.closed && points.length > 2 && gap(here, onScreen[0]) < 14) {
    rememberOutline();
    cut.closed = true;
    say(READY);
    return;
  }
  const grabbed = closest(onScreen, 11, (other, i) => {
    const justPlaced = !cut.closed && i === points.length - 1;
    return justPlaced ? Infinity : gap(here, other);
  });
  if (grabbed >= 0) {
    rememberOutline();
    cut.action = { type: "move", index: grabbed };
  } else if (cut.closed) {
    const side = closest(onScreen, 9, (a, i) => gapToLine(here, a, onScreen[(i + 1) % onScreen.length]));
    if (side < 0) return;
    rememberOutline();
    points.splice(side + 1, 0, point);
    cut.action = { type: "move", index: side + 1 };
  } else {
    rememberOutline();
    cut.action = { type: "trace", from: points.length };
    points.push(point);
  }
}

/** Tidies a freshly traced line, and closes it when it ends near its start. */
function finishTracing(from) {
  const traced = cut.points.slice(from);
  if (traced.length < 3) return;
  const kept = importantPoints(traced.map(toScreen), 1.4).map((i) => traced[i]);
  cut.points = [...cut.points.slice(0, from), ...kept];
  const { points } = cut;
  if (points.length > 4 && gap(toScreen(points[0]), toScreen(points[points.length - 1])) < 40) {
    cut.closed = true;
    say(READY);
  }
}

/* ── Brush ─────────────────────────────────────────────────────────────── */

const brushSize = () => (Number(byId("eBrush").value) * cut.layer.width) / 600;

function startBrush(tool) {
  if (cut.tool === tool) {
    cut.tool = ""; // pressing the same button again puts the brush down
    refreshView();
    return;
  }
  if (!cut.layer) {
    // Brushing the saved cut-out. If its place in the photo is known, the rest can be brought back.
    const { at } = cut.piece;
    if (at && cut.photo) {
      cut.layer = makeCanvas(cut.photo.width, cut.photo.height);
      cut.layer.getContext("2d").drawImage(cut.saved, at[0], at[1]);
      cut.source = cut.photo;
    } else {
      cut.layer = makeCanvas(cut.saved.width, cut.saved.height, cut.saved);
      cut.source = cut.saved;
    }
  }
  cut.tool = tool;
  cut.pointer = null;
  refreshView();
  say(
    tool === "erase"
      ? "Paint over anything that shouldn't be there."
      : "Paint over the faded parts that belong to the piece.",
  );
}

function paint(from, to) {
  const target = cut.layer.getContext("2d");
  const { width, height } = cut.layer;
  target.save();
  target.lineCap = "round";
  target.lineWidth = brushSize();
  if (cut.tool === "erase") target.globalCompositeOperation = "destination-out";
  else target.strokeStyle = target.createPattern(cut.source, "no-repeat");
  target.beginPath();
  target.moveTo(from[0] * width, from[1] * height);
  target.lineTo(to[0] * width + 0.01, to[1] * height); // a line of no length draws nothing
  target.stroke();
  target.restore();
}

/* ── Pointer ───────────────────────────────────────────────────────────── */

function pointOf(event) {
  const box = canvas.getBoundingClientRect();
  const share = (value) => Math.min(1, Math.max(0, value));
  return [share((event.clientX - box.left) / box.width), share((event.clientY - box.top) / box.height)];
}

canvas.addEventListener("pointerdown", (event) => {
  if (!cut.tool || event.button !== 0) return;
  event.preventDefault();
  canvas.setPointerCapture(event.pointerId);
  const point = pointOf(event);
  cut.pointer = point;
  if (cut.tool === "line") pressOutline(point);
  else {
    cut.strokeUndo.push(makeCanvas(cut.layer.width, cut.layer.height, cut.layer));
    if (cut.strokeUndo.length > MOST_STROKE_UNDOS) cut.strokeUndo.shift();
    cut.action = { type: "paint", last: point };
    paint(point, point);
  }
  refreshView();
});

canvas.addEventListener("pointermove", (event) => {
  if (!cut.tool) return;
  const point = pointOf(event);
  const { action, points } = cut;
  cut.pointer = point;
  if (action && action.type === "paint") {
    paint(action.last, point);
    action.last = point;
  } else if (action && action.type === "move") points[action.index] = point;
  else if (action && gap(toScreen(point), toScreen(points[points.length - 1])) > 3) points.push(point);
  draw();
});

function release() {
  const { action } = cut;
  if (!action) return;
  cut.action = null;
  if (action.type === "trace") finishTracing(action.from);
  refreshView();
}
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
canvas.addEventListener("pointerleave", () => {
  if (cut.action || !cut.tool) return;
  cut.pointer = null;
  draw();
});

/* ── Buttons ───────────────────────────────────────────────────────────── */

for (const input of methods) {
  input.addEventListener("change", () => {
    cut.method = input.value;
    if (cut.method === "area" || cut.method === "hand") startOutline();
    else cutNow();
  });
}
byId("eTol").addEventListener("input", () => {
  clearTimeout(toleranceTimer);
  toleranceTimer = setTimeout(cutNow, 150);
});
byId("eCut").addEventListener("click", cutNow);
byId("eRedraw").addEventListener("click", startOutline);
byId("eUndo").addEventListener("click", () => {
  Object.assign(cut, cut.lineUndo.pop());
  refreshView();
});
byId("eClear").addEventListener("click", () => {
  if (cut.points.length) rememberOutline();
  cut.points = [];
  cut.closed = false;
  startOutline();
});
byId("eErase").addEventListener("click", () => startBrush("erase"));
byId("eBack").addEventListener("click", () => startBrush("restore"));
byId("eUnstroke").addEventListener("click", () => {
  cut.layer = cut.strokeUndo.pop();
  refreshView();
});
