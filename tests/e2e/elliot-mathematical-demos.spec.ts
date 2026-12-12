import { expect, test, type Page } from "@playwright/test";

const figure = (page: Page, kind: "vectors" | "clustering") =>
  page.getByRole("figure", {
    name:
      kind === "vectors"
        ? "From photograph to five colour vectors"
        : "From palettes to colour neighbourhoods",
    exact: true,
  });
test.beforeEach(async ({ context }) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
});

for (const kind of ["vectors", "clustering"] as const) {
  test(`${kind}: native mathematical stages, mobile geometry and theme changes`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (info.project.name === "mobile")
      await page.setViewportSize({ width: 320, height: 844 });
    await page.goto("/write-ups/elliot-mairet");
    const demo = figure(page, kind);
    await demo.scrollIntoViewIfNeeded();
    const scene = demo.locator("[data-elliot-demo]");
    const slider = demo.getByRole("slider");
    await expect(slider).toBeEnabled({ timeout: 45000 });
    await expect(scene).toHaveAttribute("data-renderer", "manim-web");
    await expect(demo.locator("[data-elliot-native] canvas")).toHaveCount(1);
    const stages =
      kind === "vectors"
        ? ["sample", "candidates", "space", "select", "assign", "palette"]
        : ["palettes", "compare", "group", "area", "place", "finish"];
    await slider.press("Home");
    for (const stage of stages) {
      await expect(scene).toHaveAttribute("data-phase", stage);
      if (kind === "vectors" && stage === "sample") {
        await expect(demo.locator("[data-candidate-strip]")).toBeHidden();
        await expect(demo.locator("[data-vector-palette]")).toBeHidden();
        await expect(demo.locator("[data-source-pixel]")).toBeVisible();
        await expect(demo.locator("[data-pixel-mosaic]")).toHaveCount(0);
        await expect(demo.locator("[data-pixel-connector]")).toBeVisible();
        await expect(
          demo.locator("[data-pixel-connector] path").last(),
        ).toHaveCSS("stroke-width", "1px");
        await expect(demo.locator("[data-focus-hex]")).toHaveAttribute(
          "data-focus-hex",
          "#cea01e",
        );
        await expect(demo.locator("[data-demo-title]:visible")).toHaveText(
          "Start with the photograph’s pixels",
        );
        await expect(
          demo.locator("[data-math-step]").nth(1).locator("[data-math-input]"),
        ).toHaveCSS("visibility", "hidden");
        await demo.locator("[data-elliot-plot]").screenshot({
          path: info.outputPath("vectors-sample-plot.png"),
        });
      }
      if (kind === "vectors" && stage === "candidates") {
        await expect(demo.locator("[data-pixel-intro]").first()).toBeHidden();
        await expect(demo.locator("[data-candidate-strip]")).toBeVisible();
        await expect(demo.locator("[data-candidate-strip]")).toContainText(
          "64 candidate colours",
        );
        await expect(demo.locator("[data-candidate-strip]")).toContainText(
          "Not the final palette.",
        );
        await expect(demo.locator("[data-candidate-hex]")).toHaveCount(64);
        await expect(demo.locator("[data-highlighted='true']")).toHaveAttribute(
          "data-candidate-hex",
          "#cea01e",
        );
        await expect(demo.locator("[data-vector-palette]")).toBeHidden();
      }
      if (kind === "vectors" && stage === "space") {
        await expect(demo.locator("[data-vector-palette]")).toBeHidden();
        await expect(demo.locator("[data-candidate-strip]")).toBeHidden();
        await expect(
          demo.locator("[data-math-step]").nth(2).locator("[data-math-input]"),
        ).toContainText("206");
      }
      if (stage === "select")
        await expect(demo.locator("[data-elliot-plot]")).toHaveAttribute(
          "data-selected-count",
          "5",
        );
      if (stage === "area")
        await expect(
          demo.locator("[data-demo-explanation]:visible"),
        ).toContainText("exceeds");
      expect(
        await demo.evaluate(
          (node) =>
            node.scrollWidth <= node.clientWidth &&
            document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await expect(demo.locator(".katex-error")).toHaveCount(0);
      await demo.screenshot({ path: info.outputPath(`${kind}-${stage}.png`) });
      if (stage !== stages.at(-1)) await slider.press("ArrowRight");
    }
    const labels = await demo
      .locator("[data-animation-stage] + span")
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const rect = node.getBoundingClientRect();
          return { left: rect.left, right: rect.right };
        }),
      );
    for (let i = 1; i < labels.length; i++)
      expect(labels[i].left - labels[i - 1].right).toBeGreaterThanOrEqual(4);
    if (kind === "clustering") {
      await expect(demo.locator("img")).toHaveCount(9);
      const sizes = await demo.locator("img").evaluateAll((nodes) =>
        nodes.map((image) => ({
          rendered:
            image.getBoundingClientRect().width /
            image.getBoundingClientRect().height,
          intrinsic:
            Number(image.getAttribute("width")) /
            Number(image.getAttribute("height")),
        })),
      );
      sizes.forEach((size) =>
        expect(size.rendered).toBeCloseTo(size.intrinsic, 2),
      );
    }
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await demo.screenshot({ path: info.outputPath(`${kind}-dark.png`) });
    if (kind === "vectors") {
      await slider.press("Home");
      for (const stage of ["sample", "candidates", "space"]) {
        await expect(scene).toHaveAttribute("data-phase", stage);
        await demo.screenshot({
          path: info.outputPath(`vectors-${stage}-dark.png`),
        });
        await slider.press("ArrowRight");
      }
      await slider.press("End");
    }
    await page.setViewportSize({ width: 768, height: 900 });
    await expect(scene).toHaveAttribute("data-phase", stages.at(-1)!);
    await page
      .getByRole("link", { name: "Back to projects", exact: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/#project-elliotmairet$/);
    await page.goBack();
    await expect(figure(page, kind)).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("preserves the existing animation and readable no-JavaScript endpoints", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.route("https://**/*", (route) => route.abort());
  const page = await context.newPage();
  await page.goto("/write-ups/elliot-mairet");
  await expect(
    page.getByRole("figure", {
      name: "5-swatch MMCQ extraction from Elliot Mairet’s photograph",
      exact: true,
    }),
  ).toHaveCount(1);
  const vectors = figure(page, "vectors");
  const cluster = figure(page, "clustering");
  await expect(vectors.locator("[data-demo-title]:visible")).toHaveText(
    "Five vectors, each with a population weight",
  );
  await expect(cluster.locator("img")).toHaveCount(9);
  await vectors
    .getByText("Recorded values and calculations", { exact: true })
    .click();
  await expect(vectors.getByRole("table")).toContainText("#cea01e");
  await expect(vectors.getByRole("table")).toContainText("22.64%");
  await cluster
    .getByText("Recorded values and calculations", { exact: true })
    .click();
  await expect(cluster).toContainText("0 disconnected patches");
  await context.close();
});

test("WebGL denial and unavailable images preserve recorded calculations", async ({
  page,
}) => {
  await page.addInitScript(`
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type.includes("webgl") ? null : original.call(this, type, ...args);
    };
  `);
  await page.goto("/write-ups/elliot-mairet");
  const vectors = figure(page, "vectors");
  await vectors.scrollIntoViewIfNeeded();
  await expect(vectors.getByRole("status")).toContainText(
    "Playback is unavailable",
    { timeout: 45000 },
  );
  await expect(vectors.getByRole("slider")).toBeDisabled();
  await expect(vectors.locator("[data-demo-title]:visible")).toHaveText(
    "Five vectors, each with a population weight",
  );
  await expect(vectors.locator("[data-vector-fallback]")).toHaveCSS(
    "opacity",
    "1",
  );
  await page.route("**/mathematical-examples/v1/*.webp", (route) =>
    route.abort(),
  );
  await page.reload();
  const cluster = figure(page, "clustering");
  await cluster.scrollIntoViewIfNeeded();
  await expect(cluster.getByRole("status")).toContainText(
    "Playback is unavailable",
    { timeout: 45000 },
  );
  await expect(cluster.locator("[data-demo-title]:visible")).toHaveText(
    "Distribute neutrals, then repair",
  );
});

test("real playback carries a value before its result and supports interrupted seeks", async ({
  page,
}, info) => {
  test.setTimeout(90000);
  await page.goto("/write-ups/elliot-mairet");
  const demo = figure(page, "vectors");
  await demo.scrollIntoViewIfNeeded();
  const slider = demo.getByRole("slider");
  await expect(slider).toBeEnabled({ timeout: 45000 });
  await demo
    .locator("[data-animation-player]")
    .evaluate((player) =>
      player.scrollIntoView({ block: "center", behavior: "instant" }),
    );
  const node = await demo.locator("[data-elliot-demo]").elementHandle();
  for (const [target, filename] of [
    [0.08, "original-photograph"],
    [0.7, "revealing-pixels"],
    [1.12, "retiring-pixels"],
    [1.75, "revealing-candidates"],
    [2.2, "carrying-vector-input"],
  ] as const) {
    const capture = page.waitForFunction(
      ({ element, target }) => {
        const player = element!.closest<HTMLElement>(
          "[data-animation-player]",
        )!;
        if (player.dataset.captureTarget !== String(target)) {
          player.dataset.captureTarget = String(target);
          player.scrollIntoView({ block: "center", behavior: "instant" });
          player
            .querySelector<HTMLButtonElement>(
              'button[aria-label="Play animation"]',
            )
            ?.click();
        }
        if (player.dataset.resetting === "true") return false;
        const pose = Number(element!.getAttribute("data-pose"));
        const upper = target === 1.12 ? 1.24 : target + 0.2;
        if (pose < target || pose >= upper) return false;
        const pause = player.querySelector<HTMLButtonElement>(
          'button[aria-label="Pause animation"]',
        );
        if (!pause || pause.disabled) return false;
        pause.click();
        return {
          pose,
          carry: Number(element!.getAttribute("data-carry")),
          result: Number(element!.getAttribute("data-result-opacity")),
        };
      },
      { element: node, target },
      { polling: "raf", timeout: 30000 },
    );
    if (target === 0.08)
      await page.emulateMedia({ reducedMotion: "no-preference" });
    const captured = await capture;
    const state = await captured.jsonValue();
    if (!state) throw new Error(`The ${filename} frame was not captured`);
    if (target === 1.12) {
      await expect(demo.locator("[data-candidate-strip]")).toBeHidden();
      expect(
        await demo
          .locator("img")
          .first()
          .evaluate((image) => image.style.width),
      ).toBe("88%");
    }
    if (target === 1.75) {
      await expect(demo.locator("[data-pixel-intro]").first()).toBeHidden();
      await expect(demo.locator("[data-candidate-strip]")).toBeVisible();
    }
    if (target === 2.2) {
      expect(state.carry).toBeLessThan(1);
      expect(state.result).toBe(0);
      await expect(demo.locator("[data-math-carry]")).toContainText("206");
    }
    await info.attach(`${filename}-pose`, {
      body: JSON.stringify(state),
      contentType: "application/json",
    });
    await demo.screenshot({ path: info.outputPath(`${filename}.png`) });
  }
  await slider.press("End");
  await slider.press("Home");
  await slider.press("End");
  await expect(demo.locator("[data-elliot-demo]")).toHaveAttribute(
    "data-phase",
    "palette",
  );
  await expect(demo.locator("[data-elliot-demo]")).toHaveAttribute(
    "data-carry",
    "1",
  );
});

test("tablet widths retain the numerical answer and accessible photograph identifiers", async ({
  page,
}, info) => {
  for (const width of [480, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/write-ups/elliot-mairet");
    const demo = figure(page, "clustering");
    await demo.scrollIntoViewIfNeeded();
    const slider = demo.getByRole("slider");
    await expect(slider).toBeEnabled({ timeout: 45000 });
    await slider.press("Home");
    await slider.press("ArrowRight");
    const visible = await demo.evaluate((node) => {
      const area = node
        .querySelector("[data-calculation]")!
        .getBoundingClientRect();
      const answer = node
        .querySelectorAll("[data-math-output]")[1]
        .getBoundingClientRect();
      return (
        answer.top >= area.top &&
        answer.bottom <= area.bottom &&
        answer.right <= area.right
      );
    });
    expect(visible).toBe(true);
    await expect(demo.getByRole("img", { name: /^E\. / })).toHaveCount(1);
    await expect(demo.getByRole("img", { name: /^D\. / })).toHaveCount(1);
    await demo.screenshot({ path: info.outputPath(`comparison-${width}.png`) });
  }
});
