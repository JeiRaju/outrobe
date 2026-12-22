import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as base, expect } from "@playwright/test";

const HEADERS = { "X-Outrobe": "1" };

/** A closet on a mild, dry day, with the first-time questions out of the way. */
const START = { met: true, when: "own", own_t: 24, occ: "everyday" };

export const readState = async (request) => (await request.get("api/state", { headers: HEADERS })).json();

export async function setState(request, state = {}) {
  const { rev } = await readState(request);
  const answer = await request.put("api/state", {
    headers: HEADERS,
    data: { rev, state: { ...START, ...state } },
  });
  expect(answer.ok()).toBe(true);
}

/** Every test starts from a clean closet, never reaches the internet, and fails on any page error. */
export const test = base.extend({
  /**
   * Each worker has its own server, port and empty closet in a temporary folder. That way tests
   * can run side by side, and never touch real clothes, even while the app is open.
   */
  serverUrl: [
    // eslint-disable-next-line no-empty-pattern -- Playwright needs the braces
    async ({}, use, { parallelIndex }) => {
      const port = 8800 + parallelIndex;
      const url = `http://127.0.0.1:${port}/`;
      const home = mkdtempSync(join(tmpdir(), "outrobe-test-"));
      const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
      const server = spawn(python, ["-m", "outrobe", "--no-browser"], {
        env: { ...process.env, OUTROBE_PORT: String(port), OUTROBE_HOME: home },
        stdio: "ignore",
      });
      await expect(async () => expect((await fetch(url)).ok).toBe(true)).toPass({ timeout: 45000 });
      await use(url);
      server.kill();
      await new Promise((done) => server.once("exit", done));
      await rm(home, { recursive: true, force: true, maxRetries: 5 });
    },
    { scope: "worker", timeout: 60000 },
  ],
  baseURL: ({ serverUrl }, use) => use(serverUrl),
  page: async ({ page, request }, use) => {
    const problems = [];
    page.on("pageerror", (error) => problems.push(String(error)));
    page.on("console", (message) => {
      // A refused request is logged by the browser itself, and some tests cause one on purpose.
      const text = message.text();
      if (message.type() === "error" && !text.includes("Failed to load resource")) problems.push(text);
    });
    await page.route(/api\/(weather|places)/, (route) => route.abort());
    for (const photo of await (await request.get("api/photos", { headers: HEADERS })).json()) {
      await request.delete(`api/piece/${photo.id}`, { headers: HEADERS });
    }
    await setState(request);
    await use(page);
    expect(problems).toEqual([]);
  },
});

/** Waits until the clothes are loaded, the reels have stopped and the buttons work again. */
export async function settled(page) {
  await expect(page.locator("#stage img").first()).toBeAttached({ timeout: 15000 });
  await expect(page.locator("#suggest")).toBeEnabled();
}

export const openView = (page, view) => page.locator(`#bar [data-view=${view}]`).click();

/** A drawn T-shirt on a pale floor, as PNG bytes. */
export async function drawShirt(page, colour = "#1f5a3a") {
  const base64 = await page.evaluate((fill) => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 500;
    const context = canvas.getContext("2d");
    context.fillStyle = "#e9e4dc";
    context.fillRect(0, 0, 400, 500);
    context.fillStyle = fill;
    context.fill(
      new Path2D("M130 90L60 140L85 210L125 185V410H275V185L315 210L340 140L270 90C245 120 155 120 130 90Z"),
    );
    return canvas.toDataURL("image/png").split(",")[1];
  }, colour);
  return Buffer.from(base64, "base64");
}

/** Puts a photo in a category folder, as if it was copied there. */
export async function addPhoto(request, content, name, kind = "top") {
  const answer = await request.post(`api/photos?kind=${kind}&name=${encodeURIComponent(name)}`, {
    headers: HEADERS,
    data: content,
  });
  return (await answer.json()).id;
}

export { expect };
