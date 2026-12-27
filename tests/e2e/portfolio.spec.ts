import { expect, test } from "@playwright/test";
import { waitForProjectGallery } from "./fixtures/project-rail";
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
      [767, 20],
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
        headerBounds.y + headerBounds.height - (width < 768 ? 7 : 4),
        0,
      );
      expect(tickBounds.height).toBeCloseTo(width < 768 ? 16 : 28, 0);
      expect(tickBounds.y + tickBounds.height).toBeCloseTo(
        headerBounds.y + headerBounds.height + (width < 768 ? 9 : 24),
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
            .locator("#contact ul:visible")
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

test("homepage header exposes only the brand on mobile and keeps the desktop controls", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Site navigation" });
  await expect(
    navigation.getByRole("link", { name: "Dexter Young" }),
  ).toHaveAttribute("href", "/");
  if (isMobile) {
    const brand = navigation.getByRole("link");
    await expect(brand).toHaveCount(1);
    const bounds = (await brand.boundingBox())!;
    expect(bounds.x + bounds.width / 2).toBeCloseTo(
      page.viewportSize()!.width / 2,
      0,
    );
    await expect(navigation.getByRole("button")).toHaveCount(0);
    await expect(navigation.getByRole("checkbox")).toHaveCount(0);
  } else {
    await expect(
      navigation.getByRole("link", { name: "About", exact: true }),
    ).toHaveAttribute("href", "#about");
    await expect(
      navigation.getByRole("checkbox", { name: "Dark mode" }),
    ).toBeVisible();
  }
  await expect(
    navigation.getByRole("link", { name: "Contact", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.locator("#contact").getByRole("heading", { name: "Contact" }),
  ).toBeVisible();
});

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`mobile Contact opens over the article and preserves reading position with ${reducedMotion} motion`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Mobile article header");
    await page.emulateMedia({ reducedMotion });
    await page.goto("/write-ups/bot-or-not");
    const nav = page.locator("main > header > nav");
    const trigger = nav.getByRole("button", { name: "Contact", exact: true });
    const sheet = nav.getByRole("region", { name: "Contact" });
    await expect(nav.getByRole("link")).toHaveCount(1);
    await expect(nav.getByRole("checkbox")).toHaveCount(0);
    await expect(sheet).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 640));
    const position = await page.evaluate(() => window.scrollY);
    expect(position).toBeGreaterThan(0);
    await expect(trigger).toBeInViewport();
    await trigger.tap();
    const links = sheet.getByRole("link");
    await expect(links).toHaveCount(4);
    await expect(sheet).toHaveCSS("background-color", /0\.66\)$/);
    await expect(links.first()).toHaveAttribute(
      "href",
      "https://github.com/TheTexta",
    );
    await expect(links.last()).toHaveAttribute("href", "/Dexter_Young_CV.pdf");
    await expect(page.locator("main > header")).toHaveCSS("height", "32px");
    await page.touchscreen.tap(150, 450);
    await expect(sheet).toBeHidden();
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(links.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.tap();
    await expect(sheet).toBeVisible();
    await trigger.tap();
    await expect(sheet).toBeHidden();
    expect(await page.evaluate(() => window.scrollY)).toBe(position);
    await expect(page).toHaveURL("/write-ups/bot-or-not");
  });
}

test("a mobile contact link receives the tap before the panel closes", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Mobile article header");
  await page.route("**/Dexter_Young_CV.pdf", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>Resume preview</p>" }),
  );
  await page.goto("/write-ups/bot-or-not");
  const nav = page.locator("main > header > nav");
  await nav.getByRole("button", { name: "Contact", exact: true }).tap();
  await nav.getByRole("link", { name: /resume/i }).tap();
  await expect(page).toHaveURL("/Dexter_Young_CV.pdf");
  await expect(page.getByText("Resume preview")).toBeVisible();
});

