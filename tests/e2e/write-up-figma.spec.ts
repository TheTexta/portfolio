import { expect, test } from "@playwright/test";
import { projectCatalog } from "../../app/components/projects/project-catalog";

test.beforeEach(async ({ context }) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
});

test("Elliot's shared article matches the reference frame and preview geometry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/write-ups/elliot-mairet");
  await page.evaluate(() => document.fonts.ready);
  const article = page.getByRole("article");
  await expect(article).toHaveCSS("padding-top", "80px");
  await expect(article).toHaveCSS("padding-bottom", "112px");
  const frame = article.locator("[data-write-up-title]");
  const title = article.locator("h1");
  expect((await frame.boundingBox())!.width).toBeCloseTo(672, 0);
  expect((await frame.boundingBox())!.height).toBeCloseTo(330, 0);
  expect((await title.boundingBox())!.width).toBeCloseTo(584, 0);
  expect((await title.boundingBox())!.height).toBeCloseTo(114, 0);
  await expect(title).toHaveCSS("font-size", "96px");
  await expect(frame).toHaveCSS("padding-top", "48px");
  const preview = article.locator("[data-write-up-preview]");
  const media = preview.locator(":scope > div").first();
  const controls = preview.getByRole("group");
  expect((await media.boundingBox())!.height).toBeCloseTo(371.5, 0);
  expect((await controls.boundingBox())!.height).toBeCloseTo(48, 0);
  await expect(controls).toHaveCSS("border-top-width", "0px");
  await expect(controls.getByText("Homepage", { exact: true })).toBeVisible();
  const icon = controls.locator("img");
  expect((await icon.boundingBox())!.width).toBe(24);
  expect((await icon.boundingBox())!.height).toBe(24);
  await expect(icon).toHaveJSProperty("complete", true);
  await expect(icon).toHaveJSProperty("naturalWidth", 24);
  await expect(article.locator("dl > div + div")).toHaveCount(2);
  await expect(article.locator("dl > div + div").first()).toHaveCSS(
    "border-left-width",
    "1px",
  );
  const images = article.locator(
    "figure:not(:has([data-animation-player])) img",
  );
  await expect(images).toHaveCount(2);
  await expect(images.first()).toHaveAttribute("src", /photograph-figma\.png/);
  await expect(images.last()).toHaveAttribute(
    "src",
    /colour-navigation-figma\.png/,
  );
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveJSProperty("complete", true);
    await expect(image).not.toHaveJSProperty("naturalWidth", 0);
    const bounds = (await image.boundingBox())!;
    expect(bounds.width).toBeCloseTo(672, 0);
    expect(bounds.height).toBeCloseTo((672 * 1000) / 1440, 0);
  }
});

test("each write-up ends after the article and keeps the home link in its header", async ({
  page,
}) => {
  const articles = projectCatalog.filter((project) => project.writeUpHref);
  expect(articles).toHaveLength(8);
  for (const project of articles) {
    await page.goto(project.writeUpHref!);
    const article = page.locator("#write-up-article");
    await expect(article.getByRole("heading", { level: 1 })).toHaveText(
      project.title,
    );
    await expect(
      page
        .locator("main > header")
        .getByRole("link", { name: "Dexter Young", exact: true }),
    ).toHaveAttribute("href", "/");
    await expect(
      article.locator('footer, a[rel="prev"], a[rel="next"]'),
    ).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "More write-ups" }),
    ).toHaveCount(0);
    await expect(page.locator("main + footer")).toBeHidden();
    await expect(article.locator("[data-write-up-lead]")).toHaveCSS(
      "text-align",
      "justify",
    );
    await expect(article.locator("#write-up-content > p").first()).toHaveCSS(
      "text-align",
      "justify",
    );
    if (page.viewportSize()!.width < 768) {
      await expect(article.locator("#write-up-content > h2").first()).toHaveCSS(
        "text-align",
        "center",
      );
    }
    expect(
      await page.evaluate(() => document.body.scrollWidth > innerWidth),
    ).toBe(false);
  }
});
