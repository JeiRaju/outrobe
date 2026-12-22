import { addPhoto, drawShirt, expect, openView, readState, setState, settled, test } from "./helpers.js";

const today = () => {
  const now = new Date();
  const two = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};

/* ── Outfits ── */

test("the first visit asks about the owner, and answers are kept", async ({ page, request }) => {
  await setState(request, { met: false });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Welcome to your closet" })).toBeVisible();
  await page.getByLabel("Wider hips").check();
  await page.getByLabel("Wider shoulders").check();
  await page.locator("#me").getByLabel("Loose", { exact: true }).check();
  await page.locator("#tone").fill("6");
  await page.getByRole("button", { name: "Save and open my closet" }).click();
  await settled(page);
  await expect(page.locator("#v-outfit")).toBeVisible();
  const { state } = await readState(request);
  expect(state.me).toMatchObject({ front: ["hips", "shoulders"], like: ["3"], tone: 6 });
});

test("height and weight fill in two answers and are never saved", async ({ page, request }) => {
  await page.goto("./");
  await openView(page, "you");
  await page.getByLabel("Height, cm").fill("170");
  await page.getByLabel("Weight, kg").fill("65");
  await page.getByRole("button", { name: "Work it out" }).click();
  await expect(page.getByLabel("Height, cm")).toHaveValue("");
  await expect.poll(async () => (await readState(request)).state.me).toEqual({ stature: 2, build: 2 });
});

test("a view opened while the clothes are still loading stays open", async ({ page }) => {
  let release;
  const held = new Promise((done) => (release = done));
  await page.route(/api\/state/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("./");
  await expect(page.locator("#occ button").first()).toBeAttached(); // the page itself is ready
  await openView(page, "closet");
  release();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(page.locator("#v-outfit")).toBeHidden();
});

test("a suggestion fills the stage and explains itself", async ({ page }) => {
  await page.goto("./");
  await settled(page);
  await page.getByRole("button", { name: "Suggest an outfit" }).click();
  await settled(page);
  await expect(page.locator("#why li").first()).toBeVisible();
  await expect(page.locator("#stage img").first()).toBeAttached();
  await expect(page.locator("#swatches i").nth(1)).toBeAttached();
  await expect(page.locator("#alts button").first()).toBeVisible();
});

test("a locked piece stays put", async ({ page }) => {
  await page.goto("./");
  await settled(page);
  const row = page.locator(".piece").nth(1);
  const name = await row.locator("b").textContent();
  await row.getByRole("button", { name: "Lock" }).click();
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Surprise me" }).click();
    await settled(page);
  }
  await expect(row.locator("b")).toHaveText(name);
});

test("arrows, dragging and the keyboard change a piece", async ({ page }) => {
  await page.goto("./");
  await settled(page);
  const name = page.locator(".piece").nth(1).locator("b");
  const change = async (action) => {
    const before = await name.textContent();
    await action();
    await expect(name).not.toHaveText(before);
  };
  await change(() => page.getByRole("button", { name: "Next, Tops" }).click());
  await change(() => page.keyboard.press("ArrowLeft"));
  const box = await page.locator("#stage").boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.35];
  await change(async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 180, y, { steps: 8 });
    await page.mouse.up();
  });
});

test("wearing an outfit logs it, and pressing again takes it back", async ({ page, request }) => {
  await page.goto("./");
  await settled(page);
  await page.getByRole("button", { name: "Wear today" }).click();
  await expect.poll(async () => (await readState(request)).state.log[today()]).toHaveLength(4);
  await openView(page, "history");
  await expect(page.locator("#cal .day.today.has")).toBeVisible();
  await expect(page.locator("#stats li").first()).toContainText("1 time");
  await page.locator("#cal .day.today").click();
  await page.getByRole("button", { name: "Worn today" }).click();
  await expect.poll(async () => (await readState(request)).state.log).toEqual({});
});