test("the write-up theme follows mobile system settings and keeps the desktop switch", async ({
  page,
  isMobile,
}) => {
  if (isMobile) {
    await page.goto("/write-ups/bot-or-not");
    for (const colorScheme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator("html")).toHaveCSS("color-scheme", colorScheme);
    }
    return;
  }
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

  await page.setViewportSize({ width: 700, height: 844 });
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  const contact = nav.getByRole("button", { name: "Contact", exact: true });
  await contact.click();
  await expect(nav.locator(":popover-open")).toHaveCount(1);
  await page.setViewportSize({ width: 1024, height: 844 });
  await expect(nav.locator(":popover-open")).toHaveCount(0);
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");

  await nav.getByRole("link", { name: "Index" }).click();
  await expect(page).toHaveURL("/#projects");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(theme).toBeChecked();
});

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`homepage name keeps its frame corners and fits with ${reducedMotion} motion`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const landing = page.locator("#landing-page");
    const heading = landing.getByRole("heading", {
      name: "Dexter Young",
      level: 1,
    });
    const frame = heading.locator("..").locator("..");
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

    for (const width of [320, 375, 390, 430, 639, 640, 767, 768, 1024, 1440]) {
      const height = width === 1024 ? 720 : width === 1440 ? 1080 : 900;
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
      if (width < 768) {
        await expect(landing).toBeHidden();
        await expect(heading).toBeHidden();
        const biography = page.locator("[data-about-introduction]:visible");
        await expect(biography).toBeVisible();
        expect(
          await biography.evaluate(
            (node) => node.getBoundingClientRect().top + window.scrollY,
          ),
        ).toBeCloseTo(32, 0);
        continue;
      }
      await expect(landing).toBeVisible();
      await expect(landing).toHaveCSS("min-height", `${height}px`);
      const landingBounds = (await landing.boundingBox())!;
      expect(landingBounds.height).toBeGreaterThanOrEqual(height);
      const content = (await landing.locator(":scope > div").boundingBox())!;
      expect(content.y + content.height / 2).toBeCloseTo(
        landingBounds.y + landingBounds.height / 2,
        0,
      );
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
      await expect(heading).toHaveCSS(
        "font-size",
        width >= 1024 ? "96px" : "72px",
      );
      expect(frameBounds.height).toBeCloseTo(330, 0);
      expect(frameBounds.x + frameBounds.width / 2).toBeCloseTo(width / 2, 0);
    }
  });
}

test("mobile preserves the original landscape covers and caps portrait height", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await waitForProjectGallery(page);
  const covers = page.locator("#projects [data-project-trigger]");
  await expect(covers).toHaveCount(browserProjects.length);
  for (const [index, project] of browserProjects.entries()) {
    const bounds = (await covers.nth(index).boundingBox())!;
    expect(bounds.x).toBe(40);
    expect(bounds.width).toBe(310);
    const portrait =
      project.id === "bur1alrites" ||
      project.id === "nepobabiesruntheunderground";
    const ratio =
      project.id === "anya-kasuri"
        ? 16 / 9
        : project.posterWidth / project.posterHeight;
    expect(bounds.height).toBeCloseTo(portrait ? 354 : bounds.width / ratio, 0);
  }
  await expect(page.locator("#projects iframe")).toHaveCount(0);
});

test("desktop and mobile use the original project posters and omit index numbers", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await waitForProjectGallery(page);
  const cards = page.locator("#projects article");
  await expect(cards).toHaveCount(browserProjects.length);
  await expect(cards.getByText(/^\d{2}$/)).toHaveCount(0);
  for (const project of browserProjects) {
    const card = page.locator(
      `#projects article[data-project-id="${project.id}"]`,
    );
    await expect(card.locator("h3")).toHaveText(project.title);
    const source = await card
      .locator("[data-project-trigger] img")
      .getAttribute("src");
    const original =
      project.id === "elliotmairet"
        ? "/projects/posters/elliot-mairet.png"
        : (project.previewPosterSrc ?? project.posterSrc);
    expect(decodeURIComponent(source!)).toContain(original);
    if (isMobile) {
      await expect(card).toContainText(project.date);
    } else {
      const details = card.locator(".project-mini-view-info");
      await expect(details).toContainText(project.technologies.join(" / "));
      await expect(details).toContainText(project.summary);
    }
  }
});

test("mobile project details reveal their stack and summary without opening a live frame", async ({
  page,
}) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await waitForProjectGallery(page);
    for (const project of browserProjects) {
      const toggle = page.getByRole("button", {
        name: `${project.title} details`,
        exact: true,
      });
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      const panel = page.locator(
        `[id="${await toggle.getAttribute("aria-controls")}"]`,
      );
      await expect(panel).toBeVisible();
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
      await expect(page.locator("#projects iframe")).toHaveCount(0);
    }
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
  }
});

