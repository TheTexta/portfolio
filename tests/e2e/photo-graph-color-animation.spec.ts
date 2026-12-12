import { expect, test } from "@playwright/test";

const name = "From photograph to colour difference";

test("records the actual averaging and carried-result motion, not just settled stages", async ({
  page,
  context,
}, info) => {
  // Prepare the renderer without consuming the sequence during cold startup.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  await page.goto("/write-ups/photo-graph");
  const figure = page.getByRole("figure", { name, exact: true });
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.getByRole("slider")).toBeEnabled({ timeout: 45000 });
  const scene = figure.locator("[data-color-transform-scene]");
  const node = await scene.elementHandle();
  for (const [field, target] of [
    ["average", 0.15],
    ["average", 0.5],
    ["average", 0.85],
    ["lab", 0.15],
    ["lab", 0.5],
    ["lab", 0.85],
  ] as const) {
    const captured = page.waitForFunction(
      ({ node, field, target }) => {
        const player = node!.closest<HTMLElement>("[data-animation-player]")!;
        const capture = `${field}/${target}`;
        if (player.dataset.captureTarget !== capture) {
          player.dataset.captureTarget = capture;
          player.scrollIntoView({ block: "center" });
          player
            .querySelector<HTMLButtonElement>(
              'button[aria-label="Play animation"]',
            )
            ?.click();
        }
        if (player.dataset.resetting === "true") return false;
        const pose = JSON.parse(node!.getAttribute("data-pose")!);
        if (pose[field] < target || pose[field] >= 1) return false;
        const pause = player.querySelector<HTMLButtonElement>(
          'button[aria-label="Pause animation"]',
        );
        if (!pause || pause.disabled) return false;
        // Pause in the observed frame, before a protocol round trip or capture.
        pause.click();
        return true;
      },
      { node, field, target },
      { polling: "raf", timeout: 10000 },
    );
    if (field === "average" && target === 0.15)
      await page.emulateMedia({ reducedMotion: "no-preference" });
    await captured;
    await expect(
      figure.getByRole("button", { name: "Play animation" }),
    ).toBeAttached();
    if (field === "lab") {
      const pose = JSON.parse((await scene.getAttribute("data-pose"))!);
      const equation = figure.locator("[data-manim-equations]");
      await expect(figure.locator("[data-carried-result]")).toHaveText(
        "[22.65, 37.29, 140.41]",
      );
      expect(
        Number(await equation.getAttribute("data-carry-progress")),
      ).toBeCloseTo(Math.min(1, pose.lab / 0.4), 8);
      expect(
        Number(await equation.getAttribute("data-result-opacity")),
      ).toBeCloseTo(Math.max(0, (pose.lab - 0.55) / 0.45), 8);
    }
    await figure.screenshot({
      path: info.outputPath(`${field}-${target}.png`),
    });
  }
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`colour transformation has exact stage readouts and continuous seeking (${reducedMotion})`, async ({
    page,
    context,
  }, info) => {
    if (info.project.name === "mobile" && reducedMotion === "no-preference")
      await page.setViewportSize({ width: 320, height: 844 });
    await page.emulateMedia({
      reducedMotion,
      colorScheme: reducedMotion === "reduce" ? "dark" : "light",
    });
    await context.route("https://**/*", (route) => route.abort());
    await context.route("**/api/photo-graph/graph", (route) =>
      route.fulfill({ json: { nodes: [], links: [] } }),
    );
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/write-ups/photo-graph");
    const figure = page.getByRole("figure", { name, exact: true });
    await figure.scrollIntoViewIfNeeded();
    const player = figure.locator("[data-animation-player]");
    const scene = figure.locator("[data-color-transform-scene]");
    const range = figure.getByRole("slider", {
      name: "Colour transformation timeline",
    });
    await expect(range).toBeEnabled({ timeout: 45000 });
    await expect(scene).toHaveAttribute("data-renderer", "manim-web");
    await page.evaluate(() => document.fonts.ready);
    const equationArea = figure.locator("[data-equation-area]");
    const equationHeight = await equationArea.evaluate(
      (node) => node.getBoundingClientRect().height,
    );
    const assertEquationHeight = async () =>
      expect(
        await equationArea.evaluate(
          (node) => node.getBoundingClientRect().height,
        ),
      ).toBe(equationHeight);
    if (reducedMotion === "no-preference") {
      await range.hover();
      await figure.getByRole("button", { name: "Pause animation" }).click();
    } else {
      await expect(player).toHaveAttribute("data-time", "16000");
      await expect(
        figure.getByRole("button", {
          name: "Autoplay disabled for reduced motion",
        }),
      ).toBeDisabled();
    }
    await range.press("Home");
    await expect(player).toHaveAttribute("data-time", "0");
    await expect(scene).toHaveAttribute("data-representation", "rgb");
    await expect(figure.locator("[data-vector-value]")).toHaveText([
      "22.65",
      "37.29",
      "140.41",
    ]);
    await assertEquationHeight();
    await figure.screenshot({
      path: info.outputPath(`average-${reducedMotion}.png`),
    });
    await range.press("ArrowRight");
    await expect(player).toHaveAttribute("data-time", "3500");
    await expect(scene.locator("[data-manim-plot]")).toHaveCSS("opacity", "1");
    await assertEquationHeight();
    await figure.screenshot({
      path: info.outputPath(`rgb-${reducedMotion}.png`),
    });
    await range.press("ArrowRight");
    await expect(player).toHaveAttribute("data-time", "5700");
    await expect(scene).toHaveAttribute("data-representation", "lab");
    await expect(figure.locator("[data-vector-value]")).toHaveText([
      "21.67",
      "34.24",
      "-58.04",
    ]);
    await assertEquationHeight();
    await figure.screenshot({
      path: info.outputPath(`lab-${reducedMotion}.png`),
    });
    await range.press("ArrowRight");
    await expect(player).toHaveAttribute("data-time", "8900");
    await expect(scene).toHaveAttribute("data-representation", "adjusted");
    await expect(figure.locator("[data-operation]")).toHaveAttribute(
      "data-state",
      "adjusted",
    );
    await expect(
      figure.locator("[data-operation-state='adjusted'] [data-tex]").first(),
    ).toHaveAttribute("data-tex", "G=0.002087");
    expect(
      await figure
        .locator("[data-vector-symbol]")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("data-tex")),
        ),
    ).toEqual(["L^*", "C'", "h'"]);
    await expect(figure.locator("[data-equation-step='3'] math")).toHaveCount(
      7,
    );
    await expect(figure.locator(".katex-error")).toHaveCount(0);
    await assertEquationHeight();
    await figure.screenshot({
      path: info.outputPath(`adjusted-${reducedMotion}.png`),
    });
    await range.press("End");
    await expect(player).toHaveAttribute("data-time", "12500");
    await expect(scene).toHaveAttribute("data-representation", "difference");
    await expect(figure.locator("[data-transform-score]")).toContainText(
      "15.467",
    );
    await expect(
      figure.locator("[data-equation-step='5'] [data-output] [data-tex]"),
    ).toHaveAttribute("data-tex", "15.467");
    await expect(figure.locator("[data-manim-equations]")).toHaveAttribute(
      "data-result-opacity",
      "1",
    );
    expect(
      await figure
        .locator("[data-equation-step]")
        .evaluateAll((rows) =>
          rows.every((row) => getComputedStyle(row).opacity === "1"),
        ),
    ).toBe(true);
    await expect(scene.locator("[data-axis-scale]")).toHaveText(
      "Lab · 60 units / axis",
    );
    expect(
      await figure
        .locator("[data-vector-symbol]")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("data-tex")),
        ),
    ).toEqual(["x_L", "x_C", "x_H"]);
    await assertEquationHeight();
    const layout = await equationArea.evaluate((node) => {
      const area = node.getBoundingClientRect();
      const rows = Array.from(
        node.querySelectorAll<HTMLElement>(
          "[data-equation-track] [data-equation-step]",
        ),
        (row) => row.getBoundingClientRect(),
      );
      return {
        height: area.height,
        requiredHeight: Math.ceil(
          Math.max(
            ...rows.map((row) => row.height),
            rows.at(-2)!.height + rows.at(-1)!.height,
          ),
        ),
        finalTop: rows.at(-2)!.top - area.top,
        finalBottom: rows.at(-1)!.bottom - area.top,
        rows: rows.map((row) => ({
          top: row.top - area.top,
          height: row.height,
          width: row.width,
        })),
        inlineHeight: (node as HTMLElement).style.height,
      };
    });
    await info.attach("equation-layout", {
      body: JSON.stringify(layout, null, 2),
      contentType: "application/json",
    });
    expect(layout.height).toBe(layout.requiredHeight);
    expect(layout.finalTop).toBeCloseTo(0, 1);
    expect(layout.finalBottom).toBeLessThanOrEqual(layout.height);
    await figure.screenshot({
      path: info.outputPath(`difference-${reducedMotion}.png`),
    });
    expect(
      await figure.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    await expect(figure.locator("[data-manim-plot] canvas")).toHaveCount(1);
    await expect(figure.locator("[data-manim-equations] canvas")).toHaveCount(
      1,
    );
    if (reducedMotion === "reduce") {
      await page.emulateMedia({
        reducedMotion: "reduce",
        colorScheme: "light",
      });
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      await expect(player).toHaveAttribute("data-time", "12500");
      await figure.screenshot({
        path: info.outputPath("difference-theme-switched.png"),
      });
    }
    expect(errors).toEqual([]);
  });
}