test("clothes in the wash are not suggested", async ({ page, request }) => {
  const demo = await (await request.get("api/demo", { headers: { "X-Outrobe": "1" } })).json();
  const tops = demo.filter((piece) => piece.k === "top");
  await setState(request, { dirty: tops.slice(1).map((piece) => piece.id) });
  await page.goto("./");
  await settled(page);
  await page.getByRole("button", { name: "Suggest an outfit" }).click();
  await settled(page);
  await expect(page.locator(".piece").nth(1).locator("b")).toHaveText(tops[0].n);
});

/* ── Weather ── */

test("a chosen town brings its forecast, sent with a rounded position", async ({ page, request }) => {
  const hours = Array.from({ length: 48 }, (_, i) => i);
  const at = (i) => `2026-06-${10 + Math.floor(i / 24)}T${String(i % 24).padStart(2, "0")}:00`;
  const each = (value) => hours.map(() => value);
  await page.route(/api\/places/, (route) =>
    route.fulfill({
      json: { results: [{ name: "Testville", country: "Nowhere", latitude: 12.34567, longitude: 65.4321 }] },
    }),
  );
  let asked = "";
  await page.route(/api\/weather/, (route) => {
    asked = route.request().url();
    return route.fulfill({
      json: {
        current: { time: "2026-06-10T09:00" },
        daily: { time: ["2026-06-10", "2026-06-11"] },
        hourly: {
          time: hours.map(at),
          temperature_2m: each(31),
          apparent_temperature: each(33),
          precipitation_probability: each(80),
          weather_code: each(61),
          uv_index: each(9),
        },
      },
    });
  });
  await page.goto("./");
  await page.locator("#place").click();
  await page.getByLabel("Town or city").fill("Testville");
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Testville, Nowhere" }).click();
  await expect(page.locator("#deg")).toHaveText("31°");
  await expect(page.locator("#sky")).toHaveText("Rain, feels like 33°. UV 9, 80% chance of rain.");
  expect(asked).toContain("lat=12.35&lon=65.43");
  expect((await readState(request)).state.place).toEqual({ n: "Testville, Nowhere", lat: 12.35, lon: 65.43 });
});

test("without the internet the app still works", async ({ page, request }) => {
  await setState(request, { place: { n: "Testville", lat: 1, lon: 2 }, when: "today" });
  await page.goto("./");
  await expect(page.locator("#sky")).toContainText("The forecast didn't load");
  await settled(page);
  await expect(page.locator(".piece").nth(1).locator("b")).not.toHaveText("Tops");
});

/* ── Closet and editing ── */

test("a photo in a folder is cut out and added by itself", async ({ page, request }) => {
  await page.goto("./");
  await settled(page);
  await addPhoto(request, await drawShirt(page), "zebra tee.png");
  await openView(page, "closet");
  const card = page.locator(".card", { hasText: "zebra tee" });
  await expect(card).toBeVisible({ timeout: 20000 });
  const { state } = await readState(request);
  const [piece] = state.own;
  expect(piece.photo).toBe(false); // the background is gone
  expect(piece.w).toBeLessThan(330); // and the edges were trimmed
  expect(piece.warm).toBe(1); // "tee" means light
  expect(parseInt(piece.tone.slice(3, 5), 16)).toBeGreaterThan(parseInt(piece.tone.slice(1, 3), 16)); // green
});

test("details can be edited and found by size", async ({ page, request }) => {
  await page.goto("./");
  await settled(page);
  await openView(page, "closet");
  await page.locator(".card").first().getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Name").fill("My test piece");
  await page.locator("#eSize").fill("XXL");
  await page.getByRole("radio", { name: "Unisex" }).check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("#edit")).toBeHidden();
  await page.getByLabel("Find a piece").fill("xxl unisex");
  await expect(page.locator(".card")).toHaveCount(1);
  await expect(page.locator(".card")).toContainText("My test piece");
  expect((await readState(request)).state.edits[0]).toMatchObject({ size: "XXL", who: "unisex" });
});

