import { expect, test, type Locator, type Page } from "@playwright/test";
import { projectCatalog } from "../../app/components/projects/project-catalog";

test.beforeEach(async ({ context }) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
});

test("write-up-only projects stay out of cards and the opening follows owner copy", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  for (const id of ["tvm-discord-bot", "portfolio-design", "bot-or-not"]) {
    await expect(page.locator(`[data-project-id="${id}"]`)).toHaveCount(0);
    await expect(page.locator(`#about a[href="/write-ups/${id}"]`)).toHaveCount(
      1,
    );
    await page.goto(`/write-ups/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page
        .locator("main > header")
        .getByRole("link", { name: "Dexter Young", exact: true }),
    ).toHaveAttribute("href", "/");
    await page.goto("/");
  }
  await expect(
    page.getByText(
      "Multimedia webworks, browser extensions and interactive image systems",
      {
        exact: true,
      },
    ),
  ).toBeVisible({ visible: !isMobile });
  await expect(
    page.getByText(/Computer science student at McGill, graduating/),
  ).toHaveCount(0);
  await expect(
    page.locator("[data-about-introduction]:visible > p"),
  ).toHaveText([
    "I’m a software developer studying computer science at McGill, with a minor in music technology. I’m interested in how software shapes the way people present and explore visual media. My projects include photography galleries organised around colour and node graphs, alongside interactive 3D portfolios.",
    "At TVM, McGill’s student television service, I develop a Discord bot that supports membership and production workflows. As Technical Director, I also manage a CAD $15,000 equipment budget, maintain servers and lead workshops for a community of 150 members.",
    "I’m also interested in making second-hand shopping easier. I develop Grailed Plus, an open-source browser extension that helps shoppers compare resale listings across marketplaces and uses on-device image matching to find similar items.",
  ]);
});

test("portfolio design uses live shared components without changing the article URL", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/write-ups/portfolio-design");
  const article = page.locator("main > article");
  await expect(article.getByRole("heading", { level: 1 })).toHaveText(
    "Portfolio design",
  );
  await expect(article.locator("p p")).toHaveCount(0);
  await expect(
    article.locator(
      'img[src*="portfolio-design/"]:not([src*="/homepage-history/"])',
    ),
  ).toHaveCount(0);
  const frame = article.getByRole("figure", {
    name: "Portfolio frame example",
  });
  await expect(frame).toBeVisible();
  await expect(frame.getByRole("checkbox")).toHaveCount(0);
  const theme = page
    .getByRole("navigation", {
      name: "Portfolio design navigation",
      exact: true,
    })
    .getByRole("checkbox", { name: "Dark mode", exact: true });
  if (info.project.name === "desktop") {
    await expect(theme).toBeVisible();
    const wasChecked = await theme.isChecked();
    await theme.focus();
    await theme.press("Space");
    await expect(theme).toBeChecked({ checked: !wasChecked });
    await expect(page.locator("html")).toHaveClass(
      wasChecked ? /^(?!.*\bdark\b)/ : /\bdark\b/,
    );
    await theme.press("Space");
    await expect(theme).toBeChecked({ checked: wasChecked });
  } else {
    await expect(theme).toBeHidden();
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  }

  const browser = article.getByRole("region", {
    name: "Portfolio project browser example",
  });
  const isolatedCalls = await page.evaluateHandle(() => {
    const calls: string[] = [];
    const watch = (owner: object, name: string) => {
      const original = Reflect.get(owner, name);
      if (typeof original !== "function") return;
      Reflect.set(owner, name, function (this: unknown, ...args: unknown[]) {
        if (name === "scrollTo") {
          // Motion restores the current scroll position while measuring auto
          // height. A no-op is not document navigation by the embedded browser.
          const options = args[0] as ScrollToOptions | number;
          const left =
            typeof options === "number" ? options : (options.left ?? scrollX);
          const top =
            typeof options === "number" ? args[1] : (options.top ?? scrollY);
          if (left === scrollX && top === scrollY) {
            return Reflect.apply(original, this, args);
          }
        }
        calls.push(name);
        return Reflect.apply(original, this, args);
      });
    };
    watch(history, "pushState");
    watch(history, "replaceState");
    watch(document, "startViewTransition");
    watch(window, "scrollTo");
    watch(Element.prototype, "scrollIntoView");
    return calls;
  });
  if (info.project.name === "mobile") {
    await browser
      .getByRole("button", { name: "Photo Node-Gallery", exact: true })
      .click();
  }
  const trigger = browser.getByRole("button", {
    name:
      info.project.name === "mobile"
        ? "Open Photo Node-Gallery focus view"
        : "Show Photo Node-Gallery in focus view",
    exact: true,
  });
  await trigger.focus();
  await trigger.press("Enter");
  const focus = browser.getByRole("region", {
    name: "Photo Node-Gallery focus view",
  });
  await expect(focus).toBeFocused();
  await expect(page).toHaveURL(/\/write-ups\/portfolio-design$/);
  await focus.press("ArrowRight");
  const next = browser.getByRole("region", {
    name: "Elliot Mairet focus view",
  });
  await expect(next).toBeFocused();
  await expect(
    next.getByRole("group", { name: "Elliot Mairet preview controls" }),
  ).toHaveCount(0);
  const description = next
    .locator(".project-focus-detail-layout > div")
    .first();
  const actions = next.locator(".project-focus-actions");
  const descriptionBounds = (await description.boundingBox())!;
  const actionsBounds = (await actions.boundingBox())!;
  expect(descriptionBounds.width).toBeGreaterThan(200);
  expect(actionsBounds.y).toBeGreaterThanOrEqual(
    descriptionBounds.y + descriptionBounds.height,
  );
  await next.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(/\/write-ups\/portfolio-design$/);
  expect(await isolatedCalls.jsonValue()).toEqual([]);
  await isolatedCalls.dispose();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );
  await expect(article.locator(":scope > footer")).toHaveCount(0);
});

test("write-ups separate labelled details and project links with rules above the lead", async ({
  page,
}) => {
  test.setTimeout(120_000);
  for (const project of projectCatalog.filter(
    (project) => project.writeUpHref,
  )) {
    await page.goto(project.writeUpHref!);
    const details = page.locator('dl[aria-label="Project details"]');
    await expect(details).toHaveCSS("display", "grid");
    await expect(details.locator("dt")).toHaveText(["Year", "Role", "Status"]);
    for (const term of await details.locator("dt").all())
      await expect(term).toBeVisible();
    const header = page.locator("[data-write-up-header]");
    const titleBounds = (await header.locator("h1").boundingBox())!;
    const frameBounds = (await header
      .locator("[data-write-up-title]")
      .boundingBox())!;
    const linksBounds = (await header.locator("nav").boundingBox())!;
    const leadBounds = (await header
      .locator("[data-write-up-lead]")
      .boundingBox())!;
    const meta = header.locator("[data-write-up-meta]");
    const metaBounds = (await meta.boundingBox())!;
    const detailsBounds = (await details.boundingBox())!;
    await expect(meta).toHaveCSS("border-top-width", "1px");
    await expect(meta).toHaveCSS("border-bottom-width", "1px");
    await expect(meta.locator("nav")).toHaveCSS("border-top-width", "1px");
    await expect(header.locator("h1")).toHaveCSS("text-align", "center");
    expect(
      Math.abs(
        titleBounds.x +
          titleBounds.width / 2 -
          frameBounds.x -
          frameBounds.width / 2,
      ),
    ).toBeLessThan(1);
    expect(linksBounds.y).toBeGreaterThanOrEqual(
      frameBounds.y + frameBounds.height,
    );
    expect(detailsBounds.y).toBeGreaterThanOrEqual(metaBounds.y);
    expect(linksBounds.y + linksBounds.height).toBeLessThanOrEqual(
      metaBounds.y + metaBounds.height,
    );
    expect(leadBounds.y).toBeGreaterThanOrEqual(
      metaBounds.y + metaBounds.height + 16,
    );
    expect(linksBounds.y).toBeCloseTo(
      detailsBounds.y + detailsBounds.height,
      1,
    );
    expect(linksBounds.width).toBeCloseTo(detailsBounds.width, 1);
    const links = await meta.locator("nav a").evaluateAll((items) =>
      items.map((item) => {
        const { x, y, width, height } = item.getBoundingClientRect();
        return { x, y, width, height };
      }),
    );
    expect(links.length).toBeGreaterThan(0);
    for (const [index, link] of links.entries()) {
      expect(link.height).toBeGreaterThanOrEqual(44);
      if (page.viewportSize()!.width < 768) {
        expect(link.width).toBeCloseTo(linksBounds.width, 1);
        if (index) expect(link.y).toBeGreaterThan(links[index - 1].y);
      } else {
        expect(link.y).toBeCloseTo(links[0].y, 1);
        if (index) expect(link.x).toBeGreaterThan(links[index - 1].x);
      }
    }
    await expect(details.locator("dd").nth(0)).toHaveText(project.date);
    await expect(details.locator("dd").nth(1)).toContainText(project.role);
    await expect(details.locator("dd").nth(2)).toContainText(project.status);
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(
      page.viewportSize()!.width,
    );
  }
});

test("framed write-up titles stay readable on mobile and share larger-screen scaling with the homepage", async ({
  page,
}) => {
  const widths = [320, 390, 640, 768, 1024, 1440];
  const homepageSizes = new Map<number, string>();
  await page.goto("/");
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1000 });
    const homeType = await page
      .locator("#landing-page h1")
      .evaluate((title) => ({
        fontSize: getComputedStyle(title).fontSize,
        lineHeight: getComputedStyle(title).lineHeight,
      }));
    homepageSizes.set(width, homeType.fontSize);
    expect(homeType.lineHeight).toBe(homeType.fontSize);
  }
  for (const project of projectCatalog.filter(
    (project) => project.writeUpHref,
  )) {
    await page.goto(project.writeUpHref!);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 });
      const dimensions = await page
        .locator("[data-write-up-title]")
        .evaluate((frame) => {
          const title = frame.querySelector("h1")!;
          const frameBounds = frame.getBoundingClientRect();
          const titleBounds = title.getBoundingClientRect();
          return {
            inset: frameBounds.x,
            fontSize: getComputedStyle(title).fontSize,
            lineHeight: getComputedStyle(title).lineHeight,
            fitsText: title.scrollWidth <= title.clientWidth,
            fitsFrame:
              titleBounds.top >= frameBounds.top &&
              titleBounds.bottom <= frameBounds.bottom,
            centreOffset: Math.abs(
              titleBounds.x +
                titleBounds.width / 2 -
                frameBounds.x -
                frameBounds.width / 2,
            ),
            pageOverflows: document.body.scrollWidth > innerWidth,
          };
        });
      expect(dimensions, `${project.title} at ${width}px`).toMatchObject({
        fitsText: true,
        fitsFrame: true,
        pageOverflows: false,
      });
      if (width < 768) {
        expect(dimensions.inset).toBeGreaterThanOrEqual(width < 640 ? 20 : 32);
        expect(parseFloat(dimensions.fontSize)).toBeLessThanOrEqual(40);
      } else {
        expect(dimensions.fontSize).toBe(homepageSizes.get(width));
      }
      expect(dimensions.centreOffset).toBeLessThan(1);
      expect(dimensions.lineHeight).toBe(dimensions.fontSize);
      if (project.id === "portfolio-design") {
        const example = page.getByRole("figure", {
          name: "Portfolio frame example",
        });
        await expect(example.locator(".framed-title")).toHaveCSS(
          "font-size",
          homepageSizes.get(width)!,
        );
      }
    }
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`shared navigation focus is visible in ${colorScheme}`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ colorScheme });
    const expectRing = async (target: Locator) => {
      await expect(target).toHaveCSS("outline-style", "solid");
      await expect(target).toHaveCSS("outline-width", "1px");
      await expect(target).toHaveCSS("outline-offset", "3px");
      await expect(target).toHaveCSS(
        "outline-color",
        colorScheme === "dark" ? "rgb(235, 235, 235)" : "rgb(0, 0, 0)",
      );
      const bounds = (await target.boundingBox())!;
      expect(bounds.y - 4).toBeGreaterThanOrEqual(0);
      expect(bounds.y + bounds.height + 4).toBeLessThan(31);
    };
    for (const path of ["/", "/write-ups/photo-graph"]) {
      await page.goto(path);
      const nav = page.locator("main > header > nav");
      await page.keyboard.press("Tab");
      const brand = nav.getByRole("link").first();
      await expect(brand).toBeFocused();
      await expectRing(brand);
      if (info.project.name === "desktop") {
        if (path === "/") {
          await page.locator("#about").scrollIntoViewIfNeeded();
        }
        const directory = nav.locator('[aria-label="Directory"]');
        await expect(directory.getByRole("link").first()).toBeVisible();
        for (const segment of await directory.getByRole("link").all()) {
          await page.keyboard.press("Tab");
          await expect(segment).toBeFocused();
          await expectRing(directory);
          await expect
            .poll(() =>
              segment.evaluate((el) => getComputedStyle(el, "::after").opacity),
            )
            .toBe("1");
        }
      }
      if (info.project.name === "mobile") {
        if (path !== "/") {
          await page.keyboard.press("Tab");
          const contact = nav.getByRole("button", {
            name: "Contact",
            exact: true,
          });
          await expect(contact).toBeFocused();
          await expectRing(contact);
        }
        continue;
      }
      await page.keyboard.press("Tab");
      const section = nav.getByRole("link", {
        name: path === "/" ? "About" : "Index",
        exact: true,
      });
      await expect(section).toBeFocused();
      await expectRing(section);

      await page.keyboard.press("Tab");
      const theme = nav.getByRole("checkbox");
      await expect(theme).toBeFocused();
      await expectRing(theme.locator(".."));
    }
  });
}

test("Contact deep links move the next keyboard step to contact actions", async ({
  page,
}) => {
  for (const hash of ["#contact", "#project-photo-graph"]) {
    await page.goto(`/${hash}`);
    if (hash !== "#contact") {
      await expect(page.locator(".project-focus-view")).toBeVisible();
      await page.evaluate(() => {
        window.location.hash = "contact";
      });
    }
    await expect(page.locator("#contact")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#contact a:visible").first()).toBeFocused();
    for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
    await expect(
      page.locator('#contact a[href="/Dexter_Young_CV.pdf"]:visible'),
    ).toBeFocused();
  }
});

test("marketplace demos omit the removed banner and retain recording credits", async ({
  page,
}) => {
  await page.goto("/grailed-plus#feature-market-compare");
  const notes = page.getByText(/Interactive demo using sample listings/);
  await expect(notes).toHaveCount(0);
  await expect(page.getByText(/Built on.*RVRX\/grailed-plus/)).toHaveCount(0);
  const recordingNote = page.locator("#feature-market-compare p").filter({
    hasText: "A recorded example using sample listings—not a live search.",
  });
  await expect(recordingNote).toHaveCount(1);
  await expect(
    recordingNote.getByRole("link", { name: "Photo credits", exact: true }),
  ).toHaveAttribute(
    "href",
    "/projects/grailed-plus/recorded-demo/photo-credits.html",
  );
  await recordingNote.scrollIntoViewIfNeeded();
  await expect(
    page.locator('#feature-market-compare iframe[src*="recorded-demo/"]'),
  ).toHaveAttribute(
    "aria-describedby",
    (await recordingNote.getAttribute("id"))!,
  );
  for (const frame of await page
    .locator('iframe[title*="sample listings"]:not([src*="recorded-demo/"])')
    .all()) {
    await expect(frame).not.toHaveAttribute("aria-describedby");
  }
  await expect(
    page.getByRole("link", { name: "Engineering case study", exact: true }),
  ).toHaveAttribute("href", "/write-ups/grailed-plus");
});

test("blocked article preview keeps only an accessible direct-open icon", async ({
  page,
  context,
}) => {
  await page.goto("/write-ups/elliot-mairet");
  const preview = page.getByRole("region", {
    name: "Elliot Mairet interactive preview",
  });
  await preview.scrollIntoViewIfNeeded();
  const open = preview.getByRole("link", {
    name: "Open Elliot Mairet directly in a new tab",
    exact: true,
  });
  await expect(open).toHaveAttribute("href", "https://elliotmairet.com/");
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open.locator('img[src$="open-preview.svg"]')).toHaveCount(1);
  await expect(open).toHaveText("");
  await expect(preview.getByRole("button")).toHaveCount(0);
  await expect(preview.locator("details")).toHaveCount(0);
  await open.focus();
  await expect(open).toBeFocused();
  await context.route("https://elliotmairet.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Archive opened directly</h1>",
    }),
  );
  const popupPromise = context.waitForEvent("page");
  await open.press("Enter");
  const popup = await popupPromise;
  await expect(
    popup.getByRole("heading", { name: "Archive opened directly" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/write-ups\/elliot-mairet$/);
  await popup.close();
});

for (const failure of ["failed HEAD", "delayed frame load"] as const) {
  test(`a working iframe stays interactive after ${failure}`, async ({
    page,
    context,
  }) => {
    let release = () => {};
    const delayedImage = new Promise<void>((resolve) => {
      release = resolve;
    });
    const headRequests: string[] = [];
    await context.route("https://elliotmairet.com/**", async (route) => {
      if (new URL(route.request().url()).pathname === "/slow-image") {
        await delayedImage;
        return route.fulfill({ status: 204 });
      }
      if (route.request().method() === "HEAD") {
        headRequests.push(route.request().url());
        return failure === "failed HEAD"
          ? route.abort()
          : route.fulfill({ status: 200 });
      }
      return route.fulfill({
        contentType: "text/html",
        body: `<button onclick="this.textContent='Still interactive'">Preview action</button>${
          failure === "delayed frame load"
            ? '<img src="/slow-image" alt="" />'
            : ""
        }`,
      });
    });
    try {
      if (failure === "delayed frame load") await page.clock.install();
      await page.goto("/write-ups/elliot-mairet", {
        waitUntil: "domcontentloaded",
      });
      const preview = page.getByRole("region", {
        name: "Elliot Mairet interactive preview",
      });
      await preview.scrollIntoViewIfNeeded();
      const frame = preview.frameLocator("iframe");
      await expect(
        frame.getByRole("button", { name: "Preview action" }),
      ).toBeVisible();
      if (failure === "delayed frame load") {
        await page.clock.fastForward(8_500);
      }
      await expect(preview.getByRole("status")).toHaveCount(0);
      expect(headRequests).toEqual([]);
      await frame.getByRole("button", { name: "Preview action" }).click();
      await expect(
        frame.getByRole("button", { name: "Still interactive" }),
      ).toBeVisible();
      await expect(
        preview.getByRole("link", {
          name: "Open Elliot Mairet directly in a new tab",
        }),
      ).toBeVisible();
      if (failure === "delayed frame load") {
        release();
        await expect(preview.getByRole("status")).toHaveCount(0);
      }
    } finally {
      release();
    }
  });
}

test("full graph labels both exits and reveals keyboard browsing on focus", async ({
  page,
  context,
}) => {
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({
      json: {
        nodes: ["first", "related"].map((id) => ({
          id,
          sourceUrl: "/projects/posters/elliot-mairet.png",
          baseSize: 100,
          aspectRatio: 1.6,
          hasKnownAspectRatio: true,
          layerNoise: 0,
          w: 160,
          h: 100,
          renderArea: 16000,
        })),
        links: [
          { source: "first", target: "related", value: 0.8, baseValue: 0.8 },
        ],
      },
    }),
  );
  await page.goto("/projects/photo-graph/experience");
  const graph = page.getByRole("region", {
    name: "Interactive photograph graph",
  });
  await expect(graph.locator("canvas").first()).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  const browse = graph.locator("summary", { hasText: "Browse photographs" });
  await expect(graph.locator("details")).toHaveCount(1);
  await expect(page.getByLabel("Select a photograph")).toHaveCount(1);
  await expect(graph.locator("details")).toHaveCSS("width", "1px");
  await browse.focus();
  await expect(browse).toBeFocused();
  await expect(browse).toHaveCSS("outline-style", "solid");
  expect((await browse.boundingBox())!.width).toBeGreaterThan(100);
  const projects = page.getByRole("link", { name: "Projects", exact: true });
  const writeUp = page.getByRole("link", { name: "Write-up", exact: true });
  await expect(projects).toHaveText("Projects");
  await expect(projects).toHaveAttribute("href", "/#projects");
  await expect(writeUp).toHaveText("Write-up");
  await expect(writeUp).toHaveAttribute("href", "/write-ups/photo-graph");
  await projects.focus();
  await expect(projects).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await expect(writeUp).toBeFocused();
  await expect(writeUp).toHaveCSS("outline-style", "solid");
  await writeUp.press("Enter");
  await expectPhotoGraphArticle(page);
});

test("embedding refusal retains a direct-open recovery path", async ({
  page,
  context,
}) => {
  await context.route("https://elliotmairet.com/**", (route) =>
    route.fulfill({
      headers: {
        "x-frame-options": "DENY",
        "content-security-policy": "frame-ancestors 'none'",
      },
      contentType: "text/html",
      body: "<h1>Archive</h1>",
    }),
  );
  await page.goto("/write-ups/elliot-mairet");
  const preview = page.getByRole("region", {
    name: "Elliot Mairet interactive preview",
  });
  await preview.scrollIntoViewIfNeeded();
  const open = preview.getByRole("link", {
    name: "Open Elliot Mairet directly in a new tab",
    exact: true,
  });
  await expect(open).toBeVisible();
  await open.focus();
  await expect(open).toBeFocused();
  await expect(open).toHaveCSS("width", "48px");
  await expect(open).toHaveCSS("height", "48px");
  const controls = preview.getByRole("group", {
    name: "Elliot Mairet preview controls",
  });
  await expect(
    controls.getByText("Elliot Mairet", { exact: true }),
  ).toBeVisible();
  const mediaBounds = (await preview
    .locator(":scope > div")
    .first()
    .boundingBox())!;
  const controlsBounds = (await controls.boundingBox())!;
  expect(controlsBounds.y).toBeGreaterThanOrEqual(
    mediaBounds.y + mediaBounds.height - 1,
  );
  await expect(preview.locator("details")).toHaveCount(0);
  await expect(preview.getByRole("button")).toHaveCount(0);
});

test("graph settings leave both return links accessible at narrow and wide sizes", async ({
  page,
}) => {
  for (const [width, height] of [
    [320, 844],
    [390, 844],
    [844, 390],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/projects/photo-graph/experience");
    const nav = page.getByRole("navigation", { name: "Photo graph controls" });
    const projects = nav.getByRole("link", { name: "Projects", exact: true });
    const writeUp = nav.getByRole("link", { name: "Write-up", exact: true });
    const controls = page.getByRole("button", {
      name: "Open graph controls",
      exact: true,
    });
    await expect(projects).toBeInViewport({ ratio: 1 });
    await expect(writeUp).toBeInViewport({ ratio: 1 });
    await expect(controls).toBeVisible();
    const links = (await nav.boundingBox())!;
    const panel = page
      .getByRole("checkbox", { name: "Show connecting lines", exact: true })
      .locator("../..");
    const row = (await panel.boundingBox())!;
    expect(links.x).toBeGreaterThanOrEqual(0);
    expect(links.x + links.width).toBeLessThanOrEqual(width);
    expect(row.x).toBeGreaterThanOrEqual(8);
    expect(row.x).toBeLessThanOrEqual(9);
    if (width <= 390) {
      expect(links.y + links.height + 8).toBeLessThanOrEqual(row.y);
    } else {
      expect(row.y).toBeGreaterThanOrEqual(8);
      expect(row.y).toBeLessThanOrEqual(9);
      expect(Math.abs(row.y - links.y)).toBeLessThanOrEqual(1);
      expect(row.x + row.width + 8).toBeLessThanOrEqual(links.x);
    }
    await controls.click();
    await expect(
      page.getByRole("button", { name: "Close graph controls", exact: true }),
    ).toBeVisible();
    expect((await panel.boundingBox())!.y).toBe(row.y);
    await projects.click({ trial: true });
    await writeUp.click();
    await expectPhotoGraphArticle(page);
  }
});

async function expectPhotoGraphArticle(page: Page) {
  await page.waitForURL(/\/write-ups\/photo-graph$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Photo Node-Gallery" }),
  ).toBeVisible();
}

test("larger text keeps graph navigation and the last setting in reach", async ({
  page,
}) => {
  await page.goto("/projects/photo-graph/experience");
  await page.addStyleTag({ content: "html { font-size: 20px; }" });
  const nav = page.getByRole("navigation", { name: "Photo graph controls" });
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(nav).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 667, height: 375 });
  await page.getByRole("button", { name: "Open graph controls" }).click();
  const last = page.getByRole("slider").last();
  await last.focus();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(nav).toBeInViewport({ ratio: 1 });
});
