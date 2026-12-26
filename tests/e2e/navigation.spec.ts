import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  browserProjects,
  projectCatalog,
} from "../../app/components/projects/project-catalog";
import {
  LEGACY_WRITE_UP_REDIRECTS,
  PROJECT_ROUTES,
} from "../../app/components/projects/project-routes";
import { SITE_ORIGIN } from "../../lib/site-config";
import { inspectHtml } from "../../scripts/seo/indexing-checks";
import {
  waitForProjectGallery,
  waitForProjectRail,
} from "./fixtures/project-rail";

const writeUps = browserProjects.filter((project) => project.writeUpHref);

test.beforeEach(async ({ context }) => {
  // Keep navigation geometry independent of the separately tested demo resize.
  await context.route(
    "**/projects/grailed-plus/recorded-demo/index.html*",
    (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<p>Recorded comparison preview</p>",
      }),
  );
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

async function expectHome(page: Page) {
  await expect(page).toHaveURL("/");
  // The brand link loads a new document, even from a homepage fragment.
  // Its URL commits before the browser finishes loading the client scripts.
  await page.waitForLoadState("load", { timeout: 5000 });
  await expect(page.locator(".project-focus-view")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await waitForProjectGallery(page);
  await expect(page.locator("#projects [data-project-trigger]")).toHaveCount(
    browserProjects.length,
  );
}

async function activateHeaderLink(
  page: Page,
  link: Locator,
  isMobile: boolean,
) {
  if (!isMobile) return link.click();
  await page.keyboard.press("Tab");
  await link.focus();
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport();
  await link.press("Enter");
}

for (const path of [
  "/",
  "/?navigation=test",
  "/portfolio",
  "/portfolio?navigation=test",
]) {
  test(`${path} renders the homepage without a redirect and declares the root canonical`, async ({
    request,
  }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers().location).toBeUndefined();
    const html = inspectHtml(await response.text());
    expect(html.headCanonicals.map((href) => new URL(href).href)).toEqual([
      `${SITE_ORIGIN}/`,
    ]);
    expect(html.canonicals.map((href) => new URL(href).href)).toEqual([
      `${SITE_ORIGIN}/`,
    ]);
    expect(html.headings).toContain("Dexter Young");
    expect(html.links).toContain("/");
    expect(html.links.some((href) => /^\/portfolio(?:[?#]|$)/.test(href))).toBe(
      false,
    );
  });
}

test("the legacy homepage preserves query and project-hash links while home navigation uses the root", async ({
  page,
  isMobile,
}) => {
  await page.goto("/portfolio?navigation=legacy#project-photo-graph");
  await expect(page).toHaveURL(
    "/portfolio?navigation=legacy#project-photo-graph",
  );
  await expect(page.locator(".project-focus-view")).toBeVisible();
  const home = page
    .getByRole("navigation", { name: "Site navigation" })
    .getByRole("link", { name: "Dexter Young", exact: true });
  await expect(home).toHaveAttribute("href", "/");
  await activateHeaderLink(page, home, isMobile);
  await expectHome(page);
});

test("navigation cancels superseded transitions and keeps the latest hash and focus", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const state = { started: 0, skipped: 0 };
    Object.assign(window, { navigationTransitions: state });
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: (update: () => void) => {
        state.started += 1;
        // Native view-transition updates run asynchronously, outside React effects.
        const updateCallbackDone = Promise.resolve().then(update);
        let finish: () => void;
        const finished = new Promise<void>((resolve) => {
          finish = resolve;
        });
        return {
          ready: Promise.reject(new DOMException("Superseded", "AbortError")),
          updateCallbackDone,
          finished,
          skipTransition: () => {
            state.skipped += 1;
            finish();
          },
        };
      },
    });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?navigation=test#project-photo-graph");
  await expect(page.locator(".project-focus-view")).toBeFocused();
  // Dispatch consecutive hash navigations before waiting for transition completion.
  await page.evaluate(() => {
    window.history.replaceState({}, "", "#project-elliotmairet");
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.history.replaceState({}, "", "#project-grailed-plus");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page).toHaveURL(/\?navigation=test#project-grailed-plus$/);
  await expect(
    page.getByRole("region", { name: "Grailed Plus focus view" }),
  ).toBeFocused();
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { navigationTransitions: { skipped: number } })
          .navigationTransitions.skipped,
    ),
  ).toBeGreaterThanOrEqual(2);
  await page
    .getByRole("button", { name: "Close project focus", exact: true })
    .press("Enter");
  await expect(page).toHaveURL("/?navigation=test");
  await expect(page.locator("#projects")).toBeFocused();
  expect(errors).toEqual([]);
});

