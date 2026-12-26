import { expect, test, type Page } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import sharp from "sharp";
import {
  PULSE_EXPAND_SECONDS,
  PULSE_RETURN_SECONDS,
  PULSE_WOBBLE_SECONDS,
} from "../../app/write-ups/bur1alrites/_components/grain-model";

const demo = (page: Page) =>
  page.getByRole("figure", {
    name: "Interactive grain comparison",
    exact: true,
  });

async function openDemo(page: Page) {
  await page.goto("/write-ups/bur1alrites");
  const figure = demo(page);
  await figure.scrollIntoViewIfNeeded();
  await expect(
    figure.getByRole("button", { name: "Show original" }),
  ).toBeEnabled();
  await expect(figure.locator("canvas")).toHaveCSS("opacity", "1");
  return figure;
}

test.beforeEach(async ({ context }) => {
  await context.route("https://**/*", (route) => route.abort());
});

test("clears only a circular area, supports keyboard comparison and fits both themes", async ({
  page,
  isMobile,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const figure = await openDemo(page);
  const scene = figure.locator("[data-grain-scene]");
  const bounds = (await scene.boundingBox())!;
  if (isMobile)
    await scene.dispatchEvent("pointermove", {
      pointerType: "touch",
      clientX: bounds.x + bounds.width / 2,
      clientY: bounds.y + bounds.height / 2,
    });
  else
    await page.mouse.move(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    );
  await expect(scene).toHaveAttribute("data-reveal-x", "0.5000");
  await expect(scene).toHaveAttribute("data-reveal-y", "0.5000");
  const noisy = await figure.locator("canvas").screenshot();
  const toggle = figure.locator("button[aria-pressed]");
  await toggle.focus();
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const clean = await figure.locator("canvas").screenshot();
  const a = await sharp(noisy)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const b = await sharp(clean).removeAlpha().raw().toBuffer();
  expect(b.some((channel) => channel > 100)).toBe(true);
  const scale = a.info.width / bounds.width;
  const radius = Math.min(64, bounds.height * 0.24) * scale;
  let inner = 0;
  let outer = 0;
  let feather = 0;
  let innerCount = 0;
  let outerCount = 0;
  let featherCount = 0;
  for (let y = 0; y < a.info.height; y++) {
    for (let x = 0; x < a.info.width; x++) {
      const distance = Math.hypot(x - a.info.width / 2, y - a.info.height / 2);
      const offset = (y * a.info.width + x) * 3;
      const difference = Math.abs(a.data[offset] - b[offset]);
      if (distance < radius * 0.16) {
        inner += difference;
        innerCount++;
      } else if (distance > radius * 1.6) {
        outer += difference;
        outerCount++;
      } else if (distance > radius * 0.4 && distance < radius * 0.9) {
        feather += difference;
        featherCount++;
      }
    }
  }
  expect(inner / innerCount).toBeLessThan(0.1);
  expect(outer / outerCount).toBeGreaterThan(2);
  expect(feather / featherCount).toBeGreaterThan(inner / innerCount);
  expect(feather / featherCount).toBeLessThan((outer / outerCount) * 0.75);
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await figure.screenshot({ path: info.outputPath("grain-light.png") });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await figure.screenshot({ path: info.outputPath("grain-dark.png") });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("wanders when idle, hands off to the pointer and stops playback offscreen", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop hover invitation");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const figure = await openDemo(page);
  const scene = figure.locator("[data-grain-scene]");
  const clip = figure.locator("video");
  await expect(scene).toHaveAttribute("data-mode", "idle");
  const initial = await scene.getAttribute("data-reveal-x");
  await expect
    .poll(() => scene.getAttribute("data-reveal-x"))
    .not.toBe(initial);
  await expect
    .poll(() => clip.evaluate((video: HTMLVideoElement) => video.paused))
    .toBe(false);
  await expect
    .poll(() => clip.evaluate((video: HTMLVideoElement) => video.currentTime))
    .toBeGreaterThan(0.1);
  const bounds = (await scene.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width * 0.25,
    bounds.y + bounds.height * 0.4,
  );
  await expect(scene).toHaveAttribute("data-mode", "pointer");
  await expect
    .poll(async () => Number(await scene.getAttribute("data-reveal-x")))
    .toBeCloseTo(0.25, 2);
  await page.mouse.move(0, 0);
  await expect(scene).toHaveAttribute("data-mode", "idle");
  await page.evaluate(() => scrollTo(0, 0));
  await expect
    .poll(() => clip.evaluate((video: HTMLVideoElement) => video.paused))
    .toBe(true);
  await scene.scrollIntoViewIfNeeded();
  await expect
    .poll(() => clip.evaluate((video: HTMLVideoElement) => video.paused))
    .toBe(false);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide")));
  await expect
    .poll(() => clip.evaluate((video: HTMLVideoElement) => video.paused))
    .toBe(true);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow")));
  await expect
    .poll(() => clip.evaluate((video: HTMLVideoElement) => video.paused))
    .toBe(false);
  await figure.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(
    figure.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() => clip.evaluate((video: HTMLVideoElement) => video.paused))
    .toBe(true);
  await expect(scene).toHaveAttribute("data-mode", "still");
});

test("reduced motion stays still until explicit Play and never wanders", async ({
  page,
}) => {
  const figure = await openDemo(page);
  const scene = figure.locator("[data-grain-scene]");
  await expect(scene).toHaveAttribute("data-mode", "still");
  await expect(
    figure.getByRole("button", { name: "Play", exact: true }),
  ).toBeEnabled();
  await figure.getByRole("button", { name: "Play", exact: true }).click();
  await expect
    .poll(() =>
      figure
        .locator("video")
        .evaluate((video: HTMLVideoElement) => video.paused),
    )
    .toBe(false);
  await expect(scene).toHaveAttribute("data-mode", "still");
  await figure.getByRole("button", { name: "Pause", exact: true }).click();
  await expect
    .poll(() =>
      figure
        .locator("video")
        .evaluate((video: HTMLVideoElement) => video.paused),
    )
    .toBe(true);
});

test("click pulses a paused comparison with a firm edge, then returns to soft", async ({
  page,
  isMobile,
}, info) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const figure = await openDemo(page);
  await figure.getByRole("button", { name: "Pause", exact: true }).click();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  const scene = figure.getByRole("button", { name: "Expand the clear area" });
  if (isMobile) await scene.tap();
  else await scene.click();
  await page.clock.runFor(48);
  await expect(scene).toHaveAttribute("data-pulse", "expand");
  await page.clock.runFor(240);
  await expect(scene).toHaveAttribute("data-pulse", "return");
  await expect
    .poll(async () => Number(await scene.getAttribute("data-brush-hardness")))
    .toBeGreaterThan(0.95);
  await figure.screenshot({ path: info.outputPath("pulse-expanded.png") });
  // A second activation continues from the current brush, not a small-circle snap.
  await scene.press("Enter");
  await page.clock.runFor(48);
  await expect(scene).toHaveAttribute("data-pulse", "expand");
  await expect
    .poll(async () => Number(await scene.getAttribute("data-reveal-scale")))
    .toBeGreaterThan(2);
  await page.clock.fastForward(1200);
  await expect(scene).toHaveAttribute("data-pulse", "return");
  await expect
    .poll(async () => Number(await scene.getAttribute("data-brush-hardness")))
    .toBeLessThan(0.7);
  await figure.screenshot({ path: info.outputPath("pulse-returning.png") });
  await page.clock.fastForward(1000);
  await expect(scene).toHaveAttribute("data-pulse", "none", { timeout: 5000 });
  await expect(scene).toHaveAttribute("data-reveal-scale", "1.0000");
  await expect(scene).toHaveAttribute("data-brush-hardness", "0.0000");
  await figure.screenshot({ path: info.outputPath("pulse-settled.png") });
  await expect
    .poll(() =>
      figure.locator("video").evaluate((clip: HTMLVideoElement) => clip.paused),
    )
    .toBe(true);
});

test("reduced-motion click uses a static enlarged brush instead of a wobble", async ({
  page,
}, info) => {
  await page.clock.install();
  const figure = await openDemo(page);
  const scene = figure.getByRole("button", { name: "Expand the clear area" });
  await expect(scene).toBeInViewport();
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 1000),
  );
  await scene.press("Space");
  await page.clock.runFor(48);
  await expect(scene).toHaveAttribute("data-pulse", "hold");
  await expect(scene).toHaveAttribute("data-reveal-scale", "2.4000");
  await expect(scene).toHaveAttribute("data-brush-hardness", "1.0000");
  await figure.screenshot({ path: info.outputPath("pulse-reduced.png") });
  const halfHold = (PULSE_RETURN_SECONDS * 1000 - 96) / 2;
  await page.clock.runFor(halfHold);
  await expect(scene).toHaveAttribute("data-pulse", "hold");
  await expect(scene).toHaveAttribute("data-reveal-scale", "2.4000");
  await expect(scene).toHaveAttribute("data-brush-hardness", "1.0000");
  // The same brush must still be held immediately before the return boundary.
  await page.clock.runFor(halfHold);
  await expect(scene).toHaveAttribute("data-pulse", "hold");
  await expect(scene).toHaveAttribute("data-reveal-scale", "2.4000");
  await expect(scene).toHaveAttribute("data-brush-hardness", "1.0000");
  await page.clock.runFor(96);
  await expect(scene).toHaveAttribute("data-pulse", "none");
  await expect(scene).toHaveAttribute("data-reveal-scale", "1.0000");
  await expect(scene).toHaveAttribute("data-brush-hardness", "0.0000");
});