test("Open leads to the full gallery and Projects returns to the project list", async ({
  page,
  isMobile,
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
    name: "Open",
    exact: true,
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
  if (isMobile) await experience.tap();
  else await experience.press("Enter");
  await expect(page).toHaveURL("/projects/photo-graph/experience");
  const projects = page.getByRole("link", { name: "Projects", exact: true });
  if (isMobile) await projects.tap();
  else await projects.press("Enter");
  await expect(page).toHaveURL("/#projects");
  await waitForProjectGallery(page);
  await expect(page.locator("#projects")).toBeInViewport();
  await expect(focusView).toHaveCount(0);
});

test("Visit opens the live site in place and Back restores the project", async ({
  page,
  isMobile,
}) => {
  await page.goto("/#project-elliotmairet");
  const focus = page.getByRole("region", { name: "Elliot Mairet focus view" });
  const visit = focus.getByRole("link", { name: "Visit", exact: true });
  await expect(
    focus.getByText("elliotmairet.com", { exact: true }),
  ).toBeVisible();
  if (isMobile) await visit.tap();
  else await visit.press("Enter");
  await expect(page).toHaveURL("https://elliotmairet.com/");
  await page.goBack();
  await expect(page).toHaveURL("/#project-elliotmairet");
  await expect(focus).toBeInViewport();
  const close = focus.getByRole("button", {
    name: "All projects",
    exact: true,
  });
  await expect(close).toHaveText("All projects");
  if (isMobile) await close.tap();
  else await close.press("Enter");
  await expect(focus).toHaveCount(0);
  await expect(page.locator("#projects")).toBeInViewport();
});

test("Elliot's source precedes its write-up and the overview preview is scaled to 85%", async ({
  page,
}) => {
  await page.goto("/#project-elliotmairet");
  const focus = page.getByRole("region", { name: "Elliot Mairet focus view" });
  const source = focus.getByRole("link", { name: "View source", exact: true });
  await expect(focus.getByRole("link")).toHaveText([
    "View source",
    "write up",
    "Visit",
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

test("mobile sections share centred headings and align their rules and rows", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await waitForProjectGallery(page);
  for (const width of [320, 390, 767]) {
    await page.setViewportSize({ width, height: 844 });
    const sections = ["#projects", "#write-ups", "#contact"];
    for (const selector of sections) {
      const title = page.locator(selector).getByRole("heading", { level: 2 });
      await expect(title).toBeVisible();
      await expect(title).toHaveCSS("font-size", "12px");
      await expect(title).toHaveCSS("font-weight", "600");
      await expect(title).toHaveCSS("text-align", "center");
      await expect(title).toHaveCSS("text-transform", "uppercase");
      const rules = title
        .locator("..")
        .locator(':scope > span[aria-hidden="true"]');
      const expanded = /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/;
      await expect(rules.first()).toHaveCSS("transform", expanded);
      await expect(rules.last()).toHaveCSS("transform", expanded);
      const [leading, ticks, trailing] = await rules.evaluateAll((nodes) =>
        nodes.map((n) => n.getBoundingClientRect().toJSON()),
      );
      expect(leading.x).toBe(0);
      expect(trailing.right).toBe(width);
      expect(leading.width).toBeCloseTo(trailing.width, 0);
      expect(ticks.x).toBe(20);
      expect(ticks.right).toBe(width - 20);
      expect(ticks.y + ticks.height / 2).toBeCloseTo(
        leading.y + leading.height / 2,
        0,
      );
      expect(ticks.height).toBe(28);
    }
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Dexter Young",
    );
    const bio = (await page
      .locator("[data-about-introduction]:visible")
      .boundingBox())!;
    await expect(
      page.locator(
        "section:has([data-about-introduction]:visible) ~ #projects",
      ),
    ).toHaveCount(1);
    const projects = (await page.locator("#projects").boundingBox())!;
    const articles = (await page.locator("#write-ups").boundingBox())!;
    const contact = (await page.locator("#contact").boundingBox())!;
    expect(projects.y).toBeCloseTo(bio.y + bio.height, 0);
    expect(articles.y).toBeCloseTo(projects.y + projects.height, 0);
    expect(contact.y).toBeCloseTo(articles.y + articles.height, 0);
    for (const selector of ["#write-ups", "#contact"]) {
      const list = page.locator(selector).getByRole("list");
      const row = list.getByRole("link").first();
      const bounds = (await row.boundingBox())!;
      expect(bounds.x).toBe(20);
      expect(bounds.height).toBe(48);
      await expect(row).toHaveCSS("padding-left", "12px");
      await expect(row).toHaveCSS("font-size", "12px");
      for (const side of ["top", "bottom", "left", "right"])
        await expect(list).toHaveCSS(`border-${side}-width`, "0px");
    }
    const links = page.locator("#contact").getByRole("link");
    await expect(links).toHaveCount(4);
    await expect(links.locator(":scope > span:first-child")).toHaveText([
      "GitHub",
      "LinkedIn",
      "Email",
      "Resume",
    ]);
    for (const label of await links
      .locator(":scope > span:first-child")
      .all()) {
      await expect(label).toHaveCSS("font-weight", "600");
      await expect(label).toHaveCSS("text-transform", "uppercase");
    }
  }
});

test("the desktop contact hover sweep uses the panel's white in dark mode", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/#contact");
  await waitForProjectGallery(page);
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
  await waitForProjectGallery(page);
  const about = page.locator("#about");
  await expect(about).toHaveAccessibleName("About");
  const mobile = info.project.name === "mobile";
  await expect(mobile ? page.locator("#write-ups") : about).toBeFocused();
  await expect(about.getByRole("heading", { name: "About" })).toBeVisible({
    visible: !mobile,
  });
  const introduction = page.locator("[data-about-introduction]:visible");
  await expect(introduction.locator("p")).toHaveCount(3);
  await expect(introduction).toContainText("McGill");
  await expect(introduction).toContainText("As Technical Director");
  const writeUpsHeading = about.getByRole("heading", {
    name: "Write ups",
    level: mobile ? 2 : 3,
  });
  await expect(writeUpsHeading).toBeVisible();
  await expect(writeUpsHeading).toHaveCSS("text-transform", "uppercase");
  await expect(
    mobile ? writeUpsHeading : writeUpsHeading.locator(".."),
  ).toHaveCSS("text-align", "center");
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
  await expect(links.first()).toHaveCSS(
    "justify-content",
    mobile ? "flex-start" : "flex-end",
  );
  await expect(links.first()).toHaveCSS(
    "text-align",
    mobile ? "left" : "right",
  );
  await expect(links.first()).toHaveCSS("font-size", mobile ? "12px" : "14px");
  await expect(links.first()).toHaveCSS(
    "line-height",
    mobile ? "12px" : "14px",
  );
  await expect(links.first()).toHaveCSS("font-weight", mobile ? "600" : "500");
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
  await expect(frame).toHaveCSS("border-radius", "0px");
  const list = await frame.boundingBox();
  const panel = navigation.locator("..");
  const panelBounds = (await panel.boundingBox())!;
  const heading = (await writeUpsHeading.boundingBox())!;
  expect(
    Math.abs(heading.x + heading.width / 2 - list!.x - list!.width / 2),
  ).toBeLessThan(1);
  const corners = frame.locator(':scope > span[aria-hidden="true"]');
  await expect(corners).toHaveCount(4);
  await expect(navigation).toHaveCSS("border-top-width", "0px");
  if (mobile) {
    await expect(corners.filter({ visible: true })).toHaveCount(0);
    expect(
      await panel.evaluate(
        (element) => getComputedStyle(element, "::after").display,
      ),
    ).toBe("none");
    expect(panelBounds.y).toBeCloseTo(list!.y, 1);
  } else {
    const ruleWidth = await panel.evaluate((element) =>
      parseFloat(getComputedStyle(element, "::after").borderTopWidth),
    );
    expect(ruleWidth).toBe(1);
    expect(panelBounds.y - list!.y).toBeCloseTo(24, 1);
    expect(heading.y + heading.height).toBeCloseTo(
      panelBounds.y + ruleWidth,
      1,
    );
    const canvasColor = await page
      .locator("main")
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    await expect(writeUpsHeading.locator("..")).toHaveCSS(
      "background-color",
      canvasColor,
    );
  }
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
    const projectsBounds = (await page.locator("#projects").boundingBox())!;
    expect(projectsBounds.y).toBeCloseTo(paragraph!.y + paragraph!.height, 0);
    expect(list!.y - projectsBounds.y - projectsBounds.height).toBeCloseTo(
      66,
      0,
    );
    const height = 48 * projects.length + (projects.length - 1);
    expect(list!.height).toBe(height + 24);
    await expect(navigation).toHaveCSS("height", `${height}px`);
    const listBounds = (await navigation.boundingBox())!;
    const contactHeading = (await page
      .getByRole("heading", { name: "Contact", exact: true })
      .boundingBox())!;
    expect(
      contactHeading.y +
        contactHeading.height / 2 -
        listBounds.y -
        listBounds.height,
    ).toBeCloseTo(24 + 33, 0);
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
    await expect(links.first()).toHaveCSS("padding-right", "12px");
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
  await expect(
    page.locator(info.project.name === "mobile" ? "#write-ups" : "#about"),
  ).toBeFocused();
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
}) => {
  await page.goto("/");
  await waitForProjectGallery(page);
  const trigger = page.getByRole("button", {
    name: "Show Photo Node-Gallery in focus view",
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
}) => {
  await page.goto("/");
  await waitForProjectGallery(page);
  const trigger = page.getByRole("button", {
    name: "Show Photo Node-Gallery in focus view",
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

test("the mobile focus view restores the expanded caption and its originating poster", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Mobile project gallery");
  await page.goto("/");
  await waitForProjectGallery(page);
  const toggle = page.getByRole("button", {
    name: "bur1alrites details",
    exact: true,
  });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const trigger = page.getByRole("button", {
    name: "Show bur1alrites in focus view",
    exact: true,
  });
  await trigger.click();
  await page.getByRole("button", { name: "All projects" }).press("Enter");
  await expect(trigger).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
});

test("closing after a layout change returns to the same project in view", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await waitForProjectGallery(page);
  const trigger = page.getByRole("button", {
    name: "Show nepobabiesruntheunderground in focus view",
  });
  await trigger.press("Enter");
  await expect(page.locator(".project-focus-view")).toBeFocused();
  await page.setViewportSize({ width: isMobile ? 1024 : 390, height: 844 });
  await expect(page.locator("main > header").getByRole("checkbox")).toBeVisible(
    { visible: isMobile },
  );
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toBeInViewport({ ratio: 0.5 });
});

test("closing a later desktop project restores visible keyboard focus", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop rail only");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await waitForProjectGallery(page);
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

test("public pages and admin send the site security headers", async ({
  request,
}) => {
  for (const path of ["/", "/write-ups/elliot-mairet", "/admin"]) {
    const response = await request.get(path);
    await expect(response).toBeOK();
    expect(response.headers(), path).toMatchObject({
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "permissions-policy":
        "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
      "x-frame-options": "SAMEORIGIN",
    });
  }
});

test("repeat activation during opening adds one history entry", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await waitForProjectGallery(page);
  const trigger = page.getByRole("button", {
    name: "Show Photo Node-Gallery in focus view",
    exact: true,
  });
  await trigger.focus();
  const added = await trigger.evaluate((button: HTMLButtonElement) => {
    const before = history.length;
    button.click();
    button.click();
    return history.length - before;
  });
  expect(added).toBe(1);
  await expect(page.locator(".project-focus-view")).toBeFocused();
  await page.goBack();
  await expect(trigger).toBeFocused();
});

test("narrow Grailed Plus panel defers the hero until it can display it", async ({
  page,
}) => {
  const hero = page.locator(
    'iframe[title="Grailed Plus product hero preview"]',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#project-grailed-plus");
  await expect(
    page.getByRole("link", { name: "Open the full Grailed Plus site" }),
  ).toBeVisible();
  await expect(hero).toHaveCount(0);
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route("**/grailed-plus?view=hero", async (route) => {
    await promise;
    await route.fulfill({ contentType: "text/html", body: "<p>Hero</p>" });
  });
  const poster = page.locator(
    ".project-focus-preview--current .project-preview-poster",
  );
  try {
    await page.setViewportSize({ width: 1366, height: 860 });
    await expect(hero).toBeVisible();
    await expect(poster).toHaveAttribute("data-ready", "false");
  } finally {
    resolve();
  }
  await expect(poster).toHaveAttribute("data-ready", "true");
});

test("switching previews cancels an unbridged iframe launch", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop retains adjacent previews");
  await page.route("https://elliotmairet.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<button>Visit</button>" }),
  );
  await page.goto("/#project-elliotmairet");
  const frame = page.locator('iframe[title="Elliot Mairet preview"]');
  const visit = frame.contentFrame().getByRole("button", { name: "Visit" });
  await visit.scrollIntoViewIfNeeded();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 100));

  await visit.click();
  await expect(frame).toBeFocused();
  await page.locator(".project-focus-view").press("ArrowRight");
  await expect(
    frame.locator("xpath=ancestor::*[@inert]").first(),
  ).toBeAttached();
  await expect(page).toHaveURL(/#project-bur1alrites$/);
  const next = page.url();
  await page.clock.runFor(750);
  expect(page.url()).toBe(next);
  await expect(page.locator(".project-focus-view")).toBeVisible();
});

test("returning to an unbridged preview does not revive a pending launch", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop retains adjacent previews");
  await page.route("https://elliotmairet.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<button>Visit</button>" }),
  );
  await page.goto("/#project-elliotmairet");
  const frame = page.locator('iframe[title="Elliot Mairet preview"]');
  const visit = frame.contentFrame().getByRole("button", { name: "Visit" });
  await visit.scrollIntoViewIfNeeded();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 100));

  await visit.click({ force: true });
  await expect(frame).toBeFocused();
  const focus = page.locator(".project-focus-view");
  const inactiveFrame = frame.locator("xpath=ancestor::*[@inert]").first();
  await focus.press("ArrowLeft");
  await expect(inactiveFrame).toBeAttached();
  await focus.press("ArrowRight");
  await expect(inactiveFrame).toHaveCount(0);
  await page.clock.runFor(700);
  await expect(page).toHaveURL(/#project-elliotmairet$/);

  await visit.click({ force: true });
  await page.clock.runFor(700);
  await expect(page).toHaveURL("https://elliotmairet.com/");
});

