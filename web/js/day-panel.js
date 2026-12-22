/** The left side of the outfit view: which day, its weather, the occasion, and why the outfit suits it. */
import { getJson } from "./api.js";
import { button, byId, countTo, el, enter, icon, press } from "./dom.js";
import { emit, on } from "./events.js";
import { currentOutfit } from "./outfit.js";
import { isSpinning } from "./stage.js";
import { save, state } from "./state.js";
import { OCCASIONS, explain, personal } from "./suggest.js";
import { chosenDay, describeSky, forecast, forecastFailed, forgetForecast, loadForecast } from "./weather.js";

/** Background of the page by how warm the day feels: [from this temperature, colour]. */
const BACKDROPS = [
  [27, "#f2ad76"],
  [21, "#f0cf83"],
  [15, "#d5cfa0"],
  [8, "#a9c5d8"],
  [-Infinity, "#b9bddb"],
];

let shownDegrees = null;
let shownReasons = "";

function describeWeather(weather) {
  if (weather) {
    const [, words] = describeSky(weather.code);
    const [feel, uv, rain] = [weather.feel, weather.uv, weather.rain].map(Math.round);
    return `${words}, feels like ${feel}°. UV ${uv}, ${rain}% chance of rain.`;
  }
  if (state.when === "own") return "The day you're planning for.";
  if (forecastFailed()) return `The forecast didn't load. Using ${state.own_t}° until it does.`;
  return "Fetching the forecast…";
}

function drawWeather() {
  const weather = forecast();
  const day = chosenDay();
  const degrees = Math.round(weather ? weather.high : day.feel);
  if (degrees !== shownDegrees) {
    const show = (value) => (byId("deg").textContent = `${value}°`);
    countTo(weather ? shownDegrees : null, degrees, show); // no counting while the slider is dragged
    shownDegrees = degrees;
  }
  let picture = day.rain ? "umbrella" : "thermometer-simple";
  if (weather) picture = describeSky(weather.code)[2];
  byId("skyIcon").replaceChildren(icon(picture));
  byId("sky").textContent = describeWeather(weather);
  const backdrop = BACKDROPS.find(([from]) => day.feel >= from)[1];
  document.documentElement.style.setProperty("--stage", backdrop);
}

function drawReasons() {
  const outfit = currentOutfit();
  const day = chosenDay();
  const reasons = isSpinning() ? [] : [...explain(outfit, day), ...personal(outfit, day.me)];
  const key = JSON.stringify(reasons);
  if (key === shownReasons) return;
  shownReasons = key;
  byId("why").replaceChildren(
    ...reasons.map(([text, watch]) => {
      const line = el("li", watch ? "watch" : "");
      line.append(icon(watch ? "eye" : "check"), el("span", null, text));
      return line;
    }),
  );
  enter(byId("why").children, { opacity: [0, 1], x: [-12, 0] }, 0.06);
}

function drawDay() {
  for (const node of document.querySelectorAll("[data-when]")) press(node, node.dataset.when === state.when);
  for (const node of document.querySelectorAll("[data-occ]")) press(node, node.dataset.occ === state.occ);
  byId("own").hidden = state.when !== "own";
  byId("ownT").value = state.own_t;
  byId("ownR").checked = state.own_r;
  byId("placeName").textContent = state.place ? state.place.n.split(",")[0] : "Set your town";
  drawWeather();
  drawReasons();
}

/** Changes a setting, saves it and redraws. */
function change(values) {
  Object.assign(state, values);
  save();
  emit("refresh");
}

for (const [occ, [name, iconName]] of Object.entries(OCCASIONS)) {
  const node = button("", null, () => change({ occ }));
  node.dataset.occ = occ;
  node.append(icon(iconName), el("span", null, name));
  byId("occ").append(node);
}
for (const node of document.querySelectorAll("[data-when]")) {
  node.addEventListener("click", () => {
    if (node.dataset.when !== "own" && !state.place) return openTown();
    change({ when: node.dataset.when });
    loadForecast();
  });
}
byId("ownT").addEventListener("input", () => {
  state.own_t = Number(byId("ownT").value);
  emit("refresh");
});
byId("ownT").addEventListener("change", save); // only once the slider is let go
byId("ownR").addEventListener("change", () => change({ own_r: byId("ownR").checked }));
on("refresh", drawDay);

/* ── Choosing a town ───────────────────────────────────────────────────── */

const townDialog = byId("town");

export function openTown() {
  byId("tList").replaceChildren();
  byId("tOff").hidden = !state.place;
  townDialog.showModal();
  byId("tName").focus();
}

function chooseTown(town, name) {
  // Two decimals is about a kilometre: enough for a forecast, without giving an address away.
  const rounded = (degrees) => Number(degrees.toFixed(2));
  forgetForecast();
  change({
    place: { n: name.slice(0, 80), lat: rounded(town.latitude), lon: rounded(town.longitude) },
    when: "today",
  });
  townDialog.close();
  loadForecast(true);
}

async function searchTown(event) {
  event.preventDefault();
  const list = byId("tList");
  const query = byId("tName").value.trim();
  if (query.length < 2) return;
  list.textContent = "Searching…";
  let answer;
  try {
    answer = await getJson(`api/places?q=${encodeURIComponent(query)}`);
  } catch {
    list.textContent = "The search needs the internet. Try again in a moment.";
    return;
  }
  const results = Array.isArray(answer.results) ? answer.results : [];
  const towns = results.filter((town) => Number.isFinite(town.latitude) && Number.isFinite(town.longitude));
  if (!towns.length) {
    list.textContent = "No town by that name. Check the spelling.";
    return;
  }
  list.replaceChildren(
    ...towns.map((town) => {
      const name = [town.name, town.admin1, town.country]
        .filter((part) => typeof part === "string" && part)
        .join(", ");
      return button("", name, () => chooseTown(town, name));
    }),
  );
}

byId("place").addEventListener("click", openTown);
byId("tForm").addEventListener("submit", searchTown);
byId("tClose").addEventListener("click", () => townDialog.close());
byId("tOff").addEventListener("click", () => {
  forgetForecast();
  change({ place: null, when: "own" });
  townDialog.close();
});