for (const reduced of [false, true]) {
  test(`records the ${reduced ? "reduced" : "normal"} brush timeline`, async ({
    page,
  }, info) => {
    await page.clock.install();
    await page.emulateMedia({
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    const figure = await openDemo(page);
    if (!reduced)
      await figure.getByRole("button", { name: "Pause", exact: true }).click();
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    const scene = figure.locator("[data-grain-scene]");
    const frames: Array<{
      timeMs: number;
      file: string;
      phase: string | undefined;
      scale: number;
      hardness: number;
    }> = [];
    let previous = 0;
    const capture = async (time: number) => {
      await page.clock.runFor(time - previous);
      previous = time;
      const file = `brush-${String(time).padStart(4, "0")}.png`;
      await scene.screenshot({ path: info.outputPath(file) });
      const pixels = await sharp(info.outputPath(file)).stats();
      expect(pixels.channels[0].max).toBeGreaterThan(100);
      frames.push({
        timeMs: time,
        file,
        ...(await scene.evaluate((node) => ({
          phase: node.dataset.pulse,
          scale: Number(node.dataset.revealScale),
          hardness: Number(node.dataset.brushHardness),
        }))),
      });
    };
    await capture(0);
    await scene.evaluate((node: HTMLButtonElement) => node.click());
    const expansionMs = PULSE_EXPAND_SECONDS * 1000;
    const wobbleMs = PULSE_WOBBLE_SECONDS * 1000;
    const returnMs = PULSE_RETURN_SECONDS * 1000;
    const settlingMs = expansionMs + wobbleMs;
    for (const time of [
      16,
      expansionMs / 2,
      expansionMs,
      expansionMs + wobbleMs / 4,
      expansionMs + wobbleMs / 2,
      expansionMs + (wobbleMs * 3) / 4,
      settlingMs,
      settlingMs + 16,
      settlingMs + Math.round(returnMs / 3),
      settlingMs + Math.round((returnMs * 2) / 3),
      settlingMs + returnMs + 32,
    ])
      await capture(time);
    await writeFile(
      info.outputPath("brush-timeline.json"),
      JSON.stringify(
        {
          reducedMotion: reduced,
          expansionMs,
          wobbleMs,
          returnMs,
          timing:
            "Playwright-controlled animation clock; not a real-device frame-time benchmark",
          frames,
        },
        null,
        2,
      ),
    );
    expect(frames.at(-1)?.scale).toBe(1);
    expect(frames.at(-1)?.hardness).toBe(0);
    if (!reduced) {
      expect(frames.some((frame) => frame.phase === "wobble")).toBe(true);
      expect(
        frames.find((frame) => frame.timeMs === settlingMs + 16)?.phase,
      ).toBe("return");
      expect(Math.max(...frames.map((frame) => frame.scale))).toBeGreaterThan(
        2.4,
      );
    } else
      expect(
        frames.every((frame) => frame.scale === 1 || frame.scale === 2.4),
      ).toBe(true);
  });
}

test("WebGL failure retains the poster, attribution and a video link", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...args: unknown[]
    ) {
      if (type === "webgl") return null;
      return Reflect.apply(getContext, this, [type, ...args]);
    } as typeof getContext;
  });
  await page.goto("/write-ups/bur1alrites");
  const figure = demo(page);
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.getByRole("status")).toContainText("unavailable");
  await expect(figure.getByRole("img")).toBeVisible();
  await expect(
    figure.getByRole("link", { name: "Open the original video" }),
  ).toHaveAttribute("href", /reel\.mp4$/);
  await expect(
    figure.getByRole("button", { name: "Show original" }),
  ).toBeDisabled();
  await expect(
    figure.getByRole("link", { name: "Allie / bur1alrites" }),
  ).toBeVisible();
});

