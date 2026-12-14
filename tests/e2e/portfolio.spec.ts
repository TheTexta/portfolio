import { expect, test } from "@playwright/test";
import { waitForProjectRail } from "./fixtures/project-rail";
import {
  browserProjects,
  projectCatalog,
} from "../../app/components/projects/project-catalog";

test.beforeEach(async ({ context }) => {
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  await context.route("**/grailed-plus?view=hero", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<p>Local product preview</p>",
    }),
  );
  await context.route("https://**/*", (route) => {
    const url = new URL(route.request().url());
    if (
      [
        "elliotmairet.com",
        "bur1alrites.vercel.app",
        "thetexta.github.io",
      ].includes(url.hostname)
    ) {
      return route.fulfill({
        contentType: "text/html",
        body: `<button onclick='parent.postMessage({source:"dextery-preview-navigation",type:"open-link",href:"https://elliotmairet.com/photos/test"},"*")'>Open photograph</button><script>parent.postMessage({source:"dextery-preview-navigation",type:"ready"},"*")</script>`,
      });
    }
    return route.abort();
  });
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`text selection uses the site palette in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    for (const path of ["/", "/write-ups/elliot-mairet", "/grailed-plus"]) {
      await page.goto(path);
      await expect(page.locator("[data-header-gutter-ticks]")).toHaveCSS(
        "border-left-color",
        colorScheme === "light" ? "rgb(0, 0, 0)" : "rgb(235, 235, 235)",
      );
      await expect(page.locator("[data-header-content-ticks]")).toHaveCSS(
        "border-left-color",
        colorScheme === "light" ? "rgb(0, 0, 0)" : "rgb(235, 235, 235)",
      );
      for (const selector of ["main h1", "main p", "main a"]) {
        const colors = await page
          .locator(selector)
          .first()
          .evaluate((element) => {
            const selection = getComputedStyle(element, "::selection");
            return {
              background: selection.backgroundColor,
              color: selection.color,
            };
          });
        expect(colors).toEqual(
          colorScheme === "light"
            ? { background: "rgb(0, 0, 0)", color: "rgb(255, 255, 255)" }
            : { background: "rgb(235, 235, 235)", color: "rgb(0, 0, 0)" },
        );
      }
    }
  });
}

test("site header keeps edge controls independent of the gutter and content ticks", async ({
  page,
}) => {
  for (const path of ["/", "/write-ups/bot-or-not"]) {
    await page.goto(path);
    const header = page.locator("main > header");
    const navigation = header.locator(":scope > nav");
    await expect(navigation).toHaveCSS("font-size", "12px");
    await expect(navigation).toHaveCSS("line-height", "12px");
    await expect(navigation).toHaveCSS("font-weight", "600");
    await expect(navigation).toHaveCSS("letter-spacing", "normal");
    const ticks = header.locator("[data-header-gutter-ticks]");
    const innerTicks = ticks.locator("[data-header-content-ticks]");
    await expect(ticks).toHaveCount(1);
    await expect(ticks).toHaveAttribute("aria-hidden", "true");
    await expect(ticks).toHaveCSS("pointer-events", "none");
    await expect(ticks).toHaveCSS("border-left-width", "1px");
    await expect(ticks).toHaveCSS("border-right-width", "1px");
    await expect(innerTicks).toHaveCount(1);
    await expect(innerTicks).toHaveCSS("border-left-width", "1px");
    await expect(innerTicks).toHaveCSS("border-right-width", "1px");
    for (const [width, gutter] of [
      [320, 20],
      [768, 32],
      [977, 32],
      [980, 32],
      [1024, 48],
      [1280, 48],
      [1440, 48],
    ]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(ticks).toHaveCSS(
        "transform",
        /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
      );
      const headerBounds = (await header.boundingBox())!;
      const tickBounds = (await ticks.boundingBox())!;
      expect(tickBounds.x).toBeCloseTo(gutter, 0);
      expect(width - tickBounds.x - tickBounds.width).toBeCloseTo(gutter, 0);
      expect(tickBounds.y).toBeCloseTo(
        headerBounds.y + headerBounds.height - 4,
        0,
      );
      expect(tickBounds.height).toBeCloseTo(28, 0);
      expect(tickBounds.y + tickBounds.height).toBeCloseTo(
        headerBounds.y + headerBounds.height + 24,
        0,
      );
      expect(headerBounds.height).toBeCloseTo(32, 0);
      await expect(navigation).toHaveCSS("padding-left", "8px");
      await expect(navigation).toHaveCSS("padding-right", "8px");
      if (width - 2 * gutter <= 915) {
        await expect(innerTicks).toBeHidden();
      } else {
        await expect(innerTicks).toBeVisible();
        const innerBounds = (await innerTicks.boundingBox())!;
        expect(innerBounds.x).toBeCloseTo((width - 913) / 2, 0);
        expect(innerBounds.width).toBeCloseTo(913, 0);
        expect(innerBounds.y).toBeCloseTo(
          headerBounds.y + headerBounds.height,
          0,
        );
        expect(innerBounds.height).toBeCloseTo(12, 0);
        if (path === "/") {
          const contentBounds = (await page
            .locator("#contact ul")
            .locator("..")
            .locator("..")
            .boundingBox())!;
          expect(innerBounds.x).toBeCloseTo(contentBounds.x, 0);
          expect(innerBounds.width).toBeCloseTo(contentBounds.width, 0);
        }
      }
      expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
      await expect(
        header.getByRole("link", { name: "Dexter Young" }),
      ).toBeVisible();
    }
  }
});

test("homepage header keeps About without a Contact link", async ({ page }) => {
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Site navigation" });
  await expect(
    navigation.getByRole("link", { name: "About", exact: true }),
  ).toHaveAttribute("href", "#about");
  await expect(
    navigation.getByRole("link", { name: "Contact", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.locator("#contact").getByRole("heading", { name: "Contact" }),
  ).toBeVisible();
});

test("the write-up theme switch changes the page and only persists on desktop", async ({
  page,
  isMobile,
}) => {
  // The server renders an unchecked input. Observe the hydrated control
  // following the system preference before testing keyboard interaction.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/write-ups/bot-or-not");
  const nav = page.locator("main > header > nav");
  const theme = nav.getByRole("checkbox", { name: "Dark mode" });
  await expect(theme).toBeChecked();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(theme).not.toBeChecked();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  await theme.focus();
  await page.keyboard.press("Space");
  await expect(theme).toBeChecked();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");

  await nav.getByRole("link", { name: "Index" }).click();
  await expect(page).toHaveURL("/#projects");
  await expect(page.locator("html")).toHaveCSS(
    "color-scheme",
    isMobile ? "light" : "dark",
  );
  if (isMobile) await expect(theme).toBeHidden();
  else await expect(theme).toBeChecked();
});

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`homepage name keeps its frame corners and fits with ${reducedMotion} motion`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const heading = page.getByRole("heading", {
      name: "Dexter Young",
      level: 1,
    });
    const frame = heading.locator("..").locator("..");
    // The accessible text sets the layout; the SVG draws each letter before
    // the supersampled canvas takes over the static outline.
    await expect(heading.getByText("Dexter Young", { exact: true })).toHaveCSS(
      "color",
      "rgba(0, 0, 0, 0)",
    );
    const svg = heading.locator("svg");
    await expect(svg).toHaveAttribute("fill", "none");
    await expect(svg).toHaveAttribute("stroke", "currentColor");
    const outlines = svg.locator("path.name-outline");
    await expect(outlines).toHaveCount(11);
    const canvas = heading.locator("canvas[data-painted]");
    await expect(canvas).toBeVisible();
    const painted = () =>
      canvas.evaluate((element: HTMLCanvasElement) => {
        const box = element.getBoundingClientRect();
        return (
          element.width === Math.round(box.width * devicePixelRatio) &&
          element.height === Math.round(box.height * devicePixelRatio) &&
          element
            .getContext("2d")!
            .getImageData(0, 0, element.width, element.height)
            .data.some((value, index) => index % 4 === 3 && value > 0)
        );
      });
    await expect.poll(painted).toBe(true);
    const corners = frame.locator(':scope > span[aria-hidden="true"]');
    await expect(corners).toHaveCount(4);

    for (const width of [320, 375, 390, 430, 639, 640, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await heading.scrollIntoViewIfNeeded();
      await expect.poll(painted).toBe(true);
      const stroke = await outlines
        .first()
        .evaluate(
          (path: SVGPathElement) =>
            parseFloat(getComputedStyle(path).strokeWidth) *
            path.getScreenCTM()!.a,
        );
      expect(stroke).toBeCloseTo(1, 0);
      const frameBounds = (await frame.boundingBox())!;
      for (const corner of await corners.all()) {
        const bounds = (await corner.boundingBox())!;
        expect(
          bounds.height,
          `Corner height at ${width}px`,
        ).toBeGreaterThanOrEqual(24);
        expect(bounds.width).toBeGreaterThan(0);
        expect(bounds.y).toBeGreaterThanOrEqual(frameBounds.y);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(
          frameBounds.y + frameBounds.height + 1,
        );
        for (const line of await corner.locator("span").all()) {
          await expect(line).toHaveCSS(
            "transform",
            /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
          );
        }
      }

      const text = await heading.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element.querySelector(".text-transparent")!);
        const bounds = element.getBoundingClientRect();
        const textBounds = range.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          left: textBounds.left,
          right: textBounds.right,
          innerLeft: bounds.left + parseFloat(style.paddingLeft),
          innerRight: bounds.right - parseFloat(style.paddingRight),
        };
      });
      expect(text.left, `Name left edge at ${width}px`).toBeGreaterThanOrEqual(
        text.innerLeft - 1,
      );
      expect(text.right, `Name right edge at ${width}px`).toBeLessThanOrEqual(
        text.innerRight + 1,
      );
      expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
      if (width >= 640) {
        await expect(heading).toHaveCSS(
          "font-size",
          width >= 1024 ? "96px" : "72px",
        );
        expect(frameBounds.height).toBeCloseTo(330, 0);
      } else {
        expect(frameBounds.height).toBeCloseTo(174, 0);
      }
    }
  });
}

test("three complete project rows fit below the mobile introduction", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("h1")).toHaveCSS("font-size", "56px");
  expect(await page.locator("h1").boundingBox()).toEqual({
    x: 8,
    y: 270,
    width: 374,
    height: 82,
  });
  const rows = page.locator('[data-card-key^="mobile-table-"]');
  expect((await rows.first().boundingBox())!.y).toBe(673);
  const third = (await rows.nth(2).boundingBox())!;
  expect(third.y + third.height).toBe(820);
  await expect(rows.nth(2)).toBeInViewport({ ratio: 1 });
});

test("project browsing omits per-project number labels", async ({
  page,
}, info) => {
  await page.goto("/");
  const labels =
    info.project.name === "mobile"
      ? page.locator('button[aria-controls$="-preview"]')
      : page.locator(".project-mini-view-info");
  await expect(labels).toHaveCount(browserProjects.length);
  await expect(labels.getByText(/^\d{2}$/)).toHaveCount(0);
});

test("mobile project previews include their stack and short description", async ({
  page,
}) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    for (const project of browserProjects) {
      const toggle = page.getByRole("button", {
        name: project.title,
        exact: true,
      });
      if ((await toggle.getAttribute("aria-expanded")) !== "true") {
        await toggle.click();
      }
      const panel = page.locator(
        `#${await toggle.getAttribute("aria-controls")}`,
      );
      await expect(panel.locator("p")).toHaveText([
        project.technologies.join(" / "),
        project.summary,
      ]);
      for (const paragraph of await panel.locator("p").all()) {
        await expect(paragraph).toBeVisible();
        expect(
          await paragraph.evaluate(
            (element) => element.scrollWidth <= element.clientWidth,
          ),
        ).toBe(true);
      }
    }
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
  }
});

