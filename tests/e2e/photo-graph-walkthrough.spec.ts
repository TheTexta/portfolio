import { expect, test, type Locator, type Page } from "@playwright/test";
import fixture from "../../public/projects/photo-graph/worked-example/fixture.json";

const route = "/write-ups/photo-graph";
const comparisonRoute = "/test-fixtures/photo-comparison";
const transform = (page: Page) =>
  page.getByRole("figure", {
    name: "From photograph to colour difference",
    exact: true,
  });
const problems = new WeakMap<Page, string[]>();
const inspector = (page: Page, name: string) =>
  page.locator(`[data-demo="${name}"]`);
const comparison = (page: Page) => inspector(page, "comparison");
const rules = (page: Page) => inspector(page, "rules");
async function openComparison(page: Page) {
  await page.goto(comparisonRoute);
  // The initial options are server-rendered. Wait for the shared example
  // provider to hydrate before changing either selection.
  await expect(rules(page).locator("[data-animation-player]")).toHaveAttribute(
    "data-time",
    /\d+/,
  );
  return comparison(page);
}
const wallPhoto = (page: Page) =>
  page.getByRole("img", {
    name: /^Printed photographs arranged across a bedroom wall/,
  });
const edges = (scope: Locator) =>
  scope.locator("line[data-edge-source]").evaluateAll((lines) =>
    lines.map((line) => ({
      source: line.getAttribute("data-edge-source"),
      target: line.getAttribute("data-edge-target"),
      weight: Number(line.getAttribute("data-edge-weight")),
    })),
  );

test.beforeEach(async ({ context, page }) => {
  const errors: string[] = [];
  problems.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /hydration|cannot be a descendant|didn.t match/i.test(message.text())
    )
      errors.push(message.text());
  });
  await context.route("https://**/*", (request) => request.abort());
  await context.route("**/api/photo-graph/graph", (request) =>
    request.fulfill({
      json: {
        nodes: ["112", "75", "27"].map((id, index) => ({
          id,
          sourceUrl: `/projects/photo-graph/worked-example/thumbnails/${id}.webp`,
          baseSize: 120,
          aspectRatio: 1.5,
          hasKnownAspectRatio: true,
          layerNoise: 0,
          w: 150,
          h: 100,
          renderArea: 15000,
          x: index * 180,
          y: 0,
        })),
        links: [
          { source: "112", target: "75", value: 0.63 },
          { source: "112", target: "27", value: 0.033 },
        ],
      },
    }),
  );
});
test.afterEach(async ({ page }) =>
  expect(problems.get(page) ?? []).toEqual([]),
);

test("opening links distinguish live preview, frozen demonstrations and saved selection evidence", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(route);
  const article = page.getByRole("article");
  const header = article.locator("[data-write-up-header]");
  await expect(
    header.getByRole("link", { name: "Public source" }),
  ).toHaveAttribute("href", "https://github.com/TheTexta/portfolio");
  const evaluation = header.getByRole("link", {
    name: "Saved evaluation",
    exact: true,
  });
  await expect(evaluation).toHaveAttribute(
    "href",
    "#section-colour-model-comparison-and-review-method",
  );
  await expect(article).toContainText(
    "The two demonstrations use a frozen 4 November 2026 extraction",
  );
  await expect(article).toContainText(
    "100 photographs and seven queries from August",
  );
  await expect(article).toContainText(
    "Neither snapshot is a live catalogue count.",
  );
  await evaluation.click();
  await expect(page).toHaveURL(
    /\/write-ups\/photo-graph#section-colour-model-comparison-and-review-method$/,
  );
  await expect(
    article.locator("#section-colour-model-comparison-and-review-method"),
  ).toBeInViewport();
  await expect(
    article.getByRole("table", {
      name: "Positive results among the first four judged candidates per query.",
    }),
  ).toContainText("25 / 28");
});

