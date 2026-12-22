/** The history view: a month of outfits, the most worn pieces, and which pairs were tried. */
import { button, byId, count, dayKey, el, picture } from "./dom.js";
import { emit, on } from "./events.js";
import { fromLog, wearAgain } from "./outfit.js";
import { nameOf, pieceById, pieces, wearCounts } from "./pieces.js";
import { miniature, reelOf, show } from "./stage.js";
import { state } from "./state.js";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LONGEST_LIST = 5;

let month = new Date();
month = new Date(month.getFullYear(), month.getMonth(), 1);

function changeMonth(by) {
  month = new Date(month.getFullYear(), month.getMonth() + by, 1);
  drawHistory();
}

function makeDay(date) {
  const key = dayKey(date);
  const outfit = state.log[key];
  const classes = ["day", outfit && "has", key === dayKey() && "today"].filter(Boolean).join(" ");
  const node = button(classes, null, () => wearAgain(outfit));
  node.append(el("span", null, date.getDate()));
  node.disabled = !outfit;
  if (outfit) {
    const names = outfit.flatMap((id) => (pieceById(id) ? [nameOf(pieceById(id))] : [])).join(", ");
    node.append(miniature(fromLog(outfit)));
    node.title = names;
    node.setAttribute("aria-label", `${key}: ${names}`);
  }
  return node;
}

function drawCalendar() {
  byId("month").textContent = month.toLocaleDateString("en-AU", { month: "long", year: "numeric" });
  const blanks = (month.getDay() + 6) % 7; // weeks start on Monday
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  byId("cal").replaceChildren(
    ...WEEKDAYS.map((name) => el("span", "wd", name)),
    ...Array.from({ length: blanks }, () => el("span")),
    ...Array.from({ length }, (_, i) => makeDay(new Date(month.getFullYear(), month.getMonth(), i + 1))),
  );
}

function section(title, ...content) {
  const node = el("section");
  node.append(el("h3", null, title), ...content);
  return node;
}

function makeList(list, worn) {
  const node = el("ol");
  for (const piece of list) {
    const row = el("li");
    const times = worn[piece.id] ? count(worn[piece.id], "time") : "";
    row.append(picture(piece), el("span", null, nameOf(piece)), el("span", "muted", times));
    node.append(row);
  }
  return node;
}

/** One cell for every top with every bottom. The ones worn together stand out. */
function makePairings(pairs) {
  const tops = reelOf("top").pieces;
  const bottoms = reelOf("bot").pieces;
  const grid = el("div");
  let tried = 0;
  grid.id = "pairs";
  grid.style.gridTemplateColumns = `repeat(${Math.max(1, bottoms.length)}, 1fr)`;
  for (const top of tops) {
    for (const bottom of bottoms) {
      const worn = pairs.has(`${top.id}|${bottom.id}`);
      if (worn) tried++;
      const cell = button(worn ? "worn" : "", null, () => {
        show(top.id);
        show(bottom.id);
        emit("go", "outfit");
      });
      cell.style.background = `linear-gradient(${top.tone} 50%, ${bottom.tone} 50%)`;
      cell.title = `${nameOf(top)} with ${nameOf(bottom)}`;
      cell.setAttribute("aria-label", cell.title);
      grid.append(cell);
    }
  }
  const total = tops.length * bottoms.length;
  return section("Pairings", el("p", "muted", `${tried} of ${total} worn. Pick one to try it.`), grid);
}

function drawStatistics() {
  const { worn, pairs } = wearCounts();
  const favourites = pieces()
    .filter((piece) => worn[piece.id])
    .sort((a, b) => worn[b.id] - worn[a.id])
    .slice(0, LONGEST_LIST);
  const unworn = pieces()
    .filter((piece) => !piece.demo && !worn[piece.id])
    .slice(0, LONGEST_LIST);
  const empty = el("p", "muted", "Press Wear today on an outfit and it shows up here.");
  const sections = [section("Most worn", favourites.length ? makeList(favourites, worn) : empty)];
  if (unworn.length) sections.push(section("Not worn yet", makeList(unworn, worn)));
  sections.push(makePairings(pairs));
  byId("stats").replaceChildren(...sections);
}

function drawHistory() {
  drawCalendar();
  drawStatistics();
}

byId("prevM").addEventListener("click", () => changeMonth(-1));
byId("nextM").addEventListener("click", () => changeMonth(1));
on("refresh", () => {
  if (!byId("v-history").hidden) drawHistory();
});
