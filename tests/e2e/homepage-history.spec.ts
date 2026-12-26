import { expect, test, type Locator } from "@playwright/test";
import portfolio from "../../public/projects/portfolio-design/homepage-history/sources.json";

test.beforeEach(async ({ context }) => {
  await context.route("https://**/*", (route) => route.abort());
});

async function pauseWithImageInView(figure: Locator) {
  await figure.scrollIntoViewIfNeeded();
  await figure.getByRole("button", { name: "Pause" }).click();
  // On narrow screens, clicking the caption can scroll the wipe out of view.
  // Autoplay needs the image in view, as do coordinate-based gestures.
  const image = figure.getByRole("img");
  await image.evaluate((element) =>
    element.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  await expect(image).toBeInViewport({ ratio: 0.5 });
  return image;
}

test("portfolio history loads every capture and loops alongside the live examples", async ({
  page,
}) => {
  await page.goto("/write-ups/portfolio-design");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  await figure.scrollIntoViewIfNeeded();
  const next = figure.getByRole("button", { name: "Next version" });
  await expect(next).toBeEnabled();
  await expect(figure.locator("img")).toHaveCount(portfolio.slides.length);
  const counter = figure.getByRole("status", { name: "Homepage version" });
  for (const [i, slide] of portfolio.slides.entries()) {
    const url = new URL(
      `/projects/portfolio-design/homepage-history/${slide.file}`,
      page.url(),
    );
    await expect(figure.getByRole("img")).toHaveJSProperty("src", url.href);
    await expect(counter).toHaveText(`${i + 1}/${portfolio.slides.length}`);
    await expect(figure.locator("time")).toHaveAttribute(
      "datetime",
      slide.committedAt,
    );
    await next.click();
  }
  await expect(figure.getByRole("img")).toHaveAttribute("src", /canvas\.webp$/);
  await expect(counter).toHaveText(`1/${portfolio.slides.length}`);
  await expect(
    page.getByRole("figure", { name: "Portfolio frame example" }),
  ).toBeVisible();
  await expect(
    page.getByRole("figure", { name: "Portfolio browser example" }),
  ).toBeVisible();
});

test("homepage history wipes in place, loops and supports reduced-motion navigation", async ({
  page,
}) => {
  await page.goto("/write-ups/bur1alrites");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  const next = figure.getByRole("button", { name: "Next version" });
  const date = figure.locator("time");
  await figure.scrollIntoViewIfNeeded();
  await expect(next).toBeEnabled();
  await expect(figure.getByRole("button", { name: "Pause" })).toHaveCount(0);
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T15:35/);
  const image = figure.getByRole("img");
  const box = (await image.boundingBox())!;
  const label = (await date.boundingBox())!;
  expect(label.y).toBeGreaterThanOrEqual(box.y + box.height);
  expect(label.x + label.width).toBeCloseTo(box.x + box.width, 0);

  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.8, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, y, { steps: 6 });
  // The artwork stays fixed while the dividing line tracks the pointer.
  await expect
    .poll(() =>
      figure.evaluate((element) => {
        const images = element.querySelectorAll("img");
        const { x, y, width, height } = images[0].getBoundingClientRect();
        return [0.55, 0.65].map((fraction) =>
          document
            .elementFromPoint(x + width * fraction, y + height / 2)
            ?.getAttribute("src")
            ?.split("/")
            .pop(),
        );
      }),
    )
    .toEqual(["concrete.webp", "reel.webp"]);
  await page.mouse.up();
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T18:20/);
  await next.focus();
  await next.press("ArrowLeft");
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T15:35/);
  await next.press("ArrowLeft");
  await expect(date).toHaveAttribute("datetime", /^2026-09-17T23:55/);
  await next.click();
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T15:35/);
});

test("homepage history advances automatically and honours pause", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/write-ups/bur1alrites");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  const date = figure.locator("time");
  await figure.scrollIntoViewIfNeeded();
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T18:20/);
  await figure.getByRole("button", { name: "Pause" }).click();
  await page.waitForTimeout(1800);
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T18:20/);
  await figure.getByRole("button", { name: "Play" }).click();
  await expect(date).toHaveAttribute("datetime", /^2026-09-17T18:48/);
});

