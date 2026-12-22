/** Small helpers for building the page. Text always goes in as text, never as HTML. */
import ICONS from "../vendor/icons.js";

const SVG = "http://www.w3.org/2000/svg";

export const byId = (id) => document.getElementById(id);

/** Creates an element, optionally with a class and text. */
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

export function button(className, text, onClick) {
  const node = el("button", className, text);
  node.type = "button"; // never submit a form by accident
  if (onClick) node.addEventListener("click", onClick);
  return node;
}

/** A labelled radio button or checkbox, drawn by the stylesheet as a pill. */
export function choice(type, name, value, text) {
  const label = el("label");
  const input = el("input");
  input.type = type;
  input.name = name;
  input.value = value;
  const face = el("span", null, text);
  label.append(input, face);
  return { label, input, face };
}

/** An SVG element holding one path. */
export function drawing(viewBox, path) {
  const svg = document.createElementNS(SVG, "svg");
  const shape = document.createElementNS(SVG, "path");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

export function icon(name) {
  const svg = drawing("0 0 256 256", ICONS[name]);
  svg.setAttribute("class", "i");
  return svg;
}

/** Puts an icon at the start of a button, replacing the one that is there. */
export function setIcon(node, name) {
  if (node.dataset.shown === name) return;
  node.dataset.shown = name;
  const current = node.querySelector("svg");
  if (current) current.replaceWith(icon(name));
  else node.prepend(icon(name));
}

/** The cut-out of a piece. The name always stands next to it, so the picture itself is decoration. */
export function picture(piece) {
  const image = new Image();
  image.alt = "";
  image.draggable = false;
  image.src = piece.src;
  return image;
}

export const press = (node, on) => node.setAttribute("aria-pressed", String(Boolean(on)));
export const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const capital = (text) => text[0].toUpperCase() + text.slice(1);
export const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** A date as YYYY-MM-DD in local time. toISOString() would use UTC and can be a day off. */
export function dayKey(date = new Date()) {
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/* ── Movement ── */

export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const Motion = window.Motion; // vendor/motion.js. Without it, things simply appear.

/** Fades and slides elements in, one after the other. */
export function enter(nodes, from = { opacity: [0, 1], y: [14, 0] }, gap = 0.02) {
  const list = [...nodes].slice(0, 30);
  if (!Motion || reducedMotion || !list.length) return;
  Motion.animate(list, from, { type: "spring", stiffness: 260, damping: 26, delay: Motion.stagger(gap) });
}

/** Counts a number up or down. */
export function countTo(from, to, show) {
  if (!Motion || reducedMotion || from === null) show(to);
  else Motion.animate(from, to, { duration: 0.7, onUpdate: (value) => show(Math.round(value)) });
}

/* ── Messages ── */

let toastTimer = 0;

/** A short message at the bottom of the screen. */
export function toast(message, ms = 3000) {
  const box = byId("toast");
  box.textContent = message;
  box.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("on"), ms);
}
