/** Settings: the questions about the owner, asked on the first visit and changeable later. */
import { button, byId, choice, drawing, el, toast } from "./dom.js";
import { demosShown, openFolder, showDemos } from "./closet.js";
import { skinAt } from "./colour.js";
import { openTown } from "./day-panel.js";
import { emit } from "./events.js";
import { putOnSuggestion } from "./outfit.js";
import {
  CONTRADICTS,
  DEEPEST_TONE,
  MULTIPLE,
  QUESTIONS,
  checkProfile,
  demoPieces,
  save,
  state,
} from "./state.js";

const MIDDLE_TONE = DEEPEST_TONE / 2;

/** Changes answers, then saves and updates everything that depends on them. */
function answer(values) {
  state.me = checkProfile({ ...state.me, ...values });
  save();
  emit("refresh");
  drawProfile();
}

/* ── Body outlines ─────────────────────────────────────────────────────── */

// Simple figures, from a few widths each.
// Front: half-widths at the shoulders, waist and hips.
const FRONT = {
  straight: [13, 11, 12],
  hips: [11, 9, 16],
  shoulders: [17, 11, 10],
  waist: [14, 8, 14],
  middle: [13, 16, 14],
};
// Side: how far the chest and stomach come forward, and the seat back.
const SIDE = { even: [6, 5, 6], chest: [11, 5, 6], stomach: [7, 12, 6], seat: [6, 5, 12] };
const HEAD = "M24 3a7.5 8.5 0 1 1-.01 0Z";

function frontFigure([shoulder, waist, hip]) {
  // One half of the body from the neck down, mirrored for the other half.
  const half = (side) => {
    const x = (width) => 24 + side * width;
    return (
      `M24 22C${x(shoulder * 0.7)} 22 ${x(shoulder)} 24 ${x(shoulder)} 30` +
      `C${x(shoulder)} 37 ${x(waist)} 40 ${x(waist)} 46` +
      `C${x(waist)} 52 ${x(hip)} 53 ${x(hip)} 60` +
      `C${x(hip)} 72 ${x(hip * 0.8)} 88 ${x(hip * 0.55)} 101` +
      `H${x(2)}L24 64Z`
    );
  };
  return HEAD + half(1) + half(-1);
}

function sideFigure([chest, stomach, seat]) {
  return (
    `${HEAD}M22 21C${22 + chest} 23 ${23 + chest} 29 ${23 + chest} 33` +
    `C${23 + chest} 38 ${22 + stomach} 40 ${22 + stomach} 47` +
    `C${22 + stomach} 55 30 57 30 63C30 76 28 88 29 97L34 101H20` +
    `C20 88 18 76 ${22 - seat * 0.7} 66C${19 - seat} 60 ${19 - seat * 0.8} 55 17 48C14 40 14 27 22 21Z`
  );
}

function figure(question, option) {
  return drawing("0 0 48 104", question === "front" ? frontFigure(FRONT[option]) : sideFigure(SIDE[option]));
}

/* ── Questions ─────────────────────────────────────────────────────────── */

/** The answer after ticking or unticking one box of a question that takes several. */
function toggled(question, option, on) {
  const others = (state.me[question] || []).filter((other) => other !== option);
  if (!on) return others;
  return [...others.filter((other) => !(CONTRADICTS[option] || []).includes(other)), option];
}

function makeOptions(question) {
  const box = el("div", "pick");
  const options = Object.entries(QUESTIONS[question][1]);
  if (question === "temp") options.sort(([a], [b]) => a - b); // objects put "-1" last
  for (const [option, text] of options) {
    const several = MULTIPLE.includes(question);
    const { label, input, face } = choice(several ? "checkbox" : "radio", `me-${question}`, option, text);
    if (question === "front" || question === "side") face.prepend(figure(question, option));
    input.addEventListener("change", () =>
      answer({ [question]: several ? toggled(question, option, input.checked) : option }),
    );
    box.append(label);
  }
  return box;
}

function makeQuestion(question, ...before) {
  const group = el("fieldset");
  group.append(el("legend", null, QUESTIONS[question][0]), ...before, makeOptions(question));
  return group;
}

/** Height and weight are only used to pick two answers. They are never saved. */
function makeCalculator() {
  const box = el("div");
  box.id = "hw";
  const note = el(
    "p",
    "muted",
    "Optional. They fill in the two answers below, then they're cleared and never saved.",
  );
  const numberField = (name, min, max) => {
    const field = el("input");
    Object.assign(field, { type: "number", placeholder: name, min, max, autocomplete: "off" });
    field.setAttribute("aria-label", name);
    return field;
  };
  const height = numberField("Height, cm", 120, 230);
  const weight = numberField("Weight, kg", 30, 250);
  const within = (field) =>
    Number(field.value) >= Number(field.min) && Number(field.value) <= Number(field.max);
  const work = button("", "Work it out", () => {
    if (!within(height)) {
      note.textContent = "Enter your height in centimetres, such as 170.";
      return;
    }
    const cm = Number(height.value);
    const result = { stature: 2 };
    if (cm < 165) result.stature = 1;
    else if (cm > 180) result.stature = 3;
    if (within(weight)) {
      const bmi = Number(weight.value) / (cm / 100) ** 2;
      result.build = 1 + [19, 25, 30].filter((limit) => bmi >= limit).length;
    }
    height.value = weight.value = "";
    answer(result);
    note.textContent = "Done, and the numbers are gone. Change the answers below if they don't feel right.";
  });
  box.append(height, weight, work, note);
  return box;
}

