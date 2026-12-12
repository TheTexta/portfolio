import { expect, test, type Page } from "@playwright/test";

const figure = (page: Page) =>
  page.getByRole("figure", {
    name: "From colour difference to graph link",
    exact: true,
  });
test.beforeEach(async ({ context }) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`fixed mathematical stages retain exact rule outcomes (${colorScheme})`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    if (info.project.name === "mobile" && colorScheme === "light")
      await page.setViewportSize({ width: 320, height: 844 });
    await page.goto("/write-ups/photo-graph");
    const demo = figure(page);
    await demo.scrollIntoViewIfNeeded();
    const range = demo.getByRole("slider", {
      name: "Neighbour selection timeline",
    });
    const initialization = await page.waitForFunction(
      () => {
        const node = document.querySelector<HTMLElement>(
          "[data-neighbour-scene]",
        );
        return node?.dataset.renderer
          ? { renderer: node.dataset.renderer }
          : node?.dataset.rendererError
            ? { error: node.dataset.rendererError }
            : null;
      },
      null,
      { timeout: 45000 },
    );
    expect(await initialization.jsonValue()).not.toHaveProperty("error");
    await expect(range).toBeEnabled({ timeout: 45000 });
    await expect(demo.getByRole("slider")).toHaveCount(1);
    const scene = demo.locator("[data-neighbour-scene]");
    await expect(scene).toHaveAttribute("data-renderer", "manim-web");
    await expect(scene).toHaveAttribute("data-rule", "graph");
    await expect(demo.locator("[data-neighbour-native] canvas")).toHaveCount(1);
    await range.press("Home");
    for (const stage of [
      "rank",
      "select",
      "weight",
      "merge",
      "cutoff",
      "graph",
    ]) {
      await expect(scene).toHaveAttribute("data-rule", stage);
      if (stage === "select") {
        await expect(scene).toHaveAttribute("data-outgoing", "3");
        await expect(scene).toHaveAttribute("data-limit", "4");
      }
      if (stage === "rank" || stage === "select") {
        await expect(demo.locator("[data-rule-value]").nth(2)).toHaveCSS(
          "opacity",
          "0",
        );
      }
      if (stage === "rank" && info.project.name === "mobile") {
        const labels = await demo
          .locator("[data-animation-stage] + span")
          .evaluateAll((nodes) =>
            nodes.map((node) => {
              const rect = node.getBoundingClientRect();
              return { left: rect.left, right: rect.right };
            }),
          );
        for (let i = 1; i < labels.length; i++)
          expect(labels[i].left - labels[i - 1].right).toBeGreaterThanOrEqual(
            4,
          );
      }
      if (stage === "weight") {
        await expect(scene).toHaveAttribute("data-carry", "1");
        await expect(scene).toHaveAttribute("data-result-opacity", "1");
      }
      if (stage === "merge") {
        await expect(scene).toHaveAttribute("data-limit", "2");
        await expect(scene).toHaveAttribute("data-outgoing", "2");
        await expect(scene).toHaveAttribute("data-degree", "3");
        await expect(scene).toHaveAttribute("data-harbour-linked", "true");
        await expect(demo.locator("[data-nomination-count]")).toHaveText("2");
        await expect(demo.locator("[data-degree-count]")).toHaveText("3");
      }
      if (stage === "cutoff") {
        await expect(scene).toHaveAttribute("data-cutoff", "15.4");
        await expect(scene).toHaveAttribute("data-weight", "0");
        await expect(scene).toHaveAttribute("data-harbour-nominated", "false");
        await expect(scene).toHaveAttribute("data-harbour-linked", "false");
      }
      if (stage === "graph") {
        await expect(scene).toHaveAttribute("data-limit", "4");
        await expect(scene).toHaveAttribute("data-cutoff", "16");
        await expect(demo.locator("[data-edge-count]")).toHaveText("252");
      }
      await expect(demo.locator(".katex-error")).toHaveCount(0);
      expect(
        await demo.evaluate(
          (node) =>
            node.scrollWidth <= node.clientWidth &&
            document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await demo.screenshot({
        path: info.outputPath(`${stage}-${colorScheme}.png`),
      });
      if (stage !== "graph") await range.press("ArrowRight");
    }
    if (colorScheme === "dark") {
      await page.emulateMedia({
        colorScheme: "light",
        reducedMotion: "reduce",
      });
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      await demo.screenshot({
        path: info.outputPath("paused-theme-change.png"),
      });
      await expect(scene).toHaveAttribute("data-rule", "graph");
    }
    expect(errors).toEqual([]);
  });
}

