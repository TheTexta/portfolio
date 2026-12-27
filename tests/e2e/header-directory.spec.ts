import { expect, test } from "@playwright/test";

import { PROJECT_ROUTES } from "../../app/components/projects/project-routes";

const directorySelector = 'main > header [aria-label="Directory"]';
const characterSelector = "[data-animated-text-character]";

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

test("directory changes type a growing prefix with discrete character timing", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Directory is desktop-only");
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // Isolate the character sequence from the separate document transition.
  await page.addInitScript(() => {
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: undefined,
    });
  });
  await page.goto(PROJECT_ROUTES.home);
  await expect(page.locator(directorySelector)).toBeEmpty();

  const samples = await page.evaluate(
    async ({ directorySelector, characterSelector }) => {
      const start = performance.now();
      const samples: {
        elapsed: number;
        visibleCharacters: boolean[];
        width: number;
        top: number;
        opacity: string;
        transform: string;
      }[] = [];

      const completed = new Promise<typeof samples>((resolve, reject) => {
        const sample = () => {
          const directory = document.querySelector(directorySelector)!;
          if (directory.querySelector('a[aria-label="write-ups"]')) {
            const characters = Array.from(
              directory.querySelectorAll(characterSelector),
            );
            const bounds = directory.getBoundingClientRect();
            const style = getComputedStyle(directory);
            const visibleCharacters = characters.map(
              (character) => getComputedStyle(character).display !== "none",
            );
            samples.push({
              elapsed: performance.now() - start,
              visibleCharacters,
              width: bounds.width,
              top: bounds.top,
              opacity: style.opacity,
              transform: style.transform,
            });
            if (visibleCharacters.every(Boolean)) {
              resolve(samples);
              return;
            }
          }
          if (performance.now() - start > 3_000) {
            reject(new Error("Directory character reveal did not finish"));
            return;
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });

      document.getElementById("about")!.scrollIntoView({ block: "start" });
      return completed;
    },
    { directorySelector, characterSelector },
  );

  expect(samples.length).toBeGreaterThan(5);
  expect(
    samples.some(
      ({ visibleCharacters }) =>
        visibleCharacters.includes(false) && visibleCharacters.includes(true),
    ),
  ).toBe(true);
  let previousVisible = 0;
  let previousWidth = 0;
  const firstVisibleSample = samples.find((sample) =>
    sample.visibleCharacters.some(Boolean),
  )!;
  for (const sample of samples) {
    const visible = sample.visibleCharacters.filter(Boolean).length;
    expect(sample.visibleCharacters).toEqual([
      ...Array(visible).fill(true),
      ...Array(sample.visibleCharacters.length - visible).fill(false),
    ]);
    expect(visible).toBeGreaterThanOrEqual(previousVisible);
    expect(sample.width).toBeGreaterThanOrEqual(previousWidth);
    if (visible > 0) {
      expect(sample.top).toBeCloseTo(firstVisibleSample.top, 1);
    }
    expect(sample.opacity).toBe("1");
    expect(sample.transform).toBe("none");
    previousVisible = visible;
    previousWidth = sample.width;
  }
  expect(samples.at(-1)!.width).toBeGreaterThan(firstVisibleSample.width);
  expect(samples.at(-1)!.elapsed).toBeLessThan(2_000);
  const directory = page.locator(directorySelector);
  await expect(directory).toHaveCount(1);
  await expect(
    directory.getByRole("link", { name: "write-ups", exact: true }),
  ).toHaveAttribute("href", PROJECT_ROUTES.portfolioWriteUps);
  await page.locator("main > header").screenshot({
    path: info.outputPath("header-directory.png"),
  });
});

test("native project transitions do not crossfade the retained navbar", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Directory is desktop-only");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/write-ups/photo-graph");
  await expect(page.locator("main > header")).toHaveCSS(
    "view-transition-name",
    "portfolio-header",
  );
  const styles = await page.evaluate(async () => {
    const transition = document.startViewTransition(() => {});
    await transition.ready;
    const root = document.documentElement;
    const styles = {
      oldDisplay: getComputedStyle(
        root,
        "::view-transition-old(portfolio-header)",
      ).display,
      groupAnimation: getComputedStyle(
        root,
        "::view-transition-group(portfolio-header)",
      ).animationName,
      newAnimation: getComputedStyle(
        root,
        "::view-transition-new(portfolio-header)",
      ).animationName,
    };
    transition.skipTransition();
    await transition.finished;
    return styles;
  });
  expect(styles).toEqual({
    oldDisplay: "none",
    groupAnimation: "none",
    newAnimation: "none",
  });
});

