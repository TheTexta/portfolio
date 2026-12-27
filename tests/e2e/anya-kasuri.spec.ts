import { expect, test, type Page } from "@playwright/test";
import {
  openWriteUpFromIndex,
  waitForProjectGallery,
} from "./fixtures/project-rail";

const path = "/write-ups/anya-kasuri";
const origin = "https://anya-portfolio-liard.vercel.app";
const film = "[data-anya-film-pair]";
const print = "[data-anya-print]";
const fitting = "#section-fitting-three-films-on-a-page";
const choosing = "#section-choosing-between-stripes-and-marbling";

test.beforeEach(async ({ page }) => {
  await page.route(`${origin}/**`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<a href="/work/test">Example work</a>`,
    }),
  );
});

test("About synopsis and native preview respect the article return path", async ({
  page,
  isMobile,
  request,
}) => {
  expect((await request.get(path)).status()).toBe(200);
  await page.goto("/#about");
  await waitForProjectGallery(page);
  const link = page.locator(`#about a[href="${path}"]`);
  if (isMobile)
    await page.getByRole("button", { name: "Show Anya Kasuri synopsis" }).tap();
  else await link.focus();
  await expect(
    page
      .locator("#about")
      .getByText(/A film and media portfolio that lets Anya/),
  ).toBeVisible();
  if (isMobile) await link.tap();
  else await link.press("Enter");
  await expect(page).toHaveURL(path);
  const frame = page.locator("[data-write-up-preview] iframe");
  await expect(frame).toHaveAttribute("src", `${origin}/`);
  await expect(frame).toHaveAttribute(
    "sandbox",
    "allow-forms allow-popups allow-same-origin allow-scripts",
  );
  await expect(frame).not.toHaveAttribute("allow", /autoplay/);
  await frame.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      frame.evaluate((el) => el.clientWidth - el.parentElement!.clientWidth),
    )
    .toBe(0);
  await frame.contentFrame().getByText("Example work").click();
  await expect
    .poll(() => page.frames().some((f) => f.url() === `${origin}/work/test`))
    .toBe(true);
  await expect(page).toHaveURL(path);
  if (isMobile) {
    await expect(
      page.getByRole("button", { name: "Contact", exact: true }),
    ).toBeVisible();
  } else {
    await expect(
      page.getByRole("link", { name: "Index", exact: true }),
    ).toHaveAttribute("href", "/#projects");
  }
  await page
    .locator("main > header")
    .getByRole("link", { name: "Dexter Young", exact: true })
    .click();
  await expect(page).toHaveURL("/");
  await waitForProjectGallery(page);
  await page
    .getByRole("button", {
      name: "Show Anya Kasuri in focus view",
      exact: true,
    })
    .press("Enter");
  await expect(page).toHaveURL("/#project-anya-kasuri");
  const focus = page.getByRole("region", { name: "Anya Kasuri focus view" });
  const preview = focus.locator(".project-focus-preview--current");
  const sides = focus.locator(".project-focus-preview--side");
  await expect(sides).toHaveCount(isMobile ? 0 : 2);
  if (!isMobile) {
    await expect(sides.locator("iframe")).toHaveAttribute(
      "src",
      "https://bur1alrites.vercel.app/",
    );
    const collage = focus.locator(
      '.project-focus-preview--side[data-project-preview-id="nepobabiesruntheunderground"]',
    );
    await expect(collage.locator(".project-preview-poster")).toBeVisible();
    await expect(collage.locator("iframe")).toHaveCount(0);
    await page.route("**/projects/nepobabiesruntheunderground", (route) =>
      route.fulfill({ contentType: "text/html", body: "<p>Collage</p>" }),
    );
    await collage
      .getByRole("button", { name: "Center nepobabiesruntheunderground" })
      .press("Enter");
    await expect(page).toHaveURL("/#project-nepobabiesruntheunderground");
    const frame = page.locator(".project-focus-preview--current iframe");
    await expect(frame).toHaveAttribute(
      "src",
      "/projects/nepobabiesruntheunderground",
    );
    await expect(frame).toHaveAttribute(
      "data-preview-navigation-ready",
      "true",
    );
    await page.locator(".project-focus-view").press("ArrowLeft");
    await expect(page).toHaveURL("/#project-anya-kasuri");
    await expect(sides.locator("iframe")).toHaveCount(2);
  }
  await expect(preview.locator("iframe")).toHaveAttribute("src", `${origin}/`);
  await expect(preview.locator(".project-preview-poster")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await expect(focus.getByRole("link", { name: "write up" })).toHaveAttribute(
    "href",
    path,
  );
  await expect(
    focus.getByRole("link", { name: "Visit", exact: true }),
  ).toHaveAttribute("href", `${origin}/`);
});

test("sample frames share height, stack centrally and restore without drift", async ({
  page,
  isMobile,
}) => {
  await page.goto(path + fitting);
  const diagram = page.locator(film);
  const frames = diagram.locator("[data-film-frame]");
  const measure = () =>
    frames.evaluateAll((els) =>
      els.map((el) => {
        const { width, height, x, y } = el.getBoundingClientRect();
        return { width, height, x, y: y + scrollY };
      }),
    );
  const portrait = diagram.getByRole("button", { name: "Swap in a portrait" });
  const row = diagram.getByRole("button", { name: "Two landscapes" });
  await diagram.scrollIntoViewIfNeeded();
  const [a, b] = await measure();
  const stage = (await diagram.boundingBox())!;
  const expectedHeight = ((stage.width * 0.92 - 2) * 0.978) / (2.35 + 16 / 9);
  expect(Math.abs(a.height - b.height)).toBeLessThan(1);
  expect(Math.abs(a.height - expectedHeight)).toBeLessThan(1);
  expect(Math.abs(a.width - 2.35 * expectedHeight)).toBeLessThan(1);
  expect(Math.abs(b.width - (16 / 9) * expectedHeight)).toBeLessThan(1);
  expect(a.y).toBeCloseTo(b.y, 0);
  if (isMobile) await portrait.tap();
  else await portrait.press("Space");
  await expect(portrait).toHaveAttribute("aria-pressed", "true");
  if (!isMobile) await expect(portrait).toBeFocused();
  await expect(portrait).toBeInViewport();
  const [wide, tall] = await measure();
  expect(tall.y - wide.y - wide.height).toBeCloseTo(12, 0);
  expect(wide.width / wide.height).toBeCloseTo(2.35, 2);
  expect(tall.width / tall.height).toBeCloseTo(9 / 16, 2);
  for (const box of [wide, tall])
    expect(box.x + box.width / 2).toBeCloseTo(stage.x + stage.width / 2, 0);
  await row.press("Enter");
  await expect(row).toHaveAttribute("aria-pressed", "true");
  expect((await measure()).map((f) => f.width)).toEqual([a.width, b.width]);
  await expect(page).toHaveURL(path + fitting);
  if (!isMobile) {
    await portrait.click();
    const nav = page.getByRole("navigation", { name: "Table of contents" });
    const next = nav.locator(`a[href="${choosing}"]`);
    await next.press("Enter");
    await expect(page.locator(choosing)).toBeFocused();
    await expect(next).toHaveAttribute("aria-current", "location");
    await page.goBack();
    await expect(page).toHaveURL(path + fitting);
    await page.goForward();
    await expect(next).toHaveAttribute("aria-current", "location");
  }
});

async function observePrint(page: Page) {
  await page.addInitScript(() => {
    window.IntersectionObserver = class extends IntersectionObserver {
      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit,
      ) {
        super((entries, observer) => {
          const last = entries.at(-1);
          if (last?.target.matches("[data-anya-print] canvas")) {
            const earlier: IntersectionObserverEntry = {
              time: last.time - 1,
              target: last.target,
              boundingClientRect: last.boundingClientRect,
              intersectionRect: last.intersectionRect,
              rootBounds: last.rootBounds,
              intersectionRatio: last.isIntersecting ? 0 : 1,
              isIntersecting: !last.isIntersecting,
            };
            callback([earlier, ...entries], observer);
          } else {
            callback(entries, observer);
          }
        }, options);
      }
    };
    const gl = WebGL2RenderingContext.prototype;
    const draw = gl.drawArrays;
    const deleted = gl.deleteProgram;
    const stats = {
      times: [] as number[],
      hover: 0,
      hoverDraws: 0,
      deleted: 0,
    };
    Object.assign(window, { printStats: stats });
    gl.drawArrays = function (...args) {
      draw.apply(this, args);
      if (!(
        this.canvas instanceof HTMLCanvasElement &&
        this.canvas.closest("[data-anya-print]")
      ))
        return;
      const program = this.getParameter(this.CURRENT_PROGRAM);
      const read = (name: string) =>
        this.getUniform(program, this.getUniformLocation(program, name)!);
      stats.times.push(read("uTime"));
      stats.hover = read("uHover");
      if (stats.hover) stats.hoverDraws++;
    };
    gl.deleteProgram = function (program) {
      if (
        this.canvas instanceof HTMLCanvasElement &&
        this.canvas.closest("[data-anya-print]")
      )
        stats.deleted++;
      deleted.call(this, program);
    };
  });
}
const stats = (page: Page) =>
  page.evaluate(
    () =>
      Reflect.get(window, "printStats") as {
        times: number[];
        hover: number;
        hoverDraws: number;
        deleted: number;
      },
  );