test("records the carried input, reverse nomination and exact zero-weight boundary in real playback", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/write-ups/photo-graph");
  const demo = figure(page);
  await demo.scrollIntoViewIfNeeded();
  await expect(demo.getByRole("slider")).toBeEnabled({ timeout: 45000 });
  const node = await demo.locator("[data-neighbour-scene]").elementHandle();
  const records = [
    { field: "weight", target: 0.2, name: "carrying-distance" },
    { field: "weight", target: 0.8, name: "fading-weight" },
    { field: "reverse", target: 0.55, name: "reverse-nomination" },
    { field: "boundary", target: 0.5, name: "exact-cutoff" },
  ] as const;
  for (const record of records) {
    const captured = page.waitForFunction(
      ({ node, field, target }) => {
        const player = node!.closest<HTMLElement>("[data-animation-player]")!;
        const key = `${field}/${target}`;
        if (player.dataset.captureTarget !== key) {
          player.dataset.captureTarget = key;
          player.scrollIntoView({ block: "center" });
          player
            .querySelector<HTMLButtonElement>(
              'button[aria-label="Play animation"]',
            )
            ?.click();
        }
        if (player.dataset.resetting === "true") return false;
        const pose = JSON.parse(node!.getAttribute("data-pose")!);
        const pause = player.querySelector<HTMLButtonElement>(
          'button[aria-label="Pause animation"]',
        );
        if (
          pose[field] < target ||
          pose[field] >= (field === "boundary" ? 0.7 : 1) ||
          !pause ||
          pause.disabled
        )
          return false;
        pause.click();
        return pose;
      },
      { node, ...record },
      { polling: "raf", timeout: 30000 },
    );
    if (record.name === "carrying-distance")
      await page.emulateMedia({ reducedMotion: "no-preference" });
    const pose = (await (await captured).jsonValue()) as Record<string, number>;
    const scene = demo.locator("[data-neighbour-scene]");
    if (record.field === "weight") {
      expect(Number(await scene.getAttribute("data-carry"))).toBeCloseTo(
        Math.min(1, pose.weight / 0.4),
        8,
      );
      expect(
        Number(await scene.getAttribute("data-result-opacity")),
      ).toBeCloseTo(Math.max(0, (pose.weight - 0.55) / 0.45), 8);
    }
    if (record.field === "reverse") {
      await expect(scene).toHaveAttribute("data-outgoing", "2");
      await expect(scene).toHaveAttribute("data-degree", "3");
      await expect(scene).toHaveAttribute("data-harbour-linked", "true");
    }
    if (record.field === "boundary") {
      await expect(scene).toHaveAttribute("data-weight", "0");
      await expect(scene).toHaveAttribute("data-harbour-nominated", "true");
      await expect(scene).toHaveAttribute("data-harbour-linked", "false");
      await expect(demo.locator("[data-boundary-status]")).toContainText(
        "Still nominated",
      );
    }
    await info.attach(`${record.name}-pose`, {
      body: JSON.stringify(pose),
      contentType: "application/json",
    });
    await demo.screenshot({ path: info.outputPath(`${record.name}.png`) });
  }
});

test("a user pause survives leaving the figure and keyboard seeks can be interrupted", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/write-ups/photo-graph");
  const demo = figure(page);
  await demo.scrollIntoViewIfNeeded();
  const range = demo.getByRole("slider");
  await expect(range).toBeEnabled({ timeout: 45000 });
  await range.hover();
  await demo.getByRole("button", { name: "Pause animation" }).click();
  await range.press("End");
  await range.press("Home");
  await range.press("ArrowRight");
  const player = demo.locator("[data-animation-player]");
  await expect(demo.locator("[data-neighbour-scene]")).toHaveAttribute(
    "data-rule",
    "select",
  );
  await expect(player).toHaveAttribute("data-seeking", "false");
  const time = await player.getAttribute("data-time");
  await page.evaluate(() => scrollTo(0, 0));
  await demo.scrollIntoViewIfNeeded();
  await expect(
    demo.getByRole("button", { name: "Play animation" }),
  ).toBeAttached();
  expect(await player.getAttribute("data-time")).toBe(time);
});

test("WebGL failure keeps the static graph and mathematical record readable", async ({
  page,
  context,
}) => {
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
  const demo = figure(page);
  await demo.scrollIntoViewIfNeeded();
  await expect(demo.getByRole("status")).toContainText(
    "renderer could not start",
    { timeout: 45000 },
  );
  await expect(demo.getByRole("slider")).toBeDisabled();
  await expect(demo.locator("[data-relationship-map]")).toHaveCSS(
    "opacity",
    "1",
  );
  await expect(demo.locator("[data-node-id]")).toHaveCount(100);
  await expect(demo.locator("[data-edge-source]")).toHaveCount(252);
  await demo.getByText("Read the selection rules").click();
  await expect(demo.locator("details")).toContainText("three links");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the frozen graph and rule explanations do not need a renderer or backend", async ({
    page,
  }) => {
    await page.goto("/write-ups/photo-graph");
    const demo = figure(page);
    await expect(demo.getByRole("slider")).toBeDisabled();
    await expect(demo.locator("[data-node-id]")).toHaveCount(100);
    await expect(demo.locator("[data-edge-source]")).toHaveCount(252);
    await demo.getByText("Read the selection rules").click();
    await expect(demo.locator("details")).toContainText("weight zero");
    await expect(demo.locator("math").first()).toBeAttached();
  });
});