test("taking over the second half of an automatic wipe cannot skip a version", async ({
  page,
}) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/write-ups/bur1alrites");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  await pauseWithImageInView(figure);
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 100),
  );
  await figure
    .getByRole("button", { name: "Play" })
    .evaluate((button: HTMLButtonElement) => button.click());
  await page.clock.runFor(3100);

  const box = (await figure.locator("img").first().boundingBox())!;
  const y = box.y + box.height / 2;
  const date = figure.locator("time");
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T18:20/);
  // The previous version still occupies the left edge.
  expect(
    await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.getAttribute("src"),
      { x: box.x + 2, y },
    ),
  ).toContain("concrete.webp");
  await page.mouse.move(box.x + box.width * 0.7, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.up();
  await page.clock.runFor(500);
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T18:20/);
  await page.clock.runFor(2700);
  await expect(date).toHaveAttribute("datetime", /^2026-09-17T18:48/);
});

test("failed captures drop out of the loop without breaking dates or controls", async ({
  page,
}) => {
  await page.route(
    "**/homepage-history/{concrete,displacement}.webp",
    (route) => route.abort(),
  );
  await page.goto("/write-ups/bur1alrites");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  await figure.scrollIntoViewIfNeeded();
  const next = figure.getByRole("button", { name: "Next version" });
  await expect(next).toBeEnabled();
  await expect(figure.locator("img")).toHaveCount(2);
  await expect(figure.locator("output")).toHaveText("1/2");
  await expect(figure.getByRole("img")).toHaveAttribute("src", /reel\.webp$/);
  await next.click();
  await expect(figure.getByRole("img")).toHaveAttribute("src", /room\.webp$/);
  await expect(figure.locator("output")).toHaveText("2/2");
  await expect(figure.locator("time")).toHaveAttribute(
    "datetime",
    /^2026-09-17T23:55/,
  );
  await next.click();
  await expect(figure.locator("time")).toHaveAttribute(
    "datetime",
    /^2026-08-27T18:20/,
  );
});

test("a cancelled touch restores the original and allows rapid swipes", async ({
  page,
  context,
  isMobile,
}) => {
  test.skip(!isMobile, "Requires touch input");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/write-ups/bur1alrites");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  const image = await pauseWithImageInView(figure);
  const box = (await image.boundingBox())!;
  const touch = await context.newCDPSession(page);
  const point = (fraction: number) => ({
    x: box.x + box.width * fraction,
    y: box.y + box.height / 2,
  });
  const viewport = page.viewportSize()!;
  for (const fraction of [0.85, 0.2, 0.73]) {
    const { x, y } = point(fraction);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThan(viewport.width);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThan(viewport.height);
  }
  async function swipe(cancel = false) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [point(0.85)],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [point(cancel ? 0.2 : 0.73)],
    });
    if (cancel)
      await expect(figure.locator("time")).toHaveAttribute(
        "datetime",
        /^2026-08-27T18:20/,
      );
    await touch.send("Input.dispatchTouchEvent", {
      type: cancel ? "touchCancel" : "touchEnd",
      touchPoints: [],
    });
  }
  await swipe(true);
  await expect(figure.locator("time")).toHaveAttribute(
    "datetime",
    /^2026-08-27T15:35/,
  );
  // Release before halfway, then swipe again without waiting for the snap.
  await swipe();
  await swipe();
  await swipe();
  await expect(figure.locator("time")).toHaveAttribute(
    "datetime",
    /^2026-09-17T23:55/,
  );
});

test("clicks and taps navigate by side, while short drags snap back", async ({
  page,
  isMobile,
}) => {
  await page.goto("/write-ups/bur1alrites");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  await figure.scrollIntoViewIfNeeded();
  await expect(
    figure.getByRole("button", { name: "Next version" }),
  ).toBeEnabled();
  const box = (await figure.getByRole("img").boundingBox())!;
  const y = box.y + box.height / 2;
  const press = (fraction: number) => {
    const x = box.x + box.width * fraction;
    return isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  };
  const date = figure.locator("time");
  await press(0.75);
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T18:20/);
  await press(0.25);
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T15:35/);
  await page.mouse.move(box.x + box.width * 0.8, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.77, y);
  await page.mouse.up();
  await expect(figure.locator("img").first().locator("..")).toHaveCSS(
    "clip-path",
    "inset(0px 0%)",
  );
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T15:35/);
});

test("rapid manual steps respond within 100 ms and count every press during a wipe", async ({
  page,
  isMobile,
}) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/write-ups/portfolio-design");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  const image = await pauseWithImageInView(figure);
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 100),
  );
  const box = (await image.boundingBox())!;
  const y = box.y + box.height / 2;
  expect(y).toBeGreaterThan(0);
  expect(y).toBeLessThan(page.viewportSize()!.height);
  const counter = figure.locator("output");
  const press = (fraction: number) => {
    const x = box.x + box.width * fraction;
    return isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  };
  await press(0.75);
  await page.clock.runFor(100);
  await expect(counter).toHaveText("2/14");
  await press(0.75);
  await press(0.75);
  await press(0.75);
  await page.clock.runFor(100);
  await expect(counter).toHaveText("5/14");
  await expect(figure.getByRole("img")).toHaveAttribute(
    "src",
    /contact\.webp$/,
  );
  await press(0.25);
  await press(0.25);
  const previous = figure.getByRole("button", { name: "Previous version" });
  await previous.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await page.clock.runFor(200);
  await expect(counter).toHaveText("1/14");
  await expect(figure.getByRole("img")).toHaveAttribute("src", /canvas\.webp$/);
});