for (const type of ["open-site", "open-link"] as const) {
  test(`retained preview ignores a delayed ${type} while inactive`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Desktop retains adjacent previews");
    const href = "https://elliotmairet.com/photos/test";
    await page.route("https://elliotmairet.com/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `
          <button onclick="setTimeout(openPreview, 100)">Visit</button>
          <script>
            const send = (type, href) =>
              parent.postMessage({ source: "dextery-preview-navigation", type, href }, "*");
            const openPreview = () => send("${type}", "${href}");
            send("ready");
          </script>`,
      }),
    );
    await page.goto("/#project-bur1alrites");
    const frame = page.locator('iframe[title="Elliot Mairet preview"]');
    const inactiveFrame = frame.locator("xpath=ancestor::*[@inert]").first();
    await expect(inactiveFrame).toBeAttached();
    await expect(frame).toHaveAttribute(
      "data-preview-navigation-ready",
      "true",
    );

    const focus = page.locator(".project-focus-view");
    await focus.press("ArrowLeft");
    const visit = frame.contentFrame().getByRole("button", { name: "Visit" });
    await visit.scrollIntoViewIfNeeded();
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 100));
    await visit.click({ force: true });
    await focus.press("ArrowRight");
    await expect(inactiveFrame).toBeAttached();
    await page.clock.runFor(700);
    await expect(page).toHaveURL(/#project-bur1alrites$/);

    await focus.press("ArrowLeft");
    await expect(frame).toHaveAttribute(
      "data-preview-navigation-ready",
      "true",
    );
    await visit.click({ force: true });
    await page.clock.runFor(100);
    await expect(page).toHaveURL(
      type === "open-link" ? href : "https://elliotmairet.com/",
    );
  });
}

test("adjacent Grailed Plus loads its visible side hero and keeps the narrow focused card", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop shows visible side previews");
  await page.setViewportSize({ width: 820, height: 844 });
  let heroRequests = 0;
  await page.route("**/grailed-plus?view=hero", (route) => {
    heroRequests += 1;
    return route.fulfill({ contentType: "text/html", body: "<p>Hero</p>" });
  });
  await page.goto("/#project-grailed-plus");
  const grailed = page.locator('[data-project-preview-id="grailed-plus"]');
  const hero = grailed.locator(
    'iframe[title="Grailed Plus product hero preview"]',
  );
  const card = grailed.getByRole("link", {
    name: "Open the full Grailed Plus site",
  });
  await expect(card).toBeVisible();
  await expect(hero).toHaveCount(0);
  expect(heroRequests).toBe(0);

  const focus = page.locator(".project-focus-view");
  await focus.press("ArrowRight");
  await expect(
    grailed.getByRole("button", { name: "Center Grailed Plus" }),
  ).toBeInViewport();
  await expect(hero.contentFrame().getByText("Hero")).toBeVisible();
  expect(heroRequests).toBe(1);

  await focus.press("ArrowLeft");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("href", "/grailed-plus");
  await expect(hero).toBeHidden();
  await expect(hero).toHaveAttribute("inert", "");
  expect(heroRequests).toBe(1);
});