/* ── Skin tone ─────────────────────────────────────────────────────────── */

/** Moves the slider. `keep` saves it, once the pointer is let go. */
function setTone(value, keep) {
  const tone = Math.round(Math.min(DEEPEST_TONE, Math.max(0, value)) * 10) / 10;
  if (keep) answer({ tone });
  else {
    state.me = checkProfile({ ...state.me, tone });
    drawTone();
  }
}

/** A wide patch to hold a hand against, with the next shades on either side. */
function makeToneQuestion() {
  const group = el("fieldset", "tall");
  const patch = el("div");
  patch.id = "patch";
  for (const [text, by] of [
    ["Lighter", -0.3],
    ["", 0],
    ["Deeper", 0.3],
  ]) {
    const node = button("", text, () => setTone((state.me.tone ?? MIDDLE_TONE) + by, true));
    node.setAttribute("aria-label", text ? `A little ${text.toLowerCase()}` : "Use this tone");
    patch.append(node);
  }
  const slider = el("input");
  Object.assign(slider, { type: "range", id: "tone", min: 0, max: DEEPEST_TONE, step: 0.1 });
  slider.setAttribute("aria-label", "Skin tone, light to deep");
  slider.addEventListener("input", () => setTone(Number(slider.value)));
  slider.addEventListener("change", () => setTone(Number(slider.value), true));
  const note = el("p", "muted");
  note.id = "toneNote";
  const help =
    "Hold the back of your hand against the screen and move the slider until the middle patch blends in. " +
    "Turn off night light first, and use normal brightness.";
  group.append(
    el("legend", null, "Skin tone"),
    el("p", "muted", help),
    patch,
    slider,
    note,
    el("h3", null, QUESTIONS.under[0]),
    makeOptions("under"),
  );
  return group;
}

function drawTone() {
  const { tone, under } = state.me;
  const at = tone ?? MIDDLE_TONE;
  const slider = byId("tone");
  const track = Array.from({ length: 19 }, (_, i) => skinAt(i / 2, under));
  slider.value = at;
  slider.style.setProperty("--thumb", skinAt(at, under));
  slider.style.setProperty("--range", `linear-gradient(90deg, ${track.join(", ")})`);
  [...byId("patch").children].forEach((node, i) => {
    node.style.backgroundColor = skinAt(Math.min(DEEPEST_TONE, Math.max(0, at + (i - 1) * 0.7)), under);
  });
  byId("toneNote").textContent =
    tone === undefined ? "Not set yet." : "Saved. Move the slider any time to adjust it.";
}

/* ── The page ──────────────────────────────────────────────────────────── */

const size = makeQuestion("stature", makeCalculator());
size.firstChild.textContent = "Height and build";
size.append(makeOptions("build"));
byId("me").append(
  makeQuestion("front"),
  makeQuestion("side"),
  size,
  makeToneQuestion(),
  ...["hair", "cover", "temp", "climate", "like"].map((question) => makeQuestion(question)),
);

export function drawProfile() {
  document.body.classList.toggle("first", !state.met); // the first visit has its own buttons
  byId("youT").textContent = state.met ? "Settings" : "Welcome to your closet";
  const lead = state.met
    ? "These shape your outfit and shopping suggestions."
    : "A few details help it suggest clothes that suit you. Skip anything you like, and change it later in Settings.";
  byId("youLead").textContent = `${lead} Your answers stay on this computer.`;
  byId("youDemo").hidden = !demoPieces.length;
  byId("youDemo").textContent = demosShown() ? "Hide demo clothes" : "Show demo clothes";
  byId("meForget").textContent = "Forget my details";
  for (const question of Object.keys(QUESTIONS)) {
    const answers = [state.me[question] ?? []].flat().map(String);
    for (const input of document.querySelectorAll(`#me input[name="me-${question}"]`)) {
      input.checked = answers.includes(input.value);
    }
  }
  drawTone();
}

function finishSetup(message) {
  state.met = true;
  save();
  document.body.classList.remove("first");
  emit("go", "outfit");
  putOnSuggestion();
  toast(message, 5000);
}

byId("me").addEventListener("submit", (event) => event.preventDefault());
byId("meDone").addEventListener("click", () =>
  finishSetup("Saved. Your suggestions now take you into account."),
);
byId("meSkip").addEventListener("click", () => finishSetup("You can fill this in any time under Settings."));
byId("youTown").addEventListener("click", openTown);
byId("youDir").addEventListener("click", () => openFolder());
byId("youDemo").addEventListener("click", () => {
  showDemos(!demosShown());
  drawProfile();
});
byId("meForget").addEventListener("click", async () => {
  if (byId("meForget").textContent !== "Really forget?") {
    byId("meForget").textContent = "Really forget?";
    return;
  }
  state.me = {};
  emit("refresh");
  drawProfile();
  await save();
  await save(); // the server keeps one older copy: the second save clears the answers from it too
  toast("Your details are deleted");
});