test("embedded navigation leaves document history alone and restores its originating trigger", async ({
  page,
}, info) => {
  await page.goto("/write-ups/portfolio-design");
  await waitForProjectRail(page);
  const browser = page.getByRole("region", {
    name: "Portfolio project browser example",
    exact: true,
  });
  if (info.project.name === "mobile") {
    const row = browser.getByRole("button", {
      name: "Photo Node-Gallery",
      exact: true,
    });
    if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
  }
  const trigger = browser.getByRole("button", {
    name:
      info.project.name === "mobile"
        ? "Open Photo Node-Gallery focus view"
        : "Show Photo Node-Gallery in focus view",
    exact: true,
  });
  await trigger.focus();
  const before = await page.evaluate(() => ({
    href: location.href,
    historyLength: history.length,
  }));
  await trigger.press("Enter");
  await expect(browser.locator(".project-focus-view")).toBeFocused();
  await browser.locator(".project-focus-view").press("ArrowRight");
  const nextProject =
    browserProjects[
      (browserProjects.findIndex((project) => project.id === "photo-graph") +
        1) %
        browserProjects.length
    ];
  await expect(
    browser.getByRole("region", {
      name: `${nextProject.title} focus view`,
      exact: true,
    }),
  ).toBeFocused();
  await browser.locator(".project-focus-view").press("Escape");
  await expect(trigger).toBeFocused();
  expect(
    await page.evaluate(() => ({
      href: location.href,
      historyLength: history.length,
    })),
  ).toEqual(before);
});

// The legacy #about link should still land readers on the article list.
function sectionTarget(page: Page, id: string) {
  return page.locator(
    id === "about" && page.viewportSize()!.width < 768
      ? "#write-ups"
      : `#${id}`,
  );
}

async function expectSection(page: Page, id: string) {
  await expect(page).toHaveURL(new RegExp(`#${id}$`));
  await expect(page.locator(".project-focus-view")).toHaveCount(0);
  await expect(sectionTarget(page, id)).toHaveCSS("outline-style", "none");
  await expect
    .poll(() =>
      sectionTarget(page, id).evaluate((element) => {
        const top = element.getBoundingClientRect().top + window.scrollY;
        const margin = parseFloat(getComputedStyle(element).scrollMarginTop);
        const max = document.documentElement.scrollHeight - window.innerHeight;
        return Math.abs(
          window.scrollY - Math.min(max, Math.max(0, top - margin)),
        );
      }),
    )
    .toBeLessThan(2);
}

test("direct section links focus their target without stealing descendant focus", async ({
  page,
}) => {
  for (const id of ["about", "contact"]) {
    await page.goto(`/#${id}`);
    const section = sectionTarget(page, id);
    await expect(section).toBeFocused();
    const link = section.getByRole("link").first();
    await link.focus();
    await page.evaluate(() => {
      window.dispatchEvent(new Event("hashchange"));
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(link).toBeFocused();
  }
});

test("article return links do not highlight section targets", async ({
  page,
  isMobile,
}) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    if (isMobile) {
      await page.goto("/write-ups/tvm-discord-bot");
      await page
        .getByRole("link", { name: "Dexter Young", exact: true })
        .press("Enter");
      await expectHome(page);
    } else {
      for (const [article, label, target] of [
        ["tvm-discord-bot", "write-ups", "about"],
        ["elliot-mairet", "Index", "projects"],
      ]) {
        await page.goto(`/write-ups/${article}`);
        const link = page.getByRole("link", { name: label, exact: true });
        await link.focus();
        await link.press("Enter");
        await expectSection(page, target);
        const section = sectionTarget(page, target);
        await section.focus();
        await expect(section).toBeFocused();
        await expect(section).toHaveCSS("outline-style", "none");
      }
    }
    const headerLink = page
      .getByRole("navigation", { name: "Site navigation" })
      .getByRole("link", {
        name: isMobile ? "Dexter Young" : "About",
        exact: true,
      });
    await headerLink.focus();
    await expect(headerLink).toHaveCSS("outline-style", "solid");
    await expect(headerLink).toHaveCSS("outline-width", "1px");
    await expect(headerLink).toHaveCSS("outline-offset", "3px");
  }
});