test("drawing an outline cuts along it, and a demo piece can be put back", async ({ page, request }) => {
  await page.goto("./");
  await settled(page);
  await openView(page, "closet");
  const edit = page.locator(".card").first().getByRole("button", { name: "Edit" });
  await edit.click();
  await expect(page.locator("#eForm input[value=hand]")).toBeEnabled();
  await page.getByRole("radio", { name: "By hand" }).check();
  const box = await page.locator("#ePrev").boundingBox();
  const click = (x, y) => page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  for (const [x, y] of [
    [0.3, 0.3],
    [0.7, 0.3],
    [0.7, 0.7],
    [0.3, 0.7],
    [0.3, 0.3], // back to the first point closes it
  ])
    await click(x, y);
  await expect(page.locator("#eMsg")).toContainText("Now press the button");
  await page.getByRole("button", { name: "Cut along my outline" }).click();
  await expect(page.locator("#eMsg")).toContainText("Use Erase");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("#edit")).toBeHidden();
  const [edited] = (await readState(request)).state.edits;
  expect(edited.cv).toBe(1);

  await edit.click();
  await page.getByRole("button", { name: "Undo my edits" }).click();
  await expect(page.locator("#edit")).toBeHidden();
  expect((await readState(request)).state.edits).toEqual([]);
});

test("erasing can be undone, and an empty piece can't be saved", async ({ page }) => {
  await page.goto("./");
  await settled(page);
  await openView(page, "closet");
  await page.locator(".card").first().getByRole("button", { name: "Edit" }).click();
  await expect(page.locator("#eForm input[value=hand]")).toBeEnabled();
  await page.getByRole("button", { name: "Erase" }).click();
  await page.locator("#eBrush").fill("120");
  const box = await page.locator("#ePrev").boundingBox();
  await page.mouse.move(box.x + 30, box.y + 30); // the corners are rounded
  await page.mouse.down();
  for (let y = 0; y <= 1; y += 0.08) {
    await page.mouse.move(box.x + 1, box.y + box.height * y);
    await page.mouse.move(box.x + box.width - 1, box.y + box.height * y, { steps: 3 });
  }
  await page.mouse.up();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("#eMsg")).toContainText("nothing left");
  await page.locator("#eUnstroke").click();
  await expect(page.locator("#eUnstroke")).toBeHidden();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("#edit")).toBeHidden();
});

test("removing a piece asks first and keeps the photo", async ({ page, request }) => {
  await page.goto("./");
  await settled(page);
  await addPhoto(request, await drawShirt(page, "#7a1b2c"), "red tee.png");
  await openView(page, "closet");
  const card = page.locator(".card", { hasText: "red tee" });
  await card.getByRole("button", { name: "Edit" }).click({ timeout: 20000 });
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Really remove?" }).click();
  await expect(card).toHaveCount(0);
  expect((await readState(request)).state.own).toEqual([]);
});

/* ── Shopping ── */

test("shopping ideas appear, and another black tee is judged", async ({ page }) => {
  await page.goto("./");
  await settled(page);
  await openView(page, "shop");
  await expect(page.locator(".rec").first()).toBeVisible();
  await page.getByLabel("What is it?").selectOption({ index: 0 });
  await page.getByRole("button", { name: "Black", exact: true }).click();
  await expect(page.locator("#bOut b")).toHaveText(/Skip it|Nice, but not needed|Good buy/);
});

/* ── Everywhere ── */

for (const [name, width, height] of [
  ["a phone", 390, 800],
  ["a tablet", 820, 1100],
  ["a small laptop", 1180, 720],
]) {
  test(`nothing sticks out sideways on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("./");
    for (const view of ["outfit", "closet", "shop", "history", "you"]) {
      await openView(page, view);
      const extra = await page.evaluate((id) => {
        const node = document.getElementById(id);
        const overflow = (part) => part.scrollWidth - part.clientWidth;
        return Math.max(overflow(node), overflow(document.documentElement));
      }, `v-${view}`);
      expect(extra, view).toBeLessThanOrEqual(1);
    }
  });
}

test("two tabs can't overwrite each other", async ({ page, request }) => {
  await page.goto("./");
  await settled(page);
  await setState(request, { occ: "beach" }); // another tab saves first
  await page.getByRole("button", { name: "Work", exact: true }).click();
  await expect(page.getByRole("button", { name: "Beach" })).toHaveAttribute("aria-pressed", "true");
  expect((await readState(request)).state.occ).toBe("beach");
});