const settle = (page: Page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
  });

test("reduced motion freezes a real print; speeds preserve pixels and the mask is independent", async ({
  page,
  isMobile,
}) => {
  await observePrint(page);
  await page.route(`${origin}/**`, (route) => route.abort());
  await page.goto(path);
  const study = page.locator(print);
  await study.scrollIntoViewIfNeeded();
  const canvas = study.locator("canvas");
  const play = study.getByRole("button", { name: "Play", exact: true });
  await expect(play).toBeVisible({ timeout: 15000 });
  await expect(canvas).toBeVisible();
  expect(await canvas.boundingBox()).toEqual(
    await study.locator("img").boundingBox(),
  );
  // Exclude the keyboard focus outline on the adjacent control and fractional
  // edge pixels that can pick up the active button's background.
  const artwork = async () => {
    const { x, y, width, height } = (await canvas.boundingBox())!;
    return page.screenshot({
      clip: { x: x + 6, y: y + 6, width: width - 12, height: height - 12 },
    });
  };
  const still = await artwork();
  await study.getByText("Marbling · 1×").press("Enter");
  expect((await artwork()).equals(still)).toBe(true);
  const hide = study.getByText("Hide name");
  if (isMobile) await hide.tap();
  else await hide.press("Space");
  await expect(study.getByRole("img")).toHaveAccessibleName(
    /Marbling · 1×: .*without lettering/,
  );
  expect((await artwork()).equals(still)).toBe(false);
  await study.getByText("Show name").click();
  expect((await artwork()).equals(still)).toBe(true);
  await study.getByText("Stripes", { exact: true }).click();
  await expect(study.getByRole("img")).toHaveAccessibleName(
    /Stripes: .*with Anya Kasuri’s lettering/,
  );
  expect((await artwork()).equals(still)).toBe(false);
  await study.getByText("Marbling · 2×").click();
  expect((await artwork()).equals(still)).toBe(true);
  for (const time of (await stats(page)).times)
    expect(time).toBeCloseTo(2.8, 5);
  await play.press("Enter");
  await expect
    .poll(async () => (await stats(page)).times.at(-1))
    .toBeGreaterThan(2.8);
  await study.getByText("Pause", { exact: true }).click();
  const paused = (await stats(page)).times.at(-1);
  await page.locator(film).getByText("Swap in a portrait").click();
  if (isMobile) await page.emulateMedia({ colorScheme: "dark" });
  else await page.getByRole("checkbox", { name: "Dark mode" }).press("Space");
  await page.setViewportSize({ width: isMobile ? 320 : 1024, height: 800 });
  await study.scrollIntoViewIfNeeded();
  await settle(page);
  await expect(play).toBeVisible();
  expect((await stats(page)).times.at(-1)).toBe(paused);
});