test("launch experience is primary and owns the outgoing arrow", async ({
  page,
}) => {
  await page.goto("/#project-photo-graph");
  const focusView = page.getByRole("region", {
    name: "Photo Node-Gallery focus view",
  });
  const writeUp = focusView.getByRole("link", {
    name: "write up",
    exact: true,
  });
  const experience = focusView.getByRole("link", {
    name: "Launch experience",
  });

  await expect(writeUp).toHaveClass(/\bbg-transparent\b/);
  await expect(writeUp.locator("svg")).toHaveCount(0);
  await expect(writeUp).toHaveAttribute("href", "/write-ups/photo-graph");
  await expect(
    focusView.getByRole("group", {
      name: "Photo Node-Gallery preview controls",
    }),
  ).toHaveCount(0);
  await expect(experience).toHaveClass(/\bbg-ink\b/);
  await expect(experience.locator("svg")).toHaveCount(1);
  await expect(experience).toHaveAttribute(
    "href",
    "/projects/photo-graph/experience",
  );
});

test("Elliot's source precedes its write-up and the overview preview is scaled to 85%", async ({
  page,
}) => {
  await page.goto("/#project-elliotmairet");
  const focus = page.getByRole("region", { name: "Elliot Mairet focus view" });
  const source = focus.getByRole("link", { name: "View source", exact: true });
  const actions = source.locator("..");
  await expect(actions.getByRole("link")).toHaveText([
    "View source",
    "write up",
    "Launch experience",
  ]);
  const iframe = page.locator(
    '.project-focus-preview--current iframe[title="Elliot Mairet preview"]',
  );
  await expect(iframe).toHaveCSS("transform", "matrix(0.85, 0, 0, 0.85, 0, 0)");
  if (page.viewportSize()!.width >= 640) {
    const sourceBounds = await source.boundingBox();
    const writeUpBounds = await focus
      .getByRole("link", { name: "write up", exact: true })
      .boundingBox();
    expect(sourceBounds!.x + sourceBounds!.width).toBeLessThanOrEqual(
      writeUpBounds!.x,
    );
  }
});