test("reduced motion reveals all characters immediately, including live preference changes", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Directory is desktop-only");
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: undefined,
    });
  });
  await page.goto(PROJECT_ROUTES.home);
  await expect(page.locator(directorySelector)).toBeEmpty();
  await page.locator("#about").evaluate((section) => section.scrollIntoView());
  const directory = page.locator(directorySelector);
  await expect(
    directory.getByRole("link", { name: "write-ups", exact: true }),
  ).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "reduce" });

  const displays = () =>
    directory
      .locator(characterSelector)
      .evaluateAll((characters) =>
        characters.map((character) => getComputedStyle(character).display),
      );
  expect((await displays()).every((display) => display === "inline")).toBe(
    true,
  );
  await page
    .locator("#projects")
    .evaluate((section) => section.scrollIntoView());
  await expect(
    directory.getByRole("link", { name: "projects", exact: true }),
  ).toHaveAttribute("href", PROJECT_ROUTES.portfolioProjects);
  expect((await displays()).every((display) => display === "inline")).toBe(
    true,
  );
});

test("rapid section changes cancel stale text and keep complete accessible link names", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Directory is desktop-only");
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(PROJECT_ROUTES.home);
  const directory = page.locator(directorySelector);
  await expect(directory).toBeEmpty();
  await page.locator("#about").evaluate((section) => section.scrollIntoView());
  await expect(
    directory.getByRole("link", { name: "write-ups", exact: true }),
  ).toHaveCount(1);
  await page
    .locator("#contact")
    .evaluate((section) => section.scrollIntoView());
  await expect(directory).toHaveCount(1);
  await expect(
    directory.getByRole("link", { name: "contact", exact: true }),
  ).toHaveAttribute("href", "/#contact");
  await expect(
    directory.getByRole("link", { name: "write-ups", exact: true }),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      directory
        .locator(characterSelector)
        .evaluateAll((characters) =>
          characters.every(
            (character) => getComputedStyle(character).display === "inline",
          ),
        ),
    )
    .toBe(true);
  await directory.getByRole("link", { name: "contact", exact: true }).focus();
  await expect(
    directory.getByRole("link", { name: "contact", exact: true }),
  ).toBeFocused();
  await expect(directory).toHaveCSS("outline-style", "solid");
});

test("the same navbar and directory carry the visitor from projects into a write-up and back", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Directory is desktop-only");
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/#project-photo-graph");
  const directory = page.locator(directorySelector);
  const original = await directory.evaluateHandle((element) => ({
    directory: element,
    navbar: element.closest("nav"),
  }));
  const expectRetained = async () => {
    expect(
      await directory.evaluate(
        (element, initial) =>
          element === initial.directory &&
          element.closest("nav") === initial.navbar,
        original,
      ),
    ).toBe(true);
  };
  await expect(directory).toHaveText("/projects/");
  const focusView = page.locator(".project-focus-view");
  await expect(focusView).toBeFocused();
  await focusView.getByRole("link", { name: "write up", exact: true }).click();
  await page.waitForURL(PROJECT_ROUTES.photoGraph);
  await expect(directory).toHaveText("/write-ups/photo-graph/");
  await expectRetained();
  await directory.getByRole("link", { name: "write-ups", exact: true }).click();
  await expect(page).toHaveURL("/#about");
  await expect(directory).toHaveText("/write-ups/");
  await expectRetained();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(directory).toBeEmpty();
  await expectRetained();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("initial directory text remains visible and links keep their names", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile", "Directory is desktop-only");
    await page.goto("/write-ups/photo-graph");
    const directory = page.locator(directorySelector);
    await expect(
      directory.getByRole("link", { name: "photo-graph", exact: true }),
    ).toHaveAttribute("href", "/write-ups/photo-graph");
    const displays = await directory
      .locator(characterSelector)
      .evaluateAll((characters) =>
        characters.map((character) => getComputedStyle(character).display),
      );
    expect(displays.length).toBeGreaterThan(1);
    expect(displays.every((display) => display === "inline")).toBe(true);
  });
});

test("widening the directory keeps the last visible section on a tie and tracks the next winner", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.goto(PROJECT_ROUTES.home);
  const directory = page.locator(directorySelector);
  await page.locator("#about").evaluate((section) => section.scrollIntoView());
  await expect(directory).toHaveText("/write-ups/");

  await page.setViewportSize({ width: 767, height: 600 });
  await expect(directory).toBeHidden();
  await page.addStyleTag({
    content: `
      #landing-page, #contact { display: none }
      #projects, #about {
        position: fixed;
        top: 100px;
        height: 200px;
        min-height: 0;
        overflow: hidden;
      }
      #about { top: 300px }
    `,
  });
  await page.setViewportSize({ width: 768, height: 600 });
  await expect(directory).toBeVisible();
  const visibleHeights = await page.evaluate(() => {
    const header = document
      .querySelector("main > header")!
      .getBoundingClientRect();
    return ["projects", "about"].map((id) => {
      const bounds = document.getElementById(id)!.getBoundingClientRect();
      return (
        Math.min(innerHeight, bounds.bottom) -
        Math.max(header.bottom, bounds.top)
      );
    });
  });
  expect(visibleHeights).toEqual([200, 200]);
  await expect(directory).toHaveText("/write-ups/");
  await page.locator("#about").evaluate((section) => {
    section.style.height = "199px";
  });
  await expect(directory).toHaveText("/projects/");
});