test("offscreen and hidden intervals suspend playback; preference changes pause and leaving frees programs", async ({
  page,
  isMobile,
}) => {
  await observePrint(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openWriteUpFromIndex(page, path);
  const study = page.locator(print);
  await study.scrollIntoViewIfNeeded();
  await expect(study.getByText("Pause", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await expect
    .poll(async () => (await stats(page)).times.at(-1))
    .toBeGreaterThan(2.8);
  if (!isMobile) {
    const canvas = study.locator("canvas");
    await canvas.hover();
    await expect
      .poll(async () => (await stats(page)).hoverDraws)
      .toBeGreaterThan(0);
    await expect.poll(async () => (await stats(page)).hover).toBe(0);
    expect(await canvas.evaluate((el) => el.matches(":hover"))).toBe(true);
    const { hoverDraws } = await stats(page);
    await canvas.hover({ position: { x: 24, y: 24 } });
    await expect
      .poll(async () => (await stats(page)).hoverDraws)
      .toBeGreaterThan(hoverDraws);
    await page.mouse.move(0, 0);
    await expect.poll(async () => (await stats(page)).hover).toBe(0);
  }
  for (const hidden of [false, true]) {
    if (hidden)
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", {
          configurable: true,
          value: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
    else await page.evaluate(() => scrollTo(0, 0));
    await settle(page);
    const paused = (await stats(page)).times;
    await settle(page);
    expect((await stats(page)).times).toEqual(paused);
    if (hidden)
      await page.evaluate(() => {
        Reflect.deleteProperty(document, "hidden");
        document.dispatchEvent(new Event("visibilitychange"));
      });
    else await study.scrollIntoViewIfNeeded();
    await expect
      .poll(async () => (await stats(page)).times.at(-1))
      .toBeGreaterThan(paused.at(-1)!);
    expect((await stats(page)).times[paused.length]).toBe(paused.at(-1));
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(study.getByText("Play", { exact: true })).toBeVisible();
  const frozen = (await stats(page)).times;
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await settle(page);
  expect((await stats(page)).times).toEqual(frozen);
  await page.goBack();
  await expect(page).toHaveURL("/#about");
  await expect.poll(async () => (await stats(page)).deleted).toBe(2);
});

for (const failure of ["WebGL2", "shader", "context loss"]) {
  test(`${failure} failure retains the still and working article`, async ({
    page,
  }) => {
    if (failure === "shader")
      await page.route("**/folded-stripes.frag", (route) => route.abort());
    if (failure === "WebGL2")
      await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = new Proxy(original, {
          apply(target, canvas, args) {
            return args[0] === "webgl2"
              ? null
              : Reflect.apply(target, canvas, args);
          },
        });
      });
    await page.goto(path);
    const study = page.locator(print);
    await study.scrollIntoViewIfNeeded();
    if (failure === "context loss") {
      await expect(study.getByText("Play", { exact: true })).toBeVisible({
        timeout: 15000,
      });
      await study
        .locator("canvas")
        .evaluate((canvas: HTMLCanvasElement) =>
          canvas
            .getContext("webgl2")!
            .getExtension("WEBGL_lose_context")!
            .loseContext(),
        );
    }
    await expect(
      study.getByText(/Interactive print unavailable/),
    ).toBeVisible();
    await expect(study.locator("img")).toBeVisible();
    await expect(study.locator("img")).toHaveCSS("opacity", "1");
    await expect(study.locator("img")).toHaveJSProperty("naturalWidth", 1344);
    await expect(study.locator("button")).toHaveCount(0);
    await expect(study.locator("canvas")).toBeHidden();
    await expect(page.locator(`a[href="${origin}/?variant=d"]`)).toHaveCount(1);
    await page.locator(film).getByText("Swap in a portrait").click();
    await expect(page.locator(film)).toContainText("9 ∶ 16");
  });
}

test.describe("server content", () => {
  test.use({ javaScriptEnabled: false });
  test("both figures, links and sections survive without JavaScript", async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page.locator("article h2")).toHaveCount(6);
    await expect(page.locator(`${film} [data-film-frame]`)).toHaveCount(2);
    await expect(
      page.locator(`${film} button:visible,${print} button:visible`),
    ).toHaveCount(0);
    const poster = page.locator(`${print} img`);
    await poster.scrollIntoViewIfNeeded();
    await expect(poster).toBeVisible();
    await expect(poster).toHaveCSS("opacity", "1");
    await expect(poster).toHaveJSProperty("naturalWidth", 1344);
    await expect(page.locator("[data-write-up-header] nav a")).toHaveCount(2);
    await expect(page.locator("article > footer")).toHaveCount(0);
  });
});
