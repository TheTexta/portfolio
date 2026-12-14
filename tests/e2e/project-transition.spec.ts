import { expect, test, type Page } from "@playwright/test";

async function sampleTransition(page: Page, direction: "open" | "close") {
  return page.evaluateHandle((direction) => {
    const frames: {
      y: number;
      clip: string;
      opacity: string;
      mediaOpacity: number;
    }[] = [];
    const side = direction === "open" ? "new" : "old";
    const root = document.documentElement;
    const sample = () => {
      if (root.dataset.projectMotion === direction) {
        const details = getComputedStyle(
          root,
          `::view-transition-${side}(project-details)`,
        );
        frames.push({
          y: window.scrollY,
          clip: details.clipPath,
          opacity: details.opacity,
          mediaOpacity:
            direction === "close" && details.clipPath.startsWith("inset(")
              ? Number(
                  getComputedStyle(root, "::view-transition-old(project-media)")
                    .opacity,
                )
              : 1,
        });
      } else if (frames.length) return;
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    return frames;
  }, direction);
}

function expectVerticalFold(frames: { clip: string; opacity: string }[]) {
  const clipped = frames.filter(({ clip }) => clip.startsWith("inset("));
  expect(new Set(clipped.map(({ clip }) => clip)).size).toBeGreaterThan(2);
  expect(clipped.every(({ opacity }) => opacity === "1")).toBe(true);
}

test("Back before the first preview frame cancels the pending open", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Shared history handler");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("https://**/*", (route) => route.abort());
  await page.goto("/");
  const trigger = page.getByRole("button", {
    name: "Show Photo Node-Gallery in focus view",
  });
  // The rail starts as server markup. Wait for its motion effect before
  // focusing: hydration can replace the trigger and lose the test's focus.
  await expect
    .poll(() =>
      page
        .locator(".project-rail-track")
        .evaluate((track: HTMLElement) => track.style.animationName),
    )
    .toBe("none");
  await trigger.focus();
  await expect(trigger).toBeFocused();
  const pending = await trigger.evaluate((el) => {
    (el as HTMLButtonElement).click();
    const motion = document.documentElement.dataset.projectMotion;
    history.back();
    return motion;
  });
  expect(pending).toBe("open");
  await expect(page).toHaveURL("/");
  await expect(page.locator("html")).not.toHaveAttribute("data-project-motion");
  await expect(trigger).toBeFocused();
  await expect(page.locator(".project-focus-view")).toHaveCount(0);
});

test("switching an open preview keeps its position on the page", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  await page.goto("/#project-photo-graph");
  const preview = page.locator(".project-focus-preview--current");
  await expect(preview).toBeVisible();
  await page.evaluate(() => document.activeViewTransition?.finished);
  const top = await preview.evaluate((element) => {
    window.scrollBy({ top: 96, behavior: "instant" });
    return element.getBoundingClientRect().top;
  });
  await page
    .getByRole("button", {
      name: isMobile ? "Show Elliot Mairet" : "Center Elliot Mairet",
      exact: true,
    })
    .click();
  await expect(preview).toHaveAttribute(
    "data-project-preview-id",
    "elliotmairet",
  );
  await page.evaluate(() => document.activeViewTransition?.finished);
  expect((await preview.boundingBox())!.y).toBe(top);
});

test("the poster stays visible until the live preview loads and returns to its original bounds", async ({
  page,
}, info) => {
  const mobile = info.project.name === "mobile";
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("https://**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.abort();
    if (route.request().url().includes("elliotmairet.com")) await held;
    return route.fulfill({
      contentType: "text/html",
      body: "<p>Live site</p>",
    });
  });
  await page.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  await page.goto("/");
  if (mobile) {
    await page
      .getByRole("button", { name: "Elliot Mairet", exact: true })
      .click();
    const panel = page.locator('[id^="mobile-table-elliot"][id$="-preview"]');
    await expect
      .poll(() => panel.evaluate((el) => el.clientHeight === el.scrollHeight))
      .toBe(true);
  } else {
    // Move through a wrap so restoring the initial DOM order alone isn't enough.
    await page.locator(".project-rail").evaluate((rail) => {
      rail.dispatchEvent(
        new WheelEvent("wheel", { deltaX: 810, bubbles: true }),
      );
    });
  }
  const trigger = page.locator(
    '[data-project-id="elliotmairet"] [data-project-trigger]:visible',
  );
  await trigger.focus();
  // Exercise both directions: a poster low on the page and one above the
  // final mobile preview. Capture actual frame positions, not just the end.
  await page.locator("#projects").evaluate((gallery, mobile) => {
    gallery.scrollIntoView({ block: "start" });
    window.scrollBy(0, mobile ? 165 : -230);
  }, mobile);
  const before = await trigger.boundingBox();
  const scroll = await page.evaluate(() => window.scrollY);
  const heading = page.locator("#projects .project-heading");
  const gutters = () =>
    heading.evaluate((el) => [
      el.firstElementChild!.getBoundingClientRect().left,
      document.documentElement.clientWidth -
        el.lastElementChild!.getBoundingClientRect().right,
    ]);
  const initialPadding = await heading.evaluate((el) =>
    parseFloat(getComputedStyle(el).paddingLeft),
  );
  try {
    const samples = await sampleTransition(page, "open");
    await trigger.press("Enter");
    const preview = page.locator(".project-focus-preview--current");
    const poster = preview.locator(".project-preview-poster");
    await expect(preview.locator("iframe")).toBeAttached();
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-project-motion",
    );
    await expect(poster).toHaveCSS("opacity", "1");
    await expect(heading.getByRole("heading")).toHaveText("Elliot Mairet");
    await expect.poll(gutters).toEqual([0, 0]);
    const landing = await page.evaluate(() => window.scrollY);
    const frames = await samples.jsonValue();
    await samples.dispose();
    expectVerticalFold(frames);
    const progress = frames.map(({ y }) => (y - scroll) / (landing - scroll));
    expect(progress.some((p) => p > 0.05 && p < 0.95)).toBe(true);
    expect(progress.at(-1)).toBeCloseTo(1, 1);
    expect(
      await page.locator("#projects").evaluate((el) => {
        const margin = parseFloat(getComputedStyle(el).scrollMarginTop);
        return el.getBoundingClientRect().top - margin;
      }),
    ).toBeCloseTo(0, 0);
    const handoff = await poster.evaluateHandle((el) => {
      const values: number[] = [];
      const sample = () => {
        const opacity = Number(getComputedStyle(el).opacity);
        values.push(opacity);
        if (opacity > 0 && el.isConnected) requestAnimationFrame(sample);
      };
      sample();
      return values;
    });
    release();
    await expect(poster).toHaveCSS("opacity", "0");
    expect((await handoff.jsonValue()).some((n) => n > 0 && n < 1)).toBe(true);
    await handoff.dispose();
    const closing = await sampleTransition(page, "close");
    await page.locator(".project-focus-view").press("Escape");
    await expect(trigger).toBeFocused();
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-project-motion",
    );
    const after = await trigger.boundingBox();
    const closingFrames = await closing.jsonValue();
    expectVerticalFold(closingFrames);
    expect(
      closingFrames.some(
        ({ mediaOpacity }) => mediaOpacity > 0 && mediaOpacity < 1,
      ),
    ).toBe(true);
    await closing.dispose();
    await expect(heading.getByRole("heading")).toHaveText("Projects");
    await expect.poll(gutters).toEqual([initialPadding, initialPadding]);
    expect(after!.x).toBeCloseTo(before!.x, 0);
    expect(after!.y).toBeCloseTo(before!.y, 0);
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  } finally {
    release();
  }
});