test("video failure keeps the still-image grain comparison usable", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/grain-demo/reel.mp4", (route) => route.abort());
  const figure = await openDemo(page);
  await expect(figure.getByRole("status")).toContainText(
    "still-image comparison",
  );
  await expect(
    figure.getByRole("button", { name: "Play", exact: true }),
  ).toBeDisabled();
  await expect(
    figure.getByRole("button", { name: "Show original" }),
  ).toBeEnabled();
});

test("autoplay denial waits for an explicit retry instead of looping", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!document.documentElement.dataset.allowPlayback)
        return Promise.reject(
          new DOMException("Autoplay denied", "NotAllowedError"),
        );
      return play.call(this);
    };
  });
  const figure = await openDemo(page);
  await expect(
    figure.getByRole("button", { name: "Play", exact: true }),
  ).toBeEnabled();
  await expect(figure.locator("[data-grain-scene]")).toHaveAttribute(
    "data-mode",
    "still",
  );
  await page.evaluate(() => {
    document.documentElement.dataset.allowPlayback = "true";
  });
  await figure.getByRole("button", { name: "Play", exact: true }).click();
  await expect
    .poll(() =>
      figure
        .locator("video")
        .evaluate((video: HTMLVideoElement) => video.paused),
    )
    .toBe(false);
});

