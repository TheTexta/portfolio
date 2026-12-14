import { expect, test } from "@playwright/test";
import { leavePlayer } from "./fixtures/playback";
import recording from "../../public/projects/elliot-mairet/palette-extraction/mmcq-v1/recording.json";

const figureName = `${recording.palette.length}-swatch MMCQ extraction from Elliot Mairet’s photograph`;

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`Elliot's current MMCQ illustration loops and snaps to three explanatory stages (${reducedMotion})`, async ({
    page,
    context,
  }, info) => {
    if (reducedMotion === "no-preference") await page.clock.install();
    await page.emulateMedia({
      reducedMotion,
      colorScheme: reducedMotion === "reduce" ? "dark" : "light",
    });
    await context.route("https://**/*", (route) => route.abort());
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/write-ups/elliot-mairet");
    const figure = page.getByRole("figure", {
      name: figureName,
    });
    const player = figure.locator("[data-animation-player]");
    const scene = figure.locator("[data-palette-scene]");
    const range = figure.getByRole("slider", {
      name: "Colour extraction timeline",
    });
    if (reducedMotion === "no-preference") {
      // Freeze before the lazy image enters view, so hydration and image
      // decoding cannot consume the start of autoplay on a busy runner.
      await expect(player).toHaveAttribute("data-time", "0");
      await expect(player).not.toBeInViewport({ ratio: 0.5 });
      await page.clock.pauseAt(
        new Date((await page.evaluate(() => Date.now())) + 1000),
      );
    }
    await figure.scrollIntoViewIfNeeded();
    await expect(range).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    await leavePlayer(player);
    // Centre the entire capture, including the caption, so each screenshot
    // leaves the photograph in the same viewport coordinates.
    await figure.evaluate((node) =>
      node.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await expect(player).toBeInViewport({ ratio: 0.5 });
    const photograph = figure.locator("img");
    const sourceBox = await photograph.boundingBox();
    if (reducedMotion === "no-preference") {
      // Drive the player's own animation frames, without seeking. A real
      // runner stall can otherwise skip every frame inside the 450 ms reset.
      let elapsed = 0;
      const advanceTo = async (time: number) => {
        await page.clock.fastForward(time - elapsed);
        elapsed = time;
      };
      await expect(player).toHaveAttribute("data-time", "0");
      await advanceTo(32);
      await expect(player).toHaveAttribute("data-time", "32");
      await advanceTo(2400);
      await expect(player).toHaveAttribute("data-stage", "group");
      await advanceTo(4800);
      await expect(player).toHaveAttribute("data-stage", "palette");
      await advanceTo(5600);
      await expect(player).toHaveAttribute("data-stage", "palette");
      await expect(scene).toHaveAttribute("data-palette-progress", "1");
      await advanceTo(7520);
      await expect(player).toHaveAttribute("data-resetting", "true");
      await advanceTo(7744);
      await expect(player).toHaveAttribute("data-resetting", "true");
      const progress = Number(
        await player.getAttribute("data-transition-progress"),
      );
      expect(progress).toBeGreaterThan(0);
      expect(progress).toBeLessThan(1);
      const cycle = async () =>
        Number((await player.getAttribute("data-cycle")) ?? NaN);
      const reset = await cycle();
      expect(reset).toBeGreaterThanOrEqual(0);
      await advanceTo(8000);
      expect(await cycle()).toBe(reset + 1);
      await expect(player).toHaveAttribute("data-time", "0");
      await page.clock.resume();
      await range.hover();
      await figure.getByRole("button", { name: "Pause animation" }).click();
    }
    await expect(range).toBeEnabled();
    expect(
      await photograph.evaluate(
        (image) => new URL((image as HTMLImageElement).src).pathname,
      ),
    ).toBe(recording.photograph.asset);
    expect(
      await photograph.evaluate(
        (image) =>
          new URL((image as HTMLImageElement).src).origin === location.origin,
      ),
    ).toBe(true);
    await expect(
      figure.getByRole("list", {
        name: "Extracted palette, in production selection order",
      }),
    ).toBeAttached();
    await expect(figure.locator("ol > li")).toHaveCount(
      recording.palette.length,
    );
    await expect(figure.locator("figcaption")).toContainText(
      "not solver steps or measured latency",
    );
    await expect(figure.locator("iframe")).toHaveCount(0);

    if (reducedMotion === "reduce") {
      await expect(player).toHaveAttribute("data-time", "7500");
      await expect(scene).toHaveAttribute("data-palette-progress", "1");
      await expect(
        figure.getByRole("button", {
          name: "Autoplay disabled for reduced motion",
        }),
      ).toBeDisabled();
    }

    await range.press("Home");
    await expect(player).toHaveAttribute("data-time", "0");
    await expect(scene).toHaveAttribute("data-sample-progress", "1");
    await expect(scene).toHaveAttribute("data-group-progress", "0");
    await expect(range).toHaveValue("0");
    const uncoveredPixels = await figure.locator("canvas").evaluate((node) => {
      const canvas = node as HTMLCanvasElement;
      const bounds = canvas.getBoundingClientRect();
      const photo = canvas
        .parentElement!.querySelector("img")!
        .getBoundingClientRect();
      const scaleX = canvas.width / bounds.width;
      const scaleY = canvas.height / bounds.height;
      const left = Math.ceil((photo.left - bounds.left) * scaleX);
      const top = Math.ceil((photo.top - bounds.top) * scaleY);
      const right = Math.floor((photo.right - bounds.left) * scaleX);
      const bottom = Math.floor((photo.bottom - bounds.top) * scaleY);
      const { data } = canvas
        .getContext("2d")!
        .getImageData(left, top, right - left, bottom - top);
      let gaps = 0;
      for (let index = 3; index < data.length; index += 4) {
        if (data[index] !== 255) gaps++;
      }
      return gaps;
    });
    expect(
      uncoveredPixels,
      "the sampling mosaic must completely cover the photograph",
    ).toBe(0);
    const sample = await figure
      .locator("canvas")
      .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
    await figure.screenshot({
      path: info.outputPath(`sample-${reducedMotion}.png`),
    });

    const box = (await range.boundingBox())!;
    await range.click({ position: { x: box.width * 0.3, y: box.height / 2 } });
    await expect(player).toHaveAttribute("data-time", "2000");
    await expect(scene).toHaveAttribute("data-group-progress", "1");
    await expect(scene).toHaveAttribute("data-palette-progress", "0");
    await expect(range).toHaveValue("1");
    const grouped = await figure
      .locator("canvas")
      .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
    expect(grouped).not.toBe(sample);
    await figure.screenshot({
      path: info.outputPath(`group-${reducedMotion}.png`),
    });

    await range.press("End");
    await expect(player).toHaveAttribute("data-time", "4500");
    await expect(scene).toHaveAttribute("data-palette-progress", "1");
    await expect(range).toHaveValue("2");
    expect(await photograph.boundingBox()).toEqual(sourceBox);
    await expect(figure.locator("ol")).toHaveCSS("opacity", "1");
    await expect(figure.locator("ol")).toHaveCSS("padding-inline-start", "0px");
    await expect(figure.locator("ol")).toHaveCSS("list-style-type", "none");
    expect(
      await figure
        .locator("li")
        .evaluateAll(
          (swatches) =>
            new Set(swatches.map((node) => node.getBoundingClientRect().top))
              .size,
        ),
    ).toBe(1);
    expect(await figure.locator("li").allTextContents()).toEqual(
      recording.palette.map(({ hex }) => hex),
    );
    await figure.screenshot({
      path: info.outputPath(`palette-${reducedMotion}.png`),
    });
    expect(
      await figure.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("late resize callbacks are harmless after leaving the extraction", async ({
  page,
  context,
  isMobile,
}) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  await page.addInitScript(() => {
    const NativeResizeObserver = window.ResizeObserver;
    const pending: (() => boolean)[] = [];
    Object.assign(window, {
      replayPaletteResizes: () => pending.map((callback) => callback()),
    });
    window.ResizeObserver = class extends NativeResizeObserver {
      private readonly replay: () => void;
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        this.replay = () => callback([], this);
      }
      observe(target: Element, options?: ResizeObserverOptions) {
        if (target.matches("[data-palette-scene]")) {
          const canvas = target.querySelector("canvas")!;
          // Retain a delivery even after disconnect, as if it was already queued.
          pending.push(() => {
            const { width, height } = canvas;
            this.replay();
            return canvas.width === width && canvas.height === height;
          });
        }
        super.observe(target, options);
      }
    };
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/write-ups/elliot-mairet");
  const figure = page.getByRole("figure", {
    name: figureName,
  });
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.getByRole("slider")).toBeEnabled();
  await expect(figure.locator("[data-palette-scene]")).toHaveAttribute(
    "data-palette-progress",
    "1",
  );
  const index = page.getByRole("link", { name: "Index", exact: true });
  if (isMobile) {
    // The article header scrolls away on mobile, but keyboard focus reveals it.
    await page.keyboard.press("Tab");
    await index.focus();
    await expect(index).toBeFocused();
    await expect(index).toBeInViewport();
    await index.press("Enter");
  } else {
    await index.click();
  }
  await expect(page).toHaveURL("/#projects");
  await expect(figure).toHaveCount(0);
  const unchanged = await page.evaluate(() =>
    (
      window as typeof window & {
        replayPaletteResizes: () => boolean[];
      }
    ).replayPaletteResizes(),
  );
  expect(unchanged.length).toBeGreaterThan(0);
  expect(unchanged.every(Boolean)).toBe(true);

  await page.goBack();
  await figure.scrollIntoViewIfNeeded();
  const range = figure.getByRole("slider");
  await expect(range).toBeEnabled();
  await range.press("Home");
  await expect(figure.locator("ol")).toHaveCSS("opacity", "0");
  await range.press("End");
  await expect(figure.locator("ol")).toHaveCSS("opacity", "1");
  expect(errors).toEqual([]);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the photograph and real palette remain meaningful", async ({
    page,
    context,
  }, info) => {
    await context.route("https://**/*", (route) => route.abort());
    await page.goto("/write-ups/elliot-mairet");
    const figure = page.getByRole("figure", {
      name: figureName,
    });
    await figure.scrollIntoViewIfNeeded();
    await expect(figure.locator("img")).toBeVisible();
    await expect(figure.locator("ol")).toHaveCSS("opacity", "1");
    await expect(figure.locator("li")).toHaveCount(recording.palette.length);
    expect(await figure.locator("li").allTextContents()).toEqual(
      recording.palette.map(({ hex }) => hex),
    );
    await expect(figure.getByRole("slider")).toBeDisabled();
    await figure.screenshot({ path: info.outputPath("no-javascript.png") });
  });
});

