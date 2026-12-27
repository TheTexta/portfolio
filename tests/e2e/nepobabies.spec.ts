import { expect, test } from "@playwright/test";
import { PROJECT_ROUTES } from "../../app/components/projects/project-routes";

const project = PROJECT_ROUTES.nepobabies;
const media = /^https:\/\/media\.dextery\.dev\/nepobabies\/[0-9a-f]{40}\//;

test.beforeEach(async ({ context }) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/grailed-plus?view=hero", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<main>Adjacent preview</main>",
    }),
  );
  await context.route(media, (route) =>
    route.fulfill({
      path: "public/projects/posters/nepobabies.webp",
      headers: { "access-control-allow-origin": "*" },
    }),
  );
});

test("the desktop carousel loads the collage only after selection", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Only desktop shows adjacent previews");
  await page.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  let requests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === project) requests++;
  });
  await page.goto("/#project-grailed-plus");
  const focus = page.locator(".project-focus-view");
  const frame = focus.locator(`iframe[src="${project}"]`);
  const select = focus.getByRole("button", {
    name: "Center nepobabiesruntheunderground",
  });
  await expect(select).toBeVisible();
  await expect(frame).toHaveCount(0);
  expect(requests).toBe(0);
  await select.press("Enter");
  await expect(frame).toHaveAttribute("data-preview-navigation-ready", "true");
  await focus.press("ArrowLeft");
  await expect(select).toBeVisible();
  await expect(frame).toBeAttached();
  expect(requests).toBe(1);
});

test("the project preview opens a full document even without WebGL2", async ({
  page,
  isMobile,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    if (location.pathname === "/projects/nepobabiesruntheunderground") {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = new Proxy(getContext, {
        apply: (target, canvas, args) =>
          args[0] === "webgl2" ? null : Reflect.apply(target, canvas, args),
      });
    }
  });
  await page.goto("/#project-nepobabiesruntheunderground");
  await page.evaluate(async () => {
    const cache = await caches.open("unrelated-project");
    await cache.put("/sentinel", new Response("intact"));
  });
  const focus = page.getByRole("region", {
    name: "nepobabiesruntheunderground focus view",
  });
  const frame = focus.locator(`iframe[src="${project}"]`);
  await expect(frame).toHaveAttribute("data-preview-navigation-ready", "true");
  await expect(
    frame.contentFrame().locator("#contentbackgroundimgoverlay"),
  ).toHaveAttribute("src", media);
  const launch = focus.getByRole("link", { name: "Open", exact: true });
  await expect(launch).toHaveAttribute("href", project);
  if (isMobile) {
    await launch.tap();
    await expect(
      page.getByRole("link", { name: "PHOTOS", exact: true }),
    ).toBeVisible();
  } else {
    await frame
      .contentFrame()
      .getByRole("link", { name: "Journal", exact: true })
      .press("Enter");
    await expect(page).toHaveURL(`${project}/me.html`);
    await expect(page.locator("article").first()).toBeVisible();
    await page.locator("#backButton").click({ position: { x: 5, y: 5 } });
  }
  await expect(page).toHaveURL(project);
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute(
    "href",
    `https://dextery.dev${project}`,
  );
  await expect(page.locator("#background-logo-text")).toBeVisible();
  await page.reload();
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(async () => (await caches.match("/sentinel"))?.text()),
  ).toBe("intact");
  expect(
    await page.evaluate(
      async () => (await navigator.serviceWorker.getRegistrations()).length,
    ),
  ).toBe(0);
});

test("the graph loads local D3 and keeps fetching photos after a missing image", async ({
  page,
}) => {
  const images = new Set<string>();
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = new Proxy(draw, {
      apply(target, context, args) {
        Reflect.apply(target, context, args);
        if (
          context.canvas.id === "photoCanvas" &&
          args[0] instanceof HTMLImageElement
        ) {
          context.canvas.dataset.photoDrawn = "true";
        }
      },
    });
  });
  page.on("request", (request) => {
    if (media.test(request.url()) && request.url().includes("/portfolio/")) {
      images.add(request.url());
    }
  });
  await page.goto(`${project}/index.html`);
  await expect(page).toHaveURL(project);
  expect(images.size).toBe(0);
  await page.route("**/portfolio/1.png", (route) =>
    route.fulfill({
      status: 404,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.goto(`${project}/portfolio.html`);
  await expect.poll(() => images.size, { timeout: 15000 }).toBe(57);
  await expect(page.locator("#photoCanvas")).toHaveAttribute(
    "data-photo-drawn",
    "true",
  );
  await expect(page.locator("#progressBarContainer")).toBeHidden({
    timeout: 15000,
  });
  await page.locator("[data-preview-href]").click();
  await expect(page).toHaveURL(project);
});

test("only the published runtime files are exposed", async ({ request }) => {
  for (const path of [
    "assets/shaders/tvstatic.vert",
    "assets/shaders/tvstatic.frag",
    "assets/images/favicons/site.webmanifest",
    "journal.json",
  ]) {
    expect((await request.get(`${project}/${path}`)).status(), path).toBe(200);
  }
  for (const path of [
    "sw.js",
    "media.json",
    "assets/images/portfolio/1.png",
    "README.md",
    "build_portfolio_json.py",
  ]) {
    expect((await request.get(`${project}/${path}`)).status(), path).toBe(404);
  }
});