test("colour transformation loops, pauses offscreen and retains a user pause", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  await page.goto("/write-ups/photo-graph");
  const figure = page.getByRole("figure", { name, exact: true });
  await figure.scrollIntoViewIfNeeded();
  const player = figure.locator("[data-animation-player]");
  await expect(figure.getByRole("slider")).toBeEnabled({ timeout: 45000 });
  await player.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await expect
    .poll(async () => Number(await player.getAttribute("data-cycle")), {
      timeout: 22000,
    })
    .toBeGreaterThanOrEqual(1);
  await figure.getByRole("slider").hover();
  await figure.getByRole("button", { name: "Pause animation" }).click();
  const time = await player.getAttribute("data-time");
  await page.evaluate(() => scrollTo(0, 0));
  await figure.scrollIntoViewIfNeeded();
  await expect(
    figure.getByRole("button", { name: "Play animation" }),
  ).toBeAttached();
  expect(await player.getAttribute("data-time")).toBe(time);
});

test("a failed analysis image leaves recorded values readable and playback disabled", async ({
  page,
  context,
}) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/analysis/112.png", (route) => route.abort());
  await page.goto("/write-ups/photo-graph");
  const figure = page.getByRole("figure", { name, exact: true });
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.getByRole("status")).toContainText(
    "recorded vector and pair score remain available",
  );
  await expect(figure.getByRole("slider")).toBeDisabled();
  await expect(figure.locator("[data-transform-score]")).toContainText(
    "15.467",
  );
  await figure.getByText("Read the recorded values").click();
  await expect(figure.locator("details [data-tex]").first()).toHaveAttribute(
    "data-tex",
    String.raw`\left[22.65,\,37.29,\,140.41\right]`,
  );
});