test("the mobile brand remains pinned and returns home after scrolling", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Touch navigation");
  await page.goto("/");
  await expectHome(page);
  const nav = page.getByRole("navigation", { name: "Site navigation" });
  await expect(
    nav.getByRole("link", { name: "About", exact: true }),
  ).toHaveCount(0);
  const home = nav.getByRole("link", { name: "Dexter Young", exact: true });
  await page.evaluate(() => window.scrollTo({ top: 650, behavior: "instant" }));
  await expect(home).toBeInViewport();
  const point = await home.evaluate((link) => {
    const box = link.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    return { x, y, hit: link.contains(document.elementFromPoint(x, y)) };
  });
  expect(point.hit).toBe(true);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.touchscreen.tap(point.x, point.y);
  await expectHome(page);
});

test("the home brand resets project focus, section scroll, and history", async ({
  page,
  isMobile,
}) => {
  for (const hash of ["", "#about", "#contact", "#project-elliotmairet"]) {
    await page.goto(`/${hash}`);
    if (!hash) await waitForProjectGallery(page);
    if (hash === "#about" || hash === "#contact") {
      await expect(sectionTarget(page, hash.slice(1))).toBeFocused();
      await expectSection(page, hash.slice(1));
    }
    if (!hash)
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    if (hash.startsWith("#project-"))
      await expect(page.locator(".project-focus-view")).toBeVisible();
    else if (hash)
      await expect(sectionTarget(page, hash.slice(1))).toBeFocused();
    const home = page
      .getByRole("navigation", { name: "Site navigation" })
      .getByRole("link", { name: "Dexter Young", exact: true });
    await activateHeaderLink(page, home, isMobile);
    await expectHome(page);
    if (!hash) continue;
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
    if (hash.startsWith("#project-"))
      await expect(page.locator(".project-focus-view")).toBeVisible();
    await page.goForward();
    await expectHome(page);
  }
});

test("the directory projects link resets the focused homepage", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Directory is desktop-only");
  await page.goto("/#project-elliotmairet");
  await expect(page.locator(".project-focus-view")).toBeVisible();
  await page
    .locator('[aria-label="Directory"]')
    .getByRole("link", { name: "projects", exact: true })
    .click();
  await expectSection(page, "projects");
});

test("the homepage directory shows the section rather than individual project names", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Directory is desktop-only");
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/#project-photo-graph");
  const directory = page.locator('main > header [aria-label="Directory"]');
  await expect(
    directory.getByRole("link", { name: "projects", exact: true }),
  ).toHaveAttribute("href", PROJECT_ROUTES.portfolioProjects);
  await page.locator(".project-focus-view").press("ArrowRight");
  await expect(
    directory.getByRole("link", { name: "projects", exact: true }),
  ).toHaveAttribute("href", PROJECT_ROUTES.portfolioProjects);
  await page.locator(".project-focus-view").press("Escape");
  await expect(
    directory.getByRole("link", { name: "projects", exact: true }),
  ).toHaveAttribute("href", PROJECT_ROUTES.portfolioProjects);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(directory).toBeEmpty();
});

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`About link leaves project focus at the requested section with ${reducedMotion} motion`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "About is desktop-only");
    await page.emulateMedia({ reducedMotion });
    await page.goto("/#project-elliotmairet");
    await expect(page.locator(".project-focus-view")).toBeVisible();
    const about = page
      .getByRole("navigation", { name: "Site navigation" })
      .getByRole("link", { name: "About", exact: true });
    await activateHeaderLink(page, about, isMobile);
    await expectSection(page, "about");
    await page.goBack();
    await expect(page).toHaveURL(/#project-elliotmairet$/);
    await expect(page.locator(".project-focus-view")).toBeVisible();
  });
}

for (const project of writeUps) {
  test(`${project.title} write-up returns to its project, the index, and home`, async ({
    page,
    isMobile,
    request,
  }) => {
    // Compile the destination on the dev server before timing keyboard navigation.
    if (!project.writeUpHref) throw new Error("Missing write-up route");
    const article = await request.get(project.writeUpHref, { maxRedirects: 0 });
    expect(article.status()).toBe(200);
    const openWriteUp = async () => {
      const focusView = page.getByRole("region", {
        name: `${project.title} focus view`,
        exact: true,
      });
      // Deep-link initialization restores focus/scroll in a RAF. Wait for that
      // before activating the link through native keyboard navigation.
      await expect(focusView).toBeFocused();
      const link = focusView.getByRole("link", {
        name: "write up",
        exact: true,
      });
      await link.focus();
      await expect(link).toBeFocused();
      await page.keyboard.press("Enter");
    };
    await page.goto(`/#project-${project.id}`);
    await openWriteUp();
    await expect(page).toHaveURL(new RegExp(`${project.writeUpHref}$`));
    await expect(page.locator("article > footer")).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`#project-${project.id}$`));
    await expect(
      page.getByRole("region", { name: `${project.title} focus view` }),
    ).toBeVisible();
    await openWriteUp();
    if (isMobile) {
      await expect(
        page.getByRole("button", { name: "Contact", exact: true }),
      ).toBeVisible();
    } else {
      await page.getByRole("link", { name: "Index", exact: true }).click();
      await expectSection(page, "projects");
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`${project.writeUpHref}$`));
    }
    await page
      .getByRole("navigation", {
        name: `${project.title} navigation`,
        exact: true,
      })
      .getByRole("link", { name: "Dexter Young", exact: true })
      .press("Enter");
    await expectHome(page);
  });
}

