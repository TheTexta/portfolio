import { expect, test, type Page } from "@playwright/test";

const directorySelector = 'main > header [aria-label="Directory"]';

test.beforeEach(async ({ context }) => {
  await context.route("https://**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: "<p>Project preview</p>",
        })
      : route.abort(),
  );
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
});

async function expectPredominantSection(page: Page) {
  await expect
    .poll(() =>
      page.evaluate((selector) => {
        const headerBottom = Math.max(
          0,
          document.querySelector("main > header")!.getBoundingClientRect()
            .bottom,
        );
        const sections = [
          ["landing-page", ""],
          ["projects", "projects"],
          ["about", "write-ups"],
          ["contact", "contact"],
        ].map(([id, label]) => {
          const { top, bottom } = document
            .getElementById(id)!
            .getBoundingClientRect();
          return {
            label,
            visible: Math.max(
              0,
              Math.min(innerHeight, bottom) - Math.max(headerBottom, top),
            ),
          };
        });
        const largest = Math.max(...sections.map(({ visible }) => visible));
        const directory = document.querySelector(selector);
        return sections.some(
          ({ label, visible }) =>
            visible === largest &&
            directory?.textContent === (label ? `/${label}/` : ""),
        );
      }, directorySelector),
    )
    .toBe(true);
}

for (const path of ["/", "/portfolio"]) {
  test(`${path} tracks the largest visible section without changing URL, history or focus`, async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile", "Directory is desktop-only");
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto(`${path}?scroll=sections`);
    await page.evaluate(() => document.fonts.ready);
    const home = page.getByRole("link", { name: "Dexter Young", exact: true });
    await home.focus();
    const before = await page.evaluate(() => ({
      href: location.href,
      historyLength: history.length,
    }));
    await expectPredominantSection(page);
    for (const id of ["projects", "about", "contact", "about", "projects"]) {
      await page
        .locator(`#${id}`)
        .evaluate((section) => section.scrollIntoView({ block: "start" }));
      await expectPredominantSection(page);
      await expect(home).toBeFocused();
      expect(
        await page.evaluate(() => ({
          href: location.href,
          historyLength: history.length,
        })),
      ).toEqual(before);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator(directorySelector)).toBeEmpty();
  });
}

test("the section switches at the viewport majority, not when it first enters", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Directory is desktop-only");
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const directory = page.locator(directorySelector);
  for (const [id, before, after] of [
    ["projects", "", "projects"],
    ["about", "projects", "write-ups"],
    ["contact", "write-ups", "contact"],
  ]) {
    for (const offset of [-24, 24, -24]) {
      await page.evaluate(
        ({ id, offset }) => {
          const headerHeight = document
            .querySelector("main > header")!
            .getBoundingClientRect().height;
          const boundary =
            document.getElementById(id)!.getBoundingClientRect().top + scrollY;
          window.scrollTo(
            0,
            boundary - (innerHeight + headerHeight) / 2 + offset,
          );
        },
        { id, offset },
      );
      const label = offset < 0 ? before : after;
      if (label) {
        await expect(
          directory.getByRole("link", { name: label, exact: true }),
        ).toBeVisible();
        await expect(directory.getByRole("link")).toHaveCount(1);
      } else {
        await expect(directory).toBeEmpty();
      }
    }
  }
});

test("viewport and content resizes recompute the predominant section without navigation", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Directory is desktop-only");
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/?scroll=resize");
  await page.locator("#about").evaluate((section) => section.scrollIntoView());
  await expectPredominantSection(page);
  for (const height of [1000, 500, 800]) {
    await page.setViewportSize({ width: 1280, height });
    await expectPredominantSection(page);
  }
  // Trigger a reflow without a scroll or viewport event.
  await page.locator("#projects").evaluate((section) => {
    (section as HTMLElement).style.paddingBottom = "600px";
  });
  await expectPredominantSection(page);
  await expect(page).toHaveURL("/?scroll=resize");
});

test("the mobile directory stays hidden and reflects the section after widening", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Mobile-to-desktop reflow");
  await page.goto("/#about");
  await expect(page.locator("#write-ups")).toBeFocused();
  await expect(page.locator(directorySelector)).toHaveCount(1);
  await expect(page.locator(directorySelector)).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 600 });
  await expect(page.locator(directorySelector)).toBeVisible();
  await expectPredominantSection(page);
  await expect(page).toHaveURL("/#about");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the landing directory is empty and the home link remains available", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile", "Directory is desktop-only");
    await page.goto("/");
    const directory = page.locator(directorySelector);
    await expect(directory).toBeEmpty();
    await expect(
      page.getByRole("link", { name: "Dexter Young", exact: true }),
    ).toHaveAttribute("href", "/");
  });

  test("the legacy About anchor reaches the write-up list on narrow screens", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/#about");
    await expect(
      page.locator("#write-ups").getByRole("link").first(),
    ).toBeInViewport();
    await expect(
      page.locator("#write-ups").getByRole("link").last(),
    ).toBeInViewport();
  });
});