test("unavailable WebGL preserves the original, final score and HTML equations", async ({
  page,
  context,
}) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, id: string, ...args: unknown[]) {
        return id === "webgl" || id === "webgl2"
          ? null
          : Reflect.apply(original, this, [id, ...args]);
      },
    });
  });
  await page.goto("/write-ups/photo-graph");
  const figure = page.getByRole("figure", { name, exact: true });
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.getByRole("status")).toContainText(
    "interactive renderer could not start",
    { timeout: 45000 },
  );
  await expect(figure.getByRole("slider")).toBeDisabled();
  await expect(figure.locator("[data-transform-score]")).toBeVisible();
  await expect(figure.locator("[data-transform-score]")).toContainText(
    "15.467",
  );
  await expect(
    figure.locator("[data-equation-step='5'] [data-output]"),
  ).toBeVisible();
  await expect(figure.locator("img").first()).toHaveCSS("opacity", "1");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the original and recorded transformation remain available", async ({
    page,
    context,
  }) => {
    await context.route("https://**/*", (route) => route.abort());
    await page.goto("/write-ups/photo-graph");
    const figure = page.getByRole("figure", { name, exact: true });
    await expect(figure.locator("img").first()).toBeVisible();
    await expect(figure.getByRole("slider")).toBeDisabled();
    await figure.getByText("Read the recorded values").click();
    await expect(figure.locator("details [data-tex]").nth(1)).toHaveAttribute(
      "data-tex",
      String.raw`\left[21.67,\,34.24,\,-58.04\right]`,
    );
    await expect(figure.locator("details math")).toHaveCount(6);
    await expect(figure.locator("[data-transform-score]")).toContainText(
      "15.467",
    );
  });
});