test("the desktop About link preserves its destination after opening a rail project", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "The mobile header has no About link.",
  );
  await page.goto("/#projects");
  await waitForProjectGallery(page);
  const trigger = page.getByRole("button", {
    name: "Show Photo Node-Gallery in focus view",
    exact: true,
  });
  await trigger.focus();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await trigger.press("Enter");
  await expect(page.locator(".project-focus-view")).toBeFocused();
  await page
    .getByRole("navigation", { name: "Site navigation" })
    .getByRole("link", { name: "About", exact: true })
    .press("Enter");
  await expectSection(page, "about");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("navigation", { name: "Project write-ups" }),
  ).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/#project-photo-graph$/);
  await expect(page.locator(".project-focus-view")).toBeFocused();
  await page.goForward();
  await expectSection(page, "about");
});

test("Grailed Plus header and footer return to a reset homepage", async ({
  page,
}) => {
  for (const selector of ["header", "footer"]) {
    await page.goto("/#project-grailed-plus");
    await page
      .getByRole("region", { name: "Grailed Plus focus view" })
      .getByRole("link", { name: "Launch experience", exact: true })
      .click();
    await expect(page).toHaveURL(/\/grailed-plus$/);
    await page
      .locator(selector)
      .getByRole("link", { name: "dextery.dev", exact: true })
      .click();
    await expectHome(page);
  }
});

test("Grailed Plus experience has a return link to its case study", async ({
  page,
}) => {
  await page.goto("/grailed-plus/experience");
  const returnLink = page.getByRole("link", {
    name: "Return to Grailed Plus case study",
    exact: true,
  });
  await expect(returnLink).toHaveText("Return to Grailed Plus case study");
  await returnLink.click();
  await expect(page).toHaveURL(/\/write-ups\/grailed-plus$/);
});

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`Grailed Plus feature links reach their sections with ${reducedMotion} motion`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    for (const label of [
      "Explore features",
      "Market compare",
      "price intelligence",
      "local currency",
      "dark mode",
    ]) {
      await page.goto("/grailed-plus");
      const link = page.getByRole("link", { name: label, exact: true });
      const hash = await link.getAttribute("href");
      await link.click();
      await expectSection(page, hash!.slice(1));
    }
  });
}

test("every Grailed Plus install link reaches the store without real tracking requests", async ({
  page,
  context,
}) => {
  await context.route("**/api/marketing/grailed-plus-redirect", (route) =>
    route.fulfill({ status: 202, json: { ok: true } }),
  );
  await page.goto("/");
  for (let index = 0; index < 3; index++) {
    await page.goto("/grailed-plus");
    const links = page.locator(
      `a[href="${PROJECT_ROUTES.grailedPlusChromeWebStore}"]`,
    );
    await expect(links).toHaveCount(3);
    await links.nth(index).click();
    await expect(page).toHaveURL(PROJECT_ROUTES.grailedPlusChromeWebStore);
    await page.goBack();
    await expect(page).toHaveURL(/\/grailed-plus$/);
    await expect(links.nth(index)).toHaveAttribute("aria-busy", "false");
  }
});