test("five engineering sections open with the real graph and exactly two supporting inspectors", async ({
  page,
}) => {
  await page.goto(route);
  const article = page.getByRole("article");
  await expect(article.locator("h2")).toHaveText([
    "Browsing by colour",
    "Defining what “similar” means",
    "Turning similarity into a useful graph",
    "Making the graph usable",
    "Updating the archive",
  ]);
  const preview = article.getByRole("region", {
    name: "Photo Node-Gallery interactive preview",
    exact: true,
  });
  await expect(preview.locator("canvas")).toBeVisible();
  const figures = article.locator("figure:has([data-animation-player])");
  await expect(figures).toHaveCount(2);
  await expect(figures.first()).toHaveAccessibleName(
    "From photograph to colour difference",
  );
  await expect(figures.last()).toHaveAccessibleName(
    "From colour difference to graph link",
  );
  await wallPhoto(page).scrollIntoViewIfNeeded();
  await expect(wallPhoto(page)).toHaveJSProperty("complete", true);
  await expect(wallPhoto(page)).not.toHaveJSProperty("naturalWidth", 0);
  expect(
    await article.evaluate(
      (element) =>
        !!(
          element
            .querySelector("[data-write-up-preview]")!
            .compareDocumentPosition(
              element.querySelector("[data-color-transform-scene]")!,
            ) & Node.DOCUMENT_POSITION_FOLLOWING
        ),
    ),
  ).toBe(true);
  await expect(article).not.toContainText(
    /The first figure|expanded default figure|A vector is an ordered/,
  );
});

