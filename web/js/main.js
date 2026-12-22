/**
 * The starting point: loads the saved state, wires the views together and opens the first one.
 *
 * Reading order for newcomers: state.js (what is remembered), pieces.js and stage.js (the
 * clothes on screen), then one file per view: outfit.js with day-panel.js, closet.js with
 * editor.js, shopping.js, history.js and profile.js. The rules are in suggest.js and shop.js.
 */
import { api } from "./api.js";
import { byId, enter, setIcon } from "./dom.js";
import { emit, on } from "./events.js";
import { isLoaded, loadState, state } from "./state.js";
import { isSpinning, rebuildStage, reelOf, resize, step, wake } from "./stage.js";
import {
  outfitKey,
  putOnSuggestion,
  reelContaining,
  rowElements,
  suggestNow,
  wearAgain,
  wornToday,
} from "./outfit.js";
import { drawProfile } from "./profile.js";
import { lookForPhotos } from "./importer.js";
import { loadForecast } from "./weather.js";
import "./day-panel.js";
import "./closet.js";
import "./shopping.js";
import "./history.js";

const PHOTO_CHECK_MS = 4000;
const VIEWS = ["outfit", "closet", "shop", "history", "you"];
let serverGone = false;
let viewChosen = false; // true once the owner has picked a view

/* ── Moving between views ──────────────────────────────────────────────── */

/** What slides in when a view opens. */
const entrance = {
  outfit: rowElements,
  closet: () => document.querySelectorAll("#grid .card"),
  shop: () => document.querySelectorAll(".rec"),
  history: () => document.querySelectorAll("#cal .day"),
  you: () => document.querySelectorAll("#me fieldset"),
};

function openView(view) {
  for (const name of VIEWS) byId(`v-${name}`).hidden = name !== view;
  for (const node of document.querySelectorAll("[data-view]")) {
    if (node.dataset.view === view) node.setAttribute("aria-current", "page");
    else node.removeAttribute("aria-current");
  }
  if (view === "you") drawProfile();
  if (view === "outfit") resize(); // it has no size while hidden
  emit("refresh");
  wake();
  enter(entrance[view]());
}

on("go", openView);
on("rebuild", rebuildStage);
for (const node of document.querySelectorAll("[data-icon]")) setIcon(node, node.dataset.icon);
for (const node of document.querySelectorAll("[data-view]")) {
  node.addEventListener("click", () => {
    viewChosen = true;
    openView(node.dataset.view);
  });
}
new ResizeObserver(() => {
  if (byId("v-outfit").hidden) return;
  resize();
  wake();
}).observe(byId("v-outfit"));

/* ── Keyboard: space suggests, arrows change the top, or the row in focus ── */

document.addEventListener("keydown", (event) => {
  const onOutfit = !byId("v-outfit").hidden && !document.querySelector("dialog[open]");
  if (!onOutfit || event.ctrlKey || event.metaKey || event.altKey) return;
  const typing = event.target.closest("input, select, textarea");
  if (event.key === " " && !typing && !event.target.closest("button")) {
    event.preventDefault(); // space would scroll the page
    suggestNow();
  }
  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (direction && !typing) {
    event.preventDefault();
    step(reelContaining(event.target) || reelOf(event.shiftKey ? "bot" : "top"), direction);
  }
});

// A photo dropped beside a drop zone must not replace the page.
for (const type of ["dragover", "drop"]) document.addEventListener(type, (event) => event.preventDefault());

/* ── Staying connected ─────────────────────────────────────────────────── */

/** The server runs while this connection is open, and stops a little after the last tab closes. */
function stayConnected() {
  const connection = new EventSource("api/alive");
  connection.onopen = () => {
    if (serverGone) location.reload(); // it was started again
  };
  connection.onerror = () =>
    setTimeout(async () => {
      try {
        await api("api/ping");
      } catch {
        serverGone = true;
        byId("closed").hidden = false;
      }
    }, 3000);
}

/* ── Starting ──────────────────────────────────────────────────────────── */

async function start() {
  stayConnected();
  await loadState();
  rebuildStage();
  const worn = wornToday();
  if (viewChosen)
    emit("refresh"); // a button was pressed while loading: stay there
  else if (isLoaded() && !state.met) openView("you");
  else if (worn) wearAgain(worn);
  else openView("outfit");

  const opened = outfitKey();
  lookForPhotos();
  await loadForecast();
  // Start with something that suits the day, unless the owner is already choosing.
  if (state.met && !worn && !viewChosen && !isSpinning() && outfitKey() === opened) putOnSuggestion();

  window.addEventListener("focus", () => {
    lookForPhotos();
    loadForecast();
  });
  setInterval(() => {
    if (!document.hidden && !serverGone) lookForPhotos();
  }, PHOTO_CHECK_MS);
}

start();
