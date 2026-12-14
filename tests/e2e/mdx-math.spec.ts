import { expect, test, type Page } from "@playwright/test";
import { renderToString } from "katex";

const route = "/write-ups/photo-graph";
const errors = new WeakMap<Page, string[]>();

async function expectAuthoredMath(page: Page) {
  const article = page.locator("#write-up-content");
  const equations = article.locator(".katex-display");
  // The current article explains the descriptor, pair adjustment and final
  // score as well as the link weight. Keep all five authored equations exact;
  // the interactive examples have their own additional, inline mathematics.
  await expect(equations).toHaveCount(5);
  await expect(
    equations.locator('annotation[encoding="application/x-tex"]'),
  ).toHaveText([
    String.raw`{v}_i = \operatorname{Lab}(\overline {\operatorname{RGB}}(I_i))`,
    String.raw`d_{ij} = \Delta E_{00}(v_i, v_j)`,
    String.raw`[L_k^*,a_k^*,b_k^*]\;\longrightarrow\;[L_k^*,C_k',h_k'],
\qquad a_k'=(1+G_{ij})a_k^*.`,
    String.raw`d_{ij}=\sqrt{x_L^2+x_C^2+x_H^2+R_Tx_Cx_H}.`,
    String.raw`s = \max\!\left(0,\min\!\left(1,1-\frac{d}{\tau}\right)\right)`,
  ]);
  await expect(equations.locator('math[display="block"]')).toHaveCount(5);
  await expect(
    equations.locator('.katex-html[aria-hidden="true"]'),
  ).toHaveCount(5);
  await expect(article.locator(":scope > p .katex-mathml math")).toHaveCount(
    10,
  );
  await expect(article.locator(".katex-error")).toHaveCount(0);
  return equations;
}

test.beforeEach(async ({ context, page }) => {
  const messages: string[] = [];
  errors.set(page, messages);
  page.on("pageerror", (error) => messages.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /hydration|didn.t match|cannot be a descendant/i.test(message.text())
    )
      messages.push(message.text());
  });
  await context.route("https://**/*", (request) => request.abort());
  await context.route("**/api/photo-graph/graph", (request) =>
    request.fulfill({ json: { nodes: [], links: [] } }),
  );
});
test.afterEach(async ({ page }) => expect(errors.get(page) ?? []).toEqual([]));

test("authored equations render during compilation with local fonts and MathML", async ({
  page,
}, info) => {
  await page.goto(route);
  const equations = await expectAuthoredMath(page);
  await equations.first().scrollIntoViewIfNeeded();
  await expect(equations.first().locator("math")).toHaveAttribute(
    "display",
    "block",
  );
  await expect(equations.first().locator(".katex-html")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  expect(
    await equations
      .first()
      .locator(".katex")
      .evaluate((element) => getComputedStyle(element).fontFamily),
  ).toContain("KaTeX_Main");
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready;
      return document.fonts.check("16px KaTeX_Main");
    }),
  ).toBe(true);
  await expect(
    equations.last().locator('annotation[encoding="application/x-tex"]'),
  ).toContainText("\\frac{d}{\\tau}");
  await equations.first().screenshot({
    path: `.tmp/playwright-results/mdx-math-${info.project.name}.png`,
  });
});

test("default math remains fully rendered without JavaScript", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${baseURL}${route}`);
  await expectAuthoredMath(page);
  await expect(page.locator(".katex-error")).toHaveCount(0);
  await context.close();
});

test("wide equations scroll locally without clipping their start or widening the article", async ({
  page,
}, info) => {
  const wideEquation = renderToString(
    Array.from({ length: 40 }, (_, index) => `a_{${index + 1}}`).join("+"),
    { displayMode: true },
  );
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto(route);
    // This ssr:false preview marks hydration of the article's client subtree.
    await expect(
      page.getByRole("region", { name: "Interactive photograph graph" }),
    ).toBeAttached();
    await page.locator("#write-up-content").evaluate((element, markup) => {
      const fixture = document.createElement("div");
      fixture.dataset.mathOverflowFixture = "";
      fixture.innerHTML = markup;
      element.appendChild(fixture);
    }, wideEquation);
    const display = page.locator("[data-math-overflow-fixture] .katex-display");
    for (const width of info.project.name === "mobile" ? [320, 390] : [1440]) {
      await page.setViewportSize({ width, height: 900 });
      await display.scrollIntoViewIfNeeded();
      const dimensions = await display.evaluate((element) => {
        element.scrollLeft = 0;
        const frame = element.getBoundingClientRect();
        const content = element
          .querySelector(".katex")!
          .getBoundingClientRect();
        return {
          pageOverflow: document.documentElement.scrollWidth > innerWidth,
          scrolls: element.scrollWidth > element.clientWidth,
          start: content.left,
          left: frame.left,
          right: frame.right,
        };
      });
      expect(dimensions.pageOverflow).toBe(false);
      expect(dimensions.scrolls).toBe(true);
      expect(dimensions.left).toBeGreaterThanOrEqual(0);
      expect(dimensions.right).toBeLessThanOrEqual(width);
      expect(dimensions.start).toBeCloseTo(dimensions.left, 0);
      expect(
        await display.evaluate((element) => {
          element.scrollLeft = element.scrollWidth;
          return element.scrollLeft;
        }),
      ).toBeGreaterThan(0);
    }
  }
});
