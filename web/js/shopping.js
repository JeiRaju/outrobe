/** The shopping view: what to add, checking an item before buying, and what is already owned. */
import { button, byId, capital, el, icon, press } from "./dom.js";
import { emit, on } from "./events.js";
import { KINDS, ORDER } from "./kinds.js";
import { pieces } from "./pieces.js";
import { isPale } from "./colour.js";
import { COLOURS, FAMILY, TYPES, balance, check, ideas } from "./shop.js";
import { isSpinning } from "./stage.js";
import { state } from "./state.js";
import { OCCASION_TEXT } from "./suggest.js";

const ENOUGH_OWN = 8; // from this many own pieces, the demo clothes no longer count

const asked = { name: TYPES[0][1], colour: "black" };
let advice = { key: "" };

/** Working out the ideas takes a moment, so they are kept until something relevant changes. */
function currentAdvice() {
  const own = pieces().filter((piece) => !piece.demo);
  const base = own.length >= ENOUGH_OWN ? own : pieces();
  const relevant = base.map(({ id, k, tone, warm, occ, fit, wet }) => [id, k, tone, warm, occ, fit, wet]);
  const key = JSON.stringify([state.me, relevant]);
  if (key !== advice.key) {
    advice = {
      key,
      base,
      usesDemo: base.some((piece) => piece.demo),
      ideas: ideas(base, state.me),
      balance: balance(base),
    };
  }
  return advice;
}

/* ── Wording ───────────────────────────────────────────────────────────── */

const helpsMost = (result) =>
  `Most useful at around ${result.day.feel}° for ${OCCASION_TEXT[result.day.occ]}.`;

function pairsText(result) {
  if (result.pairs === null) return ""; // hats and shoes aren't paired
  const others = result.k === "top" ? "bottoms" : "tops";
  if (!result.pairs) return `It doesn't pair well with your ${others}.`;
  return `Goes with ${result.pairs} of your ${result.of} ${others}.`;
}

const alreadyText = (result) =>
  result.same
    ? `You have ${result.same} in ${result.family} already.`
    : `None of your ${KINDS[result.k].name.toLowerCase()} are ${result.family} yet.`;

function closingText(result) {
  if (result.verdict !== "skip") return helpsMost(result);
  return result.same < 3
    ? "What you have already covers the same days."
    : "Another colour would do more for you.";
}

/* ── Drawing ───────────────────────────────────────────────────────────── */

function swatch(kind, colour) {
  const node = el("div", "swatch");
  const picture = icon(KINDS[kind].icon);
  node.style.background = colour;
  picture.style.fill = isPale(colour) ? "#1f1512" : "#fff";
  node.append(picture);
  return node;
}

/** The hint on the outfit view. */
function drawTip() {
  const { key, ideas: list } = currentAdvice();
  const tip = byId("tip");
  tip.hidden = !list.length;
  if (tip.hidden || tip.dataset.key === key) return;
  tip.dataset.key = key;
  const text = el("div");
  text.append(
    el("small", null, "Worth adding to your closet"),
    el("b", null, capital(`${list[0].colour} ${list[0].n}`)),
  );
  tip.replaceChildren(swatch(list[0].k, list[0].tone), text);
}

function makeIdea(idea) {
  const name = `${idea.colour} ${idea.n}`;
  const card = el("article", "rec");
  const body = el("div", "b");
  const link = el("a", null, "Look online");
  // A plain search. Nothing about the closet is in the address.
  link.href = `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(name)}`;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.append(icon("arrow-square-out"));
  body.append(
    el("b", null, capital(name)),
    el("span", null, `${helpsMost(idea)} ${idea.pairs ? pairsText(idea) : ""}`),
    el("span", "muted", alreadyText(idea)),
    link,
  );
  card.append(swatch(idea.k, idea.tone), body);
  return card;
}

const PALE_FAMILIES = ["white", "beige", "pink", "yellow", "grey"];

function makeBalance(kind, { total, colours, plenty }) {
  const section = el("div");
  const head = el("div", "top");
  head.append(el("h3", null, KINDS[kind].name), el("span", "muted", total));
  section.append(head);
  if (!total) return section;
  const bar = el("div", "bar");
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", colours.map(([name, n]) => `${n} ${name}`).join(", "));
  for (const [name, n] of colours) {
    const part = el("i", PALE_FAMILIES.includes(name) ? "pale" : "", n);
    part.style.background = FAMILY[name];
    part.style.flex = n;
    part.title = `${n} ${name}`;
    bar.append(part);
  }
  const verdict = plenty.map(([name, n]) => `${n} of ${total} are ${name}. Give ${name} a rest.`).join(" ");
  section.append(bar, el("p", plenty.length ? "warn" : "muted", verdict || "A good mix."));
  return section;
}

function drawCheck(base) {
  const result = check(base, state.me, asked.name, COLOURS[asked.colour]);
  const verdict = { skip: "Skip it", maybe: "Nice, but not needed", buy: "Good buy" }[result.verdict];
  const text = [alreadyText(result), pairsText(result), closingText(result)].filter(Boolean).join(" ");
  byId("bOut").replaceChildren(el("b", null, verdict), el("p", null, text));
  for (const node of byId("bCol").children) press(node, node.title === asked.colour);
}

function drawShopping() {
  const current = currentAdvice();
  const list = byId("recs");
  if (list.dataset.key !== current.key) {
    list.dataset.key = current.key;
    byId("shopNote").textContent = current.usesDemo
      ? `Based on the demo clothes for now. Once you've added ${ENOUGH_OWN} of your own, it uses only yours.`
      : "Based on what you own, your profile and your weather.";
    list.replaceChildren(...current.ideas.map(makeIdea));
    if (!current.ideas.length) {
      list.append(el("p", null, "Nothing. Your closet already covers your weather and occasions."));
    }
    byId("bal").replaceChildren(...ORDER.map((kind) => makeBalance(kind, current.balance[kind])));
  }
  drawCheck(current.base);
}

/* ── "Before you buy" ──────────────────────────────────────────────────── */

for (const kind of ORDER) {
  const group = el("optgroup");
  group.label = KINDS[kind].name;
  for (const [, name] of TYPES.filter(([of]) => of === kind)) {
    const option = el("option", null, capital(name));
    option.value = name;
    group.append(option);
  }
  byId("bType").append(group);
}
byId("bType").value = asked.name;
byId("bType").addEventListener("change", () => {
  asked.name = byId("bType").value;
  drawShopping();
});
for (const [name, colour] of Object.entries(COLOURS)) {
  const node = button("", null, () => {
    asked.colour = name;
    drawShopping();
  });
  node.title = name;
  node.style.background = colour;
  node.setAttribute("aria-label", capital(name));
  byId("bCol").append(node);
}
byId("tip").addEventListener("click", () => emit("go", "shop"));

on("refresh", () => {
  if (!byId("v-shop").hidden) drawShopping();
  if (!byId("v-outfit").hidden && !isSpinning()) drawTip();
});