test("a no-JavaScript reader still gets a credited reel poster", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.route("https://**/*", (route) => route.abort());
  const page = await context.newPage();
  await page.goto("/write-ups/bur1alrites");
  const figure = demo(page);
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.getByRole("img")).toBeVisible();
  await expect(
    figure.getByRole("button", { name: "Show original" }),
  ).toBeDisabled();
  await expect(
    figure.getByRole("link", { name: "Allie / bur1alrites" }),
  ).toBeVisible();
  await context.close();
});

test("a superseded video rejection cannot pause a later play", async ({
  page,
}) => {
  const figure = await openDemo(page);
  await figure.locator("video").evaluate((video: HTMLVideoElement) => {
    const play = video.play.bind(video);
    video.play = () => {
      video.play = play;
      return new Promise<void>((_, reject) => {
        video.addEventListener(
          "playing",
          () => reject(new DOMException("Superseded", "AbortError")),
          { once: true },
        );
      });
    };
  });
  const play = figure.getByRole("button", { name: "Play", exact: true });
  const pause = figure.getByRole("button", { name: "Pause", exact: true });
  await play.click();
  await pause.click();
  await play.click();
  await expect
    .poll(() =>
      figure
        .locator("video")
        .evaluate((video: HTMLVideoElement) => video.currentTime),
    )
    .toBeGreaterThan(0.1);
  await expect(pause).toBeEnabled();
});