test("horizontal trackpad input scrubs both ways and leaves vertical scroll and zoom alone", async ({
  page,
}) => {
  await page.goto("/write-ups/bur1alrites");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  await figure.scrollIntoViewIfNeeded();
  await expect(
    figure.getByRole("button", { name: "Next version" }),
  ).toBeEnabled();
  const image = figure.getByRole("img");
  const box = (await image.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const date = figure.locator("time");
  // Chromium scales injected wheel deltas down by the emulated device scale.
  const delta = 25 * (await page.evaluate(() => devicePixelRatio));
  await page.mouse.wheel(delta, 0);
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T18:20/);
  await page.mouse.wheel(-delta, 0);
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T15:35/);
  expect(
    await image.evaluate((node) =>
      [
        { deltaX: 2, deltaY: 120 },
        { deltaX: 120, ctrlKey: true },
        { deltaX: 120 },
      ].map((event) =>
        node.dispatchEvent(
          new WheelEvent("wheel", {
            ...event,
            bubbles: true,
            cancelable: true,
          }),
        ),
      ),
    ),
  ).toEqual([true, true, false]);
});

test("rapid trackpad flicks each advance one version before the previous snap finishes", async ({
  page,
}) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/write-ups/bur1alrites");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  await figure.scrollIntoViewIfNeeded();
  await figure.getByRole("button", { name: "Pause" }).click();
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 100),
  );
  const frame = figure.locator("div").first();
  const date = figure.locator("time");
  const flicks = async (deltas: number[]) => {
    await frame.evaluate((element, fractions) => {
      for (const fraction of fractions) {
        element.dispatchEvent(
          new WheelEvent("wheel", {
            deltaX: fraction * element.clientWidth,
            cancelable: true,
            bubbles: true,
          }),
        );
      }
    }, deltas);
  };

  await flicks([0.07, 0.15, 0.09, 0.02, 0.08, 0.03, 0.01, 0.08, 0.04, 0.01]);
  await page.clock.runFor(180);
  await expect(date).toHaveAttribute("datetime", /^2026-09-17T23:55/);

  await flicks([-0.08]);
  await page.clock.runFor(65);
  await flicks([-0.08]);
  await page.clock.runFor(65);
  await flicks([-0.08, 0.08]);
  await page.clock.runFor(180);
  await expect(date).toHaveAttribute("datetime", /^2026-08-27T18:20/);
  await expect(figure.getByRole("img")).toHaveAttribute("src", /reel\.webp$/);
});

test("leaving during an automatic wipe stops it until the history returns", async ({
  page,
}) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/write-ups/bur1alrites");
  const figure = page.getByRole("figure", { name: "Homepage evolution" });
  const image = await pauseWithImageInView(figure);
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 100),
  );
  const date = figure.locator("time");
  const initial = await date.getAttribute("datetime");
  const clip = () =>
    image.evaluate((node) => node.parentElement!.style.clipPath);
  const startingClip = await clip();
  await figure
    .getByRole("button", { name: "Play" })
    .evaluate((button: HTMLButtonElement) => button.click());
  await page.clock.runFor(2700);
  expect(await clip()).not.toBe(startingClip);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect(figure).not.toBeInViewport();
  await page.clock.runFor(100);
  const frozen = await clip();
  await page.clock.runFor(2200);
  expect(await clip()).toBe(frozen);
  expect(await date.getAttribute("datetime")).toBe(initial);
  await image.evaluate((node) =>
    node.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  await expect(image).toBeInViewport({ ratio: 0.5 });
  await page.clock.runFor(2700);
  expect(await clip()).not.toBe(frozen);
  // Explicit Pause lets the visible wipe finish and prevents the next one.
  await figure
    .getByRole("button", { name: "Pause" })
    .evaluate((button: HTMLButtonElement) => button.click());
  await page.clock.runFor(1500);
  const next = await date.getAttribute("datetime");
  expect(next).not.toBe(initial);
  await page.clock.runFor(4200);
  expect(await date.getAttribute("datetime")).toBe(next);
});