test("default evidence remains readable without JavaScript or backend access", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const backend: string[] = [];
  page.on("request", (request) => {
    if (/\/api\/photo-graph\/|api\.dextery\.dev/.test(request.url()))
      backend.push(request.url());
  });
  await page.goto(`${baseURL}${route}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Photo Node-Gallery",
  );
  const score = transform(page).locator("[data-transform-score] [data-tex]");
  await expect(score).toHaveAttribute(
    "data-tex",
    String.raw`\Delta E_{00}=15.467`,
  );
  await expect(score.locator(".katex-html")).toHaveText(/=\s*15\.467$/);
  await expect(rules(page).locator("[data-edge-count]")).toHaveText("252");
  expect((await edges(rules(page))).length).toBe(252);
  await expect(rules(page).locator("[data-node-id]")).toHaveCount(100);
  await page
    .getByRole("link", { name: "Saved evaluation", exact: true })
    .click();
  await expect(page).toHaveURL(
    /#section-colour-model-comparison-and-review-method$/,
  );
  await expect(
    page.locator("#section-colour-model-comparison-and-review-method"),
  ).toBeInViewport();
  await page.goto(`${baseURL}${comparisonRoute}`);
  await expect(
    comparison(page).locator('[data-distance="ciede2000"]'),
  ).toHaveText("5.933");
  expect(backend).toEqual([]);
  await context.close();
});

test("photograph and candidate selections update swatches, vectors, differences and graph focus", async ({
  page,
}) => {
  const demo = await openComparison(page);
  await expect(demo.getByLabel("Photograph", { exact: true })).toHaveValue(
    "112",
  );
  await expect(demo.getByLabel("Candidate", { exact: true })).toHaveValue("75");
  await demo.getByLabel("Candidate", { exact: true }).selectOption("27");
  await expect(demo.locator('[data-distance="ciede2000"]')).toHaveText(
    "15.467",
  );
  await expect(rules(page).locator('[data-rule-photo="112"]')).toHaveCount(1);
  await demo.getByLabel("Candidate", { exact: true }).selectOption("65");
  await expect(demo.locator('[data-distance="ciede2000"]')).toHaveText(
    "41.038",
  );
  await expect(rules(page).locator('[data-rule-photo="65"]')).toHaveCount(0);
  await demo.getByLabel("Photograph", { exact: true }).selectOption("65");
  await expect(demo.getByLabel("Candidate", { exact: true })).toHaveValue(
    "112",
  );
  await expect(demo.getByLabel("Photograph", { exact: true })).toHaveValue(
    "65",
  );
  await expect(rules(page).locator("details")).toContainText("Performance");
  await expect(demo.locator('[data-distance="ciede2000"]')).toHaveText(
    "41.038",
  );
  await expect(
    demo.getByLabel("Candidate", { exact: true }).locator('option[value="65"]'),
  ).toHaveCount(0);
});

test("optional arithmetic uses the selected pair and works with the keyboard", async ({
  page,
}) => {
  const demo = await openComparison(page);
  await demo.getByLabel("Candidate", { exact: true }).selectOption("27");
  const summary = demo.getByText("Inspect the arithmetic", { exact: true });
  await summary.focus();
  await summary.press("Enter");
  await expect(
    demo.getByRole("columnheader", { name: "Normalised" }),
  ).toBeVisible();
  await expect(demo.locator('[data-distance="cie76"]')).toHaveText("45.203");
  await demo.getByLabel("Candidate", { exact: true }).selectOption("65");
  await expect(demo.locator("details")).toHaveAttribute("open", "");
  await expect(demo.locator('[data-distance="ciede2000"]')).toHaveText(
    "41.038",
  );
  await expect(demo.locator("details")).toContainText(
    "The interaction is signed",
  );
});

test("the fixed rules animation preserves the frozen graph and is independent of comparison descriptors", async ({
  page,
}) => {
  await page.goto(route);
  const graph = rules(page);
  const beforeEdges = await edges(graph);
  const expectedEdges = fixture.defaultGraph.edges;
  expect(beforeEdges.map(({ source, target }) => [source, target])).toEqual(
    expectedEdges.map(({ source, target }) => [source, target]),
  );
  // Production JSON-module compilation can round a weight by one binary64 step.
  // Keep ordered endpoints/count exact and allow only machine-precision error.
  beforeEdges.forEach(({ weight }, index) => {
    const expected = expectedEdges[index].weight;
    expect(Number.isFinite(weight)).toBe(true);
    expect(Math.abs(weight - expected)).toBeLessThanOrEqual(
      Number.EPSILON * Math.max(Math.abs(weight), Math.abs(expected)),
    );
  });
  await graph.scrollIntoViewIfNeeded();
  const timeline = graph.getByRole("slider", {
    name: "Neighbour selection timeline",
  });
  await expect(timeline).toBeEnabled({ timeout: 45000 });
  await timeline.press("Home");
  await timeline.press("ArrowRight");
  await expect(graph.locator("[data-neighbour-scene]")).toHaveAttribute(
    "data-outgoing",
    "3",
  );
  await timeline.press("ArrowRight");
  await timeline.press("ArrowRight");
  await expect(graph.locator("[data-neighbour-scene]")).toHaveAttribute(
    "data-limit",
    "2",
  );
  await expect(graph.locator("[data-neighbour-scene]")).toHaveAttribute(
    "data-degree",
    "3",
  );
  await timeline.press("End");
  expect(await edges(graph)).toEqual(beforeEdges);
});

test("the comparison and fixed animation fit the reading column across mobile widths and themes", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const width of info.project.name === "mobile" ? [320, 390] : [1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      const wall = wallPhoto(page);
      await wall.scrollIntoViewIfNeeded();
      const wallBox = await wall.boundingBox();
      expect(wallBox!.x).toBeGreaterThanOrEqual(0);
      expect(wallBox!.x + wallBox!.width).toBeLessThanOrEqual(width);
      expect(wallBox!.width / wallBox!.height).toBeCloseTo(4 / 3, 2);
      for (const name of ["colour", "rules", "comparison"]) {
        if (name === "comparison") await page.goto(comparisonRoute);
        const figure =
          name === "colour" ? transform(page) : inspector(page, name);
        await figure.scrollIntoViewIfNeeded();
        expect(
          await figure.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return (
              rect.left >= 0 &&
              rect.right <= innerWidth &&
              document.documentElement.scrollWidth <= innerWidth
            );
          }),
        ).toBe(true);
        if (name === "comparison") {
          await expect(
            figure.getByRole("button", { name: /Pause|Replay|Reset/ }),
          ).toHaveCount(0);
        } else {
          await expect(
            figure.getByRole("slider", {
              name:
                name === "colour"
                  ? "Colour transformation timeline"
                  : "Neighbour selection timeline",
            }),
          ).toBeAttached();
        }
        await figure.screenshot({
          path: `.tmp/playwright-results/photo-graph-${name}-${info.project.name}-${width}-${colorScheme}.png`,
        });
      }
    }
  }
});