test("Grailed Plus overview preview links open the full product destination", async ({
  page,
}, info) => {
  await page.goto("/#project-grailed-plus");
  if (info.project.name === "mobile") {
    await page
      .getByRole("link", {
        name: "Open the full Grailed Plus site",
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(/\/grailed-plus$/);
  } else {
    await expect(
      page.locator('iframe[title="Grailed Plus product hero preview"]'),
    ).toHaveAttribute("data-preview-navigation-ready", "true");
    await page
      .frameLocator('iframe[title="Grailed Plus product hero preview"]')
      .getByRole("link", { name: "price intelligence", exact: true })
      .click();
    await expect(page).toHaveURL(/\/grailed-plus#feature-pricing$/);
    await expectSection(page, "feature-pricing");
  }
});

test("a cached Grailed Plus page re-enables install links when restored", async ({
  page,
  context,
}) => {
  let trackingRequests = 0;
  await context.route("**/api/marketing/grailed-plus-redirect", (route) => {
    trackingRequests++;
    return route.fulfill({ status: 202, json: { ok: true } });
  });
  await page.clock.install();
  await page.goto("/grailed-plus");
  await expect(page.locator("main > header > span[aria-hidden]")).toHaveCSS(
    "transform",
    /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
  );
  // Routing disables real bfcache. Reproduce restoration, retrying, and late
  // Ads callbacks locally; no real store or tracking request is sent.
  const attempts = await page.evaluate((href) => {
    const callbacks: Array<() => void> = [];
    window.gtag = (...args: unknown[]) => {
      if (args[0] === "event" && args[1] === "conversion") {
        callbacks.push(
          (args[2] as { event_callback: () => void }).event_callback,
        );
      }
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      document.querySelector<HTMLAnchorElement>(`a[href="${href}"]`)!.click();
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
      callbacks[attempt]?.();
    }
    return callbacks.length;
  }, PROJECT_ROUTES.grailedPlusChromeWebStore);
  expect(attempts).toBe(2);
  await expect.poll(() => trackingRequests).toBe(2);
  await page.clock.fastForward(2000);
  for (const link of await page
    .locator(`a[href="${PROJECT_ROUTES.grailedPlusChromeWebStore}"]`)
    .all()) {
    await expect(link).toHaveAttribute("aria-busy", "false");
    await expect(link).toHaveAttribute("aria-disabled", "false");
  }
  await expect(page).toHaveURL(/\/grailed-plus$/);
});

test("public page links resolve and their section targets exist", async ({
  page,
  request,
}) => {
  const routes = [
    "/",
    ...projectCatalog.flatMap((project) =>
      project.writeUpHref ? [project.writeUpHref] : [],
    ),
    "/projects/photo-graph/experience",
    "/grailed-plus",
    "/grailed-plus/experience",
  ];
  const targets = new Map<string, Set<string>>();
  const links = new Set<string>();
  for (const path of [
    ...routes,
    ...browserProjects.map((project) => `/#project-${project.id}`),
  ]) {
    const response = await page.goto(path);
    // Hash-only navigation stays in the document and has no HTTP response.
    if (response) expect(response.ok(), path).toBe(true);
    await expect(page).toHaveURL(new URL(path, page.url()).href);
    if (path.includes("#project-")) {
      const project = projectCatalog.find((project) =>
        path.endsWith(`#project-${project.id}`),
      )!;
      await expect(
        page.getByRole("region", { name: `${project.title} focus view` }),
      ).toBeVisible();
    }
    targets.set(
      new URL(page.url()).pathname,
      new Set(
        await page
          .locator("[id]")
          .evaluateAll((elements) => elements.map((element) => element.id)),
      ),
    );
    for (const href of await page
      .locator("a[href]")
      .evaluateAll((elements) =>
        elements.map((element) => (element as HTMLAnchorElement).href),
      )) {
      const url = new URL(href);
      if (url.origin === new URL(page.url()).origin) links.add(href);
    }
  }
  for (const href of links) {
    const url = new URL(href);
    const response = await request.get(`${url.pathname}${url.search}`);
    expect(response.ok(), href).toBe(true);
    if (!url.hash) continue;
    const id = decodeURIComponent(url.hash.slice(1));
    if (url.pathname === PROJECT_ROUTES.home && id.startsWith("project-")) {
      expect(
        projectCatalog.some((project) => `project-${project.id}` === id),
        href,
      ).toBe(true);
    } else {
      expect(targets.get(url.pathname)?.has(id), href).toBe(true);
    }
  }
});

test("write-ups use their own directory and preserve old article URLs", async ({
  page,
  request,
}, info) => {
  for (const [source, destination] of LEGACY_WRITE_UP_REDIRECTS) {
    const response = await request.get(`${source}?from=legacy`, {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(`${destination}?from=legacy`);
  }
  await page.goto(PROJECT_ROUTES.elliotMairetWriteUp);
  if (info.project.name === "desktop") {
    const directory = page.locator('[aria-label="Directory"]');
    await expect(
      directory.getByRole("link", { name: "write-ups", exact: true }),
    ).toHaveAttribute("href", PROJECT_ROUTES.portfolioWriteUps);
    await directory
      .getByRole("link", { name: "write-ups", exact: true })
      .click();
    await expect(page).toHaveURL("/#about");
    await expect(page.locator("#about")).toBeFocused();
  }
  const response = await request.get(PROJECT_ROUTES.photoGraphExperience);
  expect(response.status()).toBe(200);
});