test("a failed photograph leaves its palette and explanation visible without starting playback", async ({
  page,
  context,
}) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route(`**${recording.photograph.asset}`, (route) =>
    route.abort(),
  );
  await page.goto("/write-ups/elliot-mairet");
  const figure = page.getByRole("figure", {
    name: figureName,
  });
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.getByRole("status")).toContainText(
    "photograph could not load",
  );
  await expect(figure.getByRole("slider")).toBeDisabled();
  await expect(figure.locator("ol")).toHaveCSS("opacity", "1");
  await expect(figure.locator("li")).toHaveCount(recording.palette.length);
});

test("article return navigation makes queued palette resizes inert and remounts playback safely", async ({
  page,
  context,
}) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  await page.addInitScript(() => {
    type Pending = {
      target: Element;
      disconnected: boolean;
      deliver: () => void;
    };
    const pending: Pending[] = [];
    const NativeResizeObserver = window.ResizeObserver;
    // Keep native delivery while mounted, but retain one callback so the test
    // can deterministically deliver already-queued work after route teardown.
    window.ResizeObserver = class extends NativeResizeObserver {
      private tracked?: Pending;
      private readonly deliver: () => void;
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        this.deliver = () => callback([], this);
      }
      observe(target: Element, options?: ResizeObserverOptions) {
        super.observe(target, options);
        if (target.hasAttribute("data-palette-scene") && !this.tracked) {
          this.tracked = {
            target,
            disconnected: false,
            deliver: this.deliver,
          };
          pending.push(this.tracked);
        }
      }
      disconnect() {
        super.disconnect();
        if (this.tracked) this.tracked.disconnected = true;
      }
    };
    Object.assign(window, {
      flushInactivePaletteResizes: () => {
        const inactive = pending.filter(
          ({ target, disconnected }) => disconnected || !target.isConnected,
        );
        inactive.forEach(({ deliver }) => deliver());
        return {
          delivered: inactive.length,
          disconnected: inactive.filter(({ disconnected }) => disconnected)
            .length,
        };
      },
    });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/write-ups/elliot-mairet");
    const figure = page.getByRole("figure", { name: figureName });
    const range = figure.getByRole("slider", {
      name: "Colour extraction timeline",
    });
    await figure.scrollIntoViewIfNeeded();
    await expect(range).toBeEnabled();
    const viewport = page.viewportSize()!;
    await page.setViewportSize({
      ...viewport,
      width: viewport.width - 1,
    });
    await page.getByRole("link", { name: "Index", exact: true }).press("Enter");
    await expect(page).toHaveURL("/#projects");
    await expect(figure).toHaveCount(0);
    const flushed = await page.evaluate(() =>
      (
        window as unknown as {
          flushInactivePaletteResizes: () => {
            delivered: number;
            disconnected: number;
          };
        }
      ).flushInactivePaletteResizes(),
    );
    expect(flushed.delivered).toBeGreaterThan(0);
    expect(flushed.disconnected).toBeGreaterThan(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/write-ups\/elliot-mairet$/);
    await figure.scrollIntoViewIfNeeded();
    await expect(range).toBeEnabled();
    await range.press("End");
    await expect(figure.locator("[data-palette-scene]")).toHaveAttribute(
      "data-palette-progress",
      "1",
    );
    await expect(figure.locator("ol")).toHaveCSS("opacity", "1");
  }
  expect(errors).toEqual([]);
});