test("the contact hover sweep uses the panel's white in dark mode", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/#contact");
  await waitForProjectRail(page);
  await expect(page.locator("#contact")).toBeFocused();
  const link = page.locator("#contact").getByRole("link", { name: /GitHub/ });
  const sweep = link.locator('span[aria-hidden="true"]').first();
  await expect(sweep).toHaveCSS("background-color", "rgb(235, 235, 235)");
  // Motion's whileFocus uses :focus-visible. Tab from the section to its
  // first link instead of relying on the browser's previous input modality.
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  expect(await link.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  await expect(sweep).toHaveCSS(
    "transform",
    /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
  );
});

test("About keeps every write-up visible on mobile and bounds the desktop list", async ({
  page,
  request,
}, info) => {
  await page.goto("/#about");
  await waitForProjectRail(page);
  const about = page.getByRole("region", { name: "About", exact: true });
  await expect(about).toBeFocused();
  await expect(about.getByRole("heading", { name: "About" })).toBeVisible();
  const introduction = about.locator("[data-about-introduction]");
  await expect(introduction.locator("p")).toHaveCount(3);
  await expect(introduction).toContainText("McGill");
  await expect(introduction).toContainText("As Technical Director");
  const writeUpsHeading = about.getByRole("heading", {
    name: "Write ups",
    level: 3,
  });
  await expect(writeUpsHeading).toBeVisible();
  await expect(writeUpsHeading).toHaveCSS("text-transform", "uppercase");
  await expect(writeUpsHeading.locator("..")).toHaveCSS("text-align", "center");
  const navigation = about.getByRole("navigation", {
    name: "Project write-ups",
  });
  const projects = projectCatalog.filter((project) => project.writeUpHref);
  // Allow 30s for the initial dev compilation, then time keyboard navigation
  // independently with the standard assertion deadline.
  const destination = projects.at(-1)!.writeUpHref!;
  const article = await request.get(destination, { timeout: 30_000 });
  expect(article.status()).toBe(200);
  const links = navigation.getByRole("link");
  await expect(links).toHaveCount(projects.length);
  await expect(links).toHaveText(projects.map((project) => project.title));
  await expect(links.first()).toHaveCSS("justify-content", "flex-end");
  await expect(links.first()).toHaveCSS("text-align", "right");
  await expect(links.first()).toHaveCSS("font-size", "14px");
  await expect(links.first()).toHaveCSS("line-height", "14px");
  await expect(links.first()).toHaveCSS("font-weight", "500");
  await expect(links.first()).toHaveCSS("letter-spacing", "normal");
  for (const [index, project] of projects.entries()) {
    await expect(links.nth(index)).toHaveAttribute(
      "href",
      project.writeUpHref!,
    );
    await expect(links.nth(index)).toContainText(project.title);
  }
  const paragraph = await introduction.boundingBox();
  const frame = about.locator("[data-write-up-frame]");
  const list = await frame.boundingBox();
  const panel = navigation.locator("..");
  const panelBounds = (await panel.boundingBox())!;
  const heading = (await writeUpsHeading.boundingBox())!;
  expect(
    Math.abs(heading.x + heading.width / 2 - list!.x - list!.width / 2),
  ).toBeLessThan(1);
  const ruleWidth = await panel.evaluate((element) =>
    parseFloat(getComputedStyle(element, "::after").borderTopWidth),
  );
  expect(ruleWidth).toBe(1);
  expect(panelBounds.y - list!.y).toBeCloseTo(24, 1);
  expect(heading.y + heading.height).toBeCloseTo(panelBounds.y + ruleWidth, 1);
  await expect(navigation).toHaveCSS("border-top-width", "0px");
  await expect(frame.locator(':scope > span[aria-hidden="true"]')).toHaveCount(
    4,
  );
  const canvasColor = await page
    .locator("main")
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  await expect(writeUpsHeading.locator("..")).toHaveCSS(
    "background-color",
    canvasColor,
  );
  await expect(page.locator("#contact [data-border-label]")).toHaveCount(0);
  await expect(
    page.locator("h1").locator("..").locator("[data-border-label]"),
  ).toHaveCount(0);
  if (info.project.name === "desktop") {
    expect(paragraph!.x + paragraph!.width).toBeLessThan(list!.x);
    expect(Math.abs(paragraph!.width - list!.width)).toBeLessThan(2);
    expect(Math.abs(paragraph!.y - list!.y)).toBeLessThan(2);
    expect(list!.height).toBe(540);
  } else {
    expect(list!.y - paragraph!.y - paragraph!.height).toBeCloseTo(32, 0);
    const height = 48 * projects.length + (projects.length - 1);
    expect(list!.height).toBe(height + 2 * 24);
    await expect(navigation).toHaveCSS("height", `${height}px`);
    const listBounds = (await navigation.boundingBox())!;
    const contactHeading = (await page
      .getByRole("heading", { name: "Contact", exact: true })
      .boundingBox())!;
    expect(
      contactHeading.y - listBounds.y - listBounds.height,
    ).toBeGreaterThanOrEqual(96);
  }
  const writeUpRow = await links.first().boundingBox();
  expect(writeUpRow!.height).toBe(48);
  await expect(links.first()).toHaveCSS("padding-top", "0px");
  await expect(links.first()).toHaveCSS("padding-bottom", "0px");
  await expect(navigation).toHaveCSS("padding-top", "0px");
  await expect(navigation).toHaveCSS(
    "overflow-y",
    info.project.name === "desktop" ? "auto" : "visible",
  );
  if (info.project.name === "desktop") {
    await expect(links.first()).toHaveCSS("padding-right", "12px");
    await expect(navigation.getByRole("button")).toHaveCount(0);
  } else {
    const disclosure = navigation.getByRole("button").first();
    const buttonBounds = (await disclosure.boundingBox())!;
    const firstRowBounds = (await links.first().boundingBox())!;
    const rowBounds = (await navigation.locator("li").first().boundingBox())!;
    expect(buttonBounds.width).toBe(44);
    expect(buttonBounds.height).toBe(48);
    expect(firstRowBounds.x + firstRowBounds.width).toBeCloseTo(
      rowBounds.x + rowBounds.width - 44,
      0,
    );
    await expect(links.first()).toHaveCSS("padding-right", "0px");
    expect(
      await navigation.evaluate(
        (element) => element.scrollHeight === element.clientHeight,
      ),
    ).toBe(true);
  }
  const hasOverflow = await navigation.evaluate(
    (element) => element.scrollHeight > element.clientHeight,
  );
  await navigation.focus();
  await expect(navigation).toBeFocused();
  if (hasOverflow) {
    const labelBeforeScroll = (await writeUpsHeading.boundingBox())!;
    await page.keyboard.press("End");
    await expect
      .poll(() => navigation.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(0);
    const labelAfterScroll = (await writeUpsHeading.boundingBox())!;
    expect(labelAfterScroll.y).toBeCloseTo(labelBeforeScroll.y, 0);
  }
  await links.nth(projects.length - 2).focus();
  await page.keyboard.press("Tab");
  if (info.project.name === "mobile") {
    await expect(
      navigation.getByRole("button").nth(projects.length - 2),
    ).toBeFocused();
    await page.keyboard.press("Tab");
  }
  await expect(links.last()).toBeFocused();
  await expect(links.last()).toBeInViewport();
  const lastRow = navigation.locator(
    `[data-write-up-id="${projects.at(-1)!.id}"]`,
  );
  await expect(lastRow.getByRole("link")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(
    lastRow.getByText(projects.at(-1)!.summary, { exact: true }),
  ).toBeVisible();
  await expect(lastRow.locator("p")).toHaveCSS("text-align", "left");
  await expect(lastRow).toHaveCSS("border-bottom-width", "0px");
  await expect(navigation.locator('[class*="mix-blend"]')).toHaveCount(0);
  await expect(links.last()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(destination);
});

test("write-up synopses expand on hover, keyboard focus and touch without losing title links", async ({
  page,
  request,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/#about");
  await expect(page.locator("#about")).toBeFocused();
  const navigation = page.getByRole("navigation", {
    name: "Project write-ups",
  });
  const projects = projectCatalog.filter((project) => project.writeUpHref);
  // Compile the destination on the disposable dev server before timing the
  // real navigation. This request does not populate the page's router cache.
  expect((await request.get(projects[0].writeUpHref!)).status()).toBe(200);
  const first = navigation.locator(`[data-write-up-id="${projects[0].id}"]`);
  const second = navigation.locator(`[data-write-up-id="${projects[1].id}"]`);
  const firstDisclosure = first.getByRole("button");
  const secondDisclosure = second.getByRole("button");
  if (info.project.name === "mobile") {
    await expect(navigation.getByRole("button")).toHaveCount(projects.length);
    await firstDisclosure.tap();
    await expect(page).toHaveURL("/#about");
    await expect(firstDisclosure).toHaveAttribute("aria-expanded", "true");
    await expect(firstDisclosure).toHaveAccessibleName(
      `Hide ${projects[0].title} synopsis`,
    );
    await expect(
      firstDisclosure.locator('[aria-hidden="true"] > span'),
    ).toHaveCount(1);
  } else {
    await expect(navigation.getByRole("button")).toHaveCount(0);
    await first.getByRole("link").hover();
  }
  await expect(first.getByRole("link")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(
    first.getByText(projects[0].summary, { exact: true }),
  ).toBeVisible();
  await expect(first.getByRole("link")).toHaveAttribute(
    "href",
    projects[0].writeUpHref!,
  );
  if (info.project.name === "mobile") {
    await secondDisclosure.tap();
    await expect(page).toHaveURL("/#about");
  } else {
    await second.getByRole("link").hover();
  }
  await expect(first.getByRole("link")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(second.getByRole("link")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect
    .poll(() =>
      second
        .locator('[id^="write-up-synopsis-"]')
        .evaluate(
          (element) =>
            Math.abs(element.clientHeight - element.scrollHeight) < 1,
        ),
    )
    .toBe(true);
  await expect(navigation.locator('a[aria-expanded="true"]')).toHaveCount(1);
  if (info.project.name === "desktop") {
    // Animated rows must not keep sending hover events during keyboard checks.
    await page.mouse.move(0, 0);
  }
  await navigation.focus();
  await page.keyboard.press("Tab");
  await expect(first.getByRole("link")).toBeFocused();
  await expect(first.getByRole("link")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await first.getByRole("link").press("Space");
  await expect(first.getByRole("link")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  if (info.project.name === "mobile") {
    await page.keyboard.press("Tab");
    await expect(firstDisclosure).toBeFocused();
    await expect(firstDisclosure).toHaveAttribute("aria-expanded", "false");
    await firstDisclosure.press("Space");
    await expect(firstDisclosure).toHaveAttribute("aria-expanded", "true");
    await firstDisclosure.press("Enter");
    await expect(firstDisclosure).toHaveAttribute("aria-expanded", "false");
    await expect(
      firstDisclosure.locator('[aria-hidden="true"] > span'),
    ).toHaveCount(2);
    await first.getByRole("link").tap();
  } else {
    await first.getByRole("link").press("Enter");
  }
  await expect(page).toHaveURL(new RegExp(`${projects[0].writeUpHref}$`));
});

test("touch-only large screens retain separate synopsis and navigation actions", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Requires a touch-only context");
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/#about");
  expect(
    await page.evaluate(
      () => window.matchMedia("(hover: none) and (pointer: coarse)").matches,
    ),
  ).toBe(true);
  const project = projectCatalog.find((entry) => entry.writeUpHref)!;
  const navigation = page.getByRole("navigation", {
    name: "Project write-ups",
  });
  await expect(navigation).toHaveCSS("overflow-y", "auto");
  const row = navigation.locator(`[data-write-up-id="${project.id}"]`);
  const disclosure = row.getByRole("button");
  await expect(disclosure).toBeVisible();
  await expect(disclosure).toHaveAttribute("aria-expanded", "false");
  await disclosure.tap();
  await expect(disclosure).toHaveAttribute("aria-expanded", "true");
  await expect(row.getByText(project.summary, { exact: true })).toBeVisible();
  await expect(page).toHaveURL("/#about");
  await disclosure.tap();
  await expect(disclosure).toHaveAttribute("aria-expanded", "false");
  await row.getByRole("link").tap();
  await expect(page).toHaveURL(new RegExp(`${project.writeUpHref}$`));
});

test("keyboard close restores the originating project after changing projects", async ({
  page,
}, info) => {
  await page.goto("/");
  const mobile = info.project.name === "mobile";
  if (mobile)
    await page
      .getByRole("button", { name: "Photo Node-Gallery", exact: true })
      .click();
  const trigger = page.getByRole("button", {
    name: mobile
      ? "Open Photo Node-Gallery focus view"
      : "Show Photo Node-Gallery in focus view",
    exact: true,
  });
  await trigger.focus();
  await trigger.press("Enter");
  const focusView = page.getByRole("region", {
    name: "Photo Node-Gallery focus view",
  });
  await expect(focusView).toBeFocused();
  const previewScroll = await page.evaluate(() => {
    window.scrollBy({ top: 96, behavior: "instant" });
    return window.scrollY;
  });
  await focusView.press("ArrowRight");
  const nextProject =
    browserProjects[
      (browserProjects.findIndex((project) => project.id === "photo-graph") +
        1) %
        browserProjects.length
    ];
  await expect(page).toHaveURL(new RegExp(`#project-${nextProject.id}$`));
  const nextView = page.getByRole("region", {
    name: `${nextProject.title} focus view`,
  });
  await expect(nextView).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(previewScroll);
  await nextView.press("Escape");
  await expect(trigger).toBeFocused();
});

test("back and forward synchronize the focus view and restore focus", async ({
  page,
}, info) => {
  await page.goto("/");
  if (info.project.name === "mobile")
    await page
      .getByRole("button", { name: "Photo Node-Gallery", exact: true })
      .click();
  const trigger = page.getByRole("button", {
    name:
      info.project.name === "mobile"
        ? "Open Photo Node-Gallery focus view"
        : "Show Photo Node-Gallery in focus view",
    exact: true,
  });
  await trigger.focus();
  await trigger.press("Enter");
  await expect(page).toHaveURL(/#project-photo-graph$/);
  await page.goBack();
  await expect(trigger).toBeFocused();
  await page.goForward();
  await expect(
    page.getByRole("region", { name: "Photo Node-Gallery focus view" }),
  ).toBeFocused();
});

test("deep links open the right project and reject messages from the wrong frame", async ({
  page,
}) => {
  await page.goto("/#project-elliotmairet");
  await expect(
    page.getByRole("heading", { name: "Elliot Mairet", exact: true }),
  ).toBeVisible();
  await page.evaluate(() =>
    window.postMessage(
      {
        source: "dextery-preview-navigation",
        type: "open-link",
        href: "https://example.test/untrusted",
      },
      "*",
    ),
  );
  await expect(page).toHaveURL(/#project-elliotmairet$/);
  const currentFrame = page
    .locator(".project-focus-preview--current")
    .frameLocator('iframe[title="Elliot Mairet preview"]');
  await currentFrame.getByRole("button", { name: "Open photograph" }).click();
  await expect(page).toHaveURL("https://elliotmairet.com/photos/test");
});

test("mobile accordion opens another project and close restores its trigger", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Mobile project table only");
  await page.goto("/");
  const row = page.getByRole("button", { name: "bur1alrites", exact: true });
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  const trigger = page.getByRole("button", {
    name: "Open bur1alrites focus view",
    exact: true,
  });
  await trigger.click();
  await page.getByRole("button", { name: "Close project focus" }).focus();
  await page
    .getByRole("button", { name: "Close project focus" })
    .press("Enter");
  await expect(trigger).toBeFocused();
});

test("closing a later desktop project restores visible keyboard focus", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop rail only");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await waitForProjectRail(page);
  const trigger = page.getByRole("button", {
    name: "Show nepobabiesruntheunderground in focus view",
    exact: true,
  });
  await trigger.focus();
  await trigger.press("Enter");
  await expect(
    page.getByRole("region", {
      name: "nepobabiesruntheunderground focus view",
    }),
  ).toBeFocused();
  await page
    .getByRole("region", { name: "nepobabiesruntheunderground focus view" })
    .press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toBeInViewport({ ratio: 0.5 });
});
