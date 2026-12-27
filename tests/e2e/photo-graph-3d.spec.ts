import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import sharp from "sharp";
import { DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS } from "../../lib/photo-graph/graph-controls";
import archive from "../../public/projects/photo-graph/worked-example/fixture.json";
import {
  PHOTO_GRAPH_RENDER_PIXEL_BUDGET,
  photoGraphRenderPixelRatio,
} from "../../app/components/projects/photo-graph/render-quality";
import {
  PHOTO_GRAPH_MAX_TEXTURE_SIDE,
  PHOTO_GRAPH_TEXTURE_BUDGET,
} from "../../app/components/projects/photo-graph/texture-budget";

const experience = "/projects/photo-graph/experience";
const mode = (page: Page, name: "2d" | "3d") =>
  page.locator(`[data-graph-mode="${name}"]`);
const toggle = (page: Page) =>
  page.getByRole("checkbox", { name: "3D", exact: true });
const errors = new WeakMap<Page, string[]>();
const graphRequests = new WeakMap<Page, string[]>();

test.beforeEach(async ({ context, page }) => {
  const failures: string[] = [];
  errors.set(page, failures);
  page.on("pageerror", (error) => failures.push(error.message));
  const requests: string[] = [];
  graphRequests.set(page, requests);
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/__photo-graph-test.svg*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100"><rect width="160" height="100" fill="#c43b2c"/><path d="M0 0L160 100M160 0L0 100" stroke="#f2a168" stroke-width="6"/></svg>',
    }),
  );
  await context.route("**/api/photo-graph/graph", (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      json: {
        nodes: ["first", "related", "third"].map((id, index) => ({
          id,
          sourceUrl: `/__photo-graph-test.svg?id=${id}`,
          baseSize: 100,
          aspectRatio: 1.6,
          hasKnownAspectRatio: true,
          layerNoise: 0,
          w: 160,
          h: 100,
          renderArea: 16000,
          x: index * 200,
          y: 0,
        })),
        links: [
          { source: "first", target: "related", value: 0.8, baseValue: 0.8 },
          { source: "related", target: "third", value: 0.5, baseValue: 0.5 },
        ],
        defaultGraphControls: DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
      },
    });
  });
});

async function openSettings(page: Page) {
  // The SSR button has no handler yet. The first client measurement runs
  // after hydration, even when a test deliberately holds the 3D import.
  await expect(page.locator("[data-settings-open]")).toHaveCSS(
    "--photo-graph-height",
    /^[1-9]\d*px$/,
  );
  await page
    .getByRole("button", { name: "Open graph controls", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Close graph controls", exact: true }),
  ).toHaveAttribute("aria-expanded", "true");
}

async function selectBrowserPhotograph(page: Page) {
  const entry = page.locator("summary", { hasText: "Browse photographs" });
  await entry.focus();
  await entry.press("Enter");
  await page
    .getByLabel("Select a photograph", { exact: true })
    .selectOption("related");
  return entry.locator("..").elementHandle();
}

test("one semantic browser survives both renderers with selection, disclosure and focus intact", async ({
  page,
}) => {
  await page.goto(experience);
  await openSettings(page);
  const browser = await selectBrowserPhotograph(page);
  const select = page.getByLabel("Select a photograph", { exact: true });
  const requests = graphRequests.get(page)!.length;
  for (const threeD of [false, true, false]) {
    await toggle(page).focus();
    await toggle(page).press("Space");
    await expect(
      mode(page, threeD ? "3d" : "2d")
        .locator("canvas")
        .first(),
    ).toBeVisible();
    await expect(toggle(page)).toBeFocused();
    expect(
      await browser!.evaluate(
        (element) =>
          element.isConnected && (element as HTMLDetailsElement).open,
      ),
    ).toBe(true);
    await expect(select).toHaveValue("related");
    await expect(
      page.getByLabel("Select a photograph", { exact: true }),
    ).toHaveCount(1);
  }
  await select.focus();
  await page
    .getByRole("button", { name: "Open selected photograph", exact: true })
    .press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Inspect photograph related" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Open selected photograph", exact: true }),
  ).toBeFocused();
  expect(graphRequests.get(page)).toHaveLength(requests);
  expect(errors.get(page)).toEqual([]);
});

async function open2D(page: Page) {
  await page.goto(experience);
  await openSettings(page);
  await expect(toggle(page)).toBeEnabled();
  if (await toggle(page).isChecked()) await toggle(page).press("Space");
  await expect(toggle(page)).not.toBeChecked();
  await page.getByRole("button", { name: "Close graph controls" }).click();
  await expect(mode(page, "2d").locator("canvas").first()).toBeVisible();
}

async function enable3D(page: Page) {
  await page.goto(experience);
  await openSettings(page);
  await expect(toggle(page)).toBeEnabled();
  await expect(toggle(page)).toBeChecked();
  await expect(mode(page, "3d").locator("canvas")).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByRole("button", { name: "Reset", exact: true }),
  ).toBeVisible();
  return graphRequests.get(page)!.length;
}

test("hover keeps connected hairlines uniform and fades unrelated lines in both modes", async ({
  page,
  context,
}, info) => {
  test.skip(info.project.name !== "desktop", "Requires a hovering pointer");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({
    colorScheme: "light",
    reducedMotion: "no-preference",
  });
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({
      json: {
        nodes: [-350, 0, 350].map((x, index) => ({
          id: String(index),
          sourceUrl: `/__photo-graph-test.svg?id=${index}`,
          baseSize: 100,
          aspectRatio: 1.6,
          hasKnownAspectRatio: true,
          layerNoise: 0,
          w: 160,
          h: 100,
          renderArea: 16000,
          x,
          y: 0,
          z: 0,
          fx: x,
          fy: 0,
          fz: 0,
        })),
        links: [
          { source: "0", target: "1", value: 0.8, baseValue: 0.8 },
          { source: "1", target: "2", value: 0.8, baseValue: 0.8 },
        ],
      },
    }),
  );
  await page.goto(experience);
  for (const name of ["3d", "2d"] as const) {
    if (name === "2d") {
      await openSettings(page);
      await toggle(page).uncheck();
      await page.getByRole("button", { name: "Close graph controls" }).click();
    }
    const canvas = mode(page, name).locator("canvas").first();
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    const samples = async () => {
      const pixels = await sharp(await canvas.screenshot({ scale: "css" }))
        .extract({ left: 0, top: 365, width: 1280, height: 39 })
        .removeAlpha()
        .raw()
        .toBuffer();
      // Integrate across the stroke to include antialiasing in both renderers.
      const ink = (x: number) =>
        [31, 32, 33, 34, 35, 36, 37, 38].reduce(
          (sum, y) => sum + 255 - pixels[(y * 1280 + x) * 3],
          0,
        );
      return {
        photos: [230, 590, 690, 1050].flatMap((x) =>
          [34, 35].map((y) => pixels[(y * 1280 + x) * 3 + 2]),
        ),
        left: [300, 400, 500].map(ink),
        right: [780, 880, 980].map(ink),
      };
    };
    const full = expect.closeTo(255 * 0.8, -1);
    const dim = expect.closeTo(255 * 0.8 * 0.12, -1);
    const photos = Array(8).fill(44);
    const bright = [full, full, full];
    const faint = [dim, dim, dim];
    const resting = { photos, left: bright, right: bright };
    await expect.poll(samples).toEqual(resting);
    await page.mouse.move(180, 365);
    await expect.poll(samples).toEqual({ photos, left: bright, right: faint });
    await page.mouse.move(1100, 365);
    await expect.poll(samples).toEqual({ photos, left: faint, right: bright });
    await page.mouse.move(640, 200);
    await expect.poll(samples).toEqual(resting);
    await page.mouse.move(180, 400);
    await expect.poll(samples).toEqual({ photos, left: bright, right: faint });
    await page.mouse.down();
    await page.mouse.move(180, 240, { steps: 8 });
    // Keep holding past the entire release animation. A null library hover
    // must not restore the right link while the left photograph is dragged.
    await page.waitForTimeout(320);
    expect((await samples()).right).toEqual(faint);
    const moved = await sharp(await canvas.screenshot({ scale: "css" }))
      .extract({ left: 180, top: 240, width: 1, height: 1 })
      .raw()
      .toBuffer();
    expect(moved[2]).toBeLessThan(150);
    await page.mouse.up();
    await page.mouse.move(640, 200);
    await expect.poll(async () => (await samples()).right).toEqual(bright);
  }
  expect(errors.get(page)).toEqual([]);
});

async function switchAppearance(input: Locator) {
  return input.locator("..").evaluate((label) => {
    const track = label.querySelector<HTMLElement>('span[aria-hidden="true"]')!;
    const thumb = track.firstElementChild!;
    const trackStyle = getComputedStyle(track);
    const thumbStyle = getComputedStyle(thumb);
    return {
      width: trackStyle.width,
      height: trackStyle.height,
      borderRadius: trackStyle.borderRadius,
      background: trackStyle.backgroundColor,
      thumbSize: thumbStyle.width,
      thumbColor: thumbStyle.backgroundColor,
      thumbTransform: thumbStyle.transform,
    };
  });
}

test("3D shares the theme switch styling without usage instructions", async ({
  page,
}, info) => {
  await page.emulateMedia({ colorScheme: "light" });
  await enable3D(page);
  const theme = page.getByRole("checkbox", { name: /^(Light|Dark)$/ });
  await expect(theme).not.toBeChecked();
  await expect(
    page.getByText(
      /Drag space to orbit|Right-drag to pan|two fingers to pan|Drag a photograph to/,
    ),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Reset", exact: true }),
  ).toBeVisible();
  await toggle(page).uncheck();
  await page.mouse.move(0, page.viewportSize()!.height - 1);
  await expect
    .poll(
      async () =>
        JSON.stringify(await switchAppearance(toggle(page))) ===
        JSON.stringify(await switchAppearance(theme)),
    )
    .toBe(true);
  expect(await switchAppearance(toggle(page))).toMatchObject({
    width: "34px",
    height: "18px",
    borderRadius: "0px",
    thumbSize: "12px",
  });
  await toggle(page).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(toggle(page)).toBeFocused();
  await expect(toggle(page).locator("..")).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Space");
  await expect(toggle(page)).toBeChecked();
  await expect(theme).not.toBeChecked();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(theme).toBeChecked();
  await expect(toggle(page)).toBeChecked();
  await expect
    .poll(
      async () =>
        JSON.stringify(await switchAppearance(toggle(page))) ===
        JSON.stringify(await switchAppearance(theme)),
    )
    .toBe(true);
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .locator("../..")
    .screenshot({
      path: `.tmp/playwright-results/photo-graph-toggle-${info.project.name}.png`,
    });
  expect(errors.get(page)).toEqual([]);
});

async function photographPoint(page: Page) {
  const canvas = mode(page, "3d").locator("canvas");
  let point: { x: number; y: number } | undefined;
  await expect
    .poll(
      async () => {
        const { data, info } = await sharp(
          await canvas.screenshot({ scale: "css" }),
        )
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        const isPhoto = (x: number, y: number) => {
          const index = (y * info.width + x) * info.channels;
          return (
            data[index] > 140 && data[index + 1] < 180 && data[index + 2] < 140
          );
        };
        for (let y = 60; y < info.height - 16; y += 4) {
          for (let x = 16; x < info.width - 16; x += 4) {
            const i = (y * info.width + x) * info.channels;
            if (
              data[i] > 140 &&
              data[i + 1] < 100 &&
              data[i + 2] < 90 &&
              [-8, 0, 8].every((dx) =>
                [-8, 0, 8].every((dy) => isPhoto(x + dx, y + dy)),
              )
            ) {
              point = { x, y };
              return true;
            }
          }
        }
        return false;
      },
      {
        timeout: 20_000,
        message: "3D photographs upload actual, coloured WebGL textures",
      },
    )
    .toBe(true);
  const bounds = (await canvas.boundingBox())!;
  return { x: bounds.x + point!.x, y: bounds.y + point!.y };
}

async function pixelDifference(first: Buffer, second: Buffer) {
  const a = await sharp(first).removeAlpha().raw().toBuffer();
  const b = await sharp(second).removeAlpha().raw().toBuffer();
  return (
    a.reduce((sum, value, index) => sum + Math.abs(value - b[index]), 0) /
    a.length
  );
}

async function staticCameraScene(
  context: BrowserContext,
  page: Page,
  withPreviews = false,
) {
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({
      json: {
        nodes: [-350, 0, 350].map((x, index) => ({
          id: String(index),
          sourceUrl: `/__photo-graph-test.svg?id=${index}`,
          ...(withPreviews && {
            storageProvider: "r2",
            storagePath: `photography-images/${index}.webp`,
          }),
          baseSize: 100,
          aspectRatio: 1.6,
          hasKnownAspectRatio: true,
          layerNoise: 0,
          w: 160,
          h: 100,
          renderArea: 16000,
          x,
          y: 0,
          z: 0,
        })),
        links: [],
        defaultGraphControls: {
          ...DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
          chargeMult: 0,
          collideStrength: 0,
          collideIterations: 0,
        },
      },
    }),
  );
  await page.addInitScript(() => {
    const state = { view: [] as number[], pointerId: 0 };
    Object.assign(window, { photoGraphCameraProbe: state });
    document.addEventListener(
      "pointerdown",
      (event) => {
        if ((event.target as Element)?.closest('[data-graph-mode="3d"]'))
          state.pointerId = event.pointerId;
      },
      true,
    );
    const names = new WeakMap<WebGLUniformLocation, string>();
    const location = WebGL2RenderingContext.prototype.getUniformLocation;
    WebGL2RenderingContext.prototype.getUniformLocation = function (...args) {
      const result = Reflect.apply(location, this, args);
      if (result) names.set(result, args[1]);
      return result;
    };
    const matrix = WebGL2RenderingContext.prototype.uniformMatrix4fv;
    let modelView: number[] = [];
    WebGL2RenderingContext.prototype.uniformMatrix4fv = function (...args) {
      const name = args[0] && names.get(args[0]);
      const values = args[2] as Float32Array;
      if (name === "modelViewMatrix") modelView = [...values];
      if (name === "modelMatrix" && modelView.length === 16) {
        // Sprites have diagonal scale and translation. Recover the camera view
        // independently of which photograph moved or was rendered last.
        const view = Array<number>(16).fill(0);
        view[15] = 1;
        for (let column = 0; column < 3; column += 1) {
          for (let row = 0; row < 3; row += 1)
            view[column * 4 + row] =
              modelView[column * 4 + row] / values[column * 4 + column];
        }
        for (let row = 0; row < 3; row += 1)
          view[12 + row] =
            modelView[12 + row] -
            view[row] * values[12] -
            view[4 + row] * values[13] -
            view[8 + row] * values[14];
        state.view = view;
      }
      return Reflect.apply(matrix, this, args);
    };
  });
}

const cameraView = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { photoGraphCameraProbe: { view: number[] } })
        .photoGraphCameraProbe.view,
  );
const orientation = (matrix: number[]) =>
  [0, 1, 2, 4, 5, 6, 8, 9, 10].map((index) => matrix[index]);
const difference = (first: number[], second: number[]) =>
  Math.max(...first.map((value, index) => Math.abs(value - second[index])));
const twoFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );

async function previewScene(context: BrowserContext, page: Page) {
  await staticCameraScene(context, page, true);
  const previews: string[] = [];
  const originals: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("__photo-graph-test.svg"))
      originals.push(request.url());
  });
  await context.route("https://images.dextery.dev/photo-graph/**", (route) => {
    const url = new URL(route.request().url());
    const width = Number(url.searchParams.get("width"));
    if (width === 1280 && url.searchParams.get("quality") === "75")
      previews.push(url.pathname.split("/").pop()!);
    return route.fulfill({
      contentType: "image/svg+xml",
      headers: { "access-control-allow-origin": "*" },
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${Math.round(width / 1.6)}"><rect width="100%" height="100%" fill="#c43b2c"/></svg>`,
    });
  });
  return { previews, originals };
}

for (const renderer of ["2d", "3d"] as const) {
  test(`${renderer}: inspection upgrades and repaints neighbours in the temporary view`, async ({
    page,
    context,
  }, info) => {
    test.skip(info.project.name !== "desktop", "Fixed projected pixel sample");
    await page.setViewportSize({ width: 1280, height: 800 });
    await staticCameraScene(context, page);
    // The last, unlinked photo shifts the whole cluster's centre to (20, 0, -30).
    // The right neighbour is exposed in the gutter beside the square original.
    await context.route("**/api/photo-graph/graph", (route) =>
      route.fulfill({
        json: {
          nodes: [
            [0, 0, 0],
            [85, 0, 49],
            [-85, 0, -49],
            [0, 150, 0],
            [0, -150, 0],
            [-500, 0, 0],
            [500, 0, 0],
            [160, 0, -240],
          ].map(([x, y, z], i) => ({
            id: String(i),
            sourceUrl: `/__photo-graph-test.svg?id=${i}`,
            storageProvider: "r2",
            storagePath: `photography-images/${i}.webp`,
            baseSize: i ? 70 : 100,
            w: i ? 70 : 100,
            h: i ? 70 : 100,
            renderArea: i ? 4900 : 10000,
            aspectRatio: 1,
            hasKnownAspectRatio: true,
            layerNoise: 0,
            x,
            y,
            z,
            fx: x,
            fy: y,
            fz: z,
          })),
          links: [1, 2, 3].map((i) => ({
            source: "0",
            target: String(i),
            value: 0.8,
            baseValue: 0.8,
          })),
        },
      }),
    );
    await context.route(
      "https://images.dextery.dev/photo-graph/**",
      (route) => {
        const url = new URL(route.request().url());
        const width = Number(url.searchParams.get("width"));
        const upgraded = url.pathname.endsWith("/1.webp") && width >= 480;
        return route.fulfill({
          contentType: "image/svg+xml",
          headers: { "access-control-allow-origin": "*" },
          body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}"><rect width="100%" height="100%" fill="${upgraded ? "#00bf00" : "#bf0000"}"/></svg>`,
        });
      },
    );
    if (renderer === "3d") {
      await enable3D(page);
      await page.getByRole("button", { name: "Close graph controls" }).click();
    } else await open2D(page);
    const pixel = async (x: number, y: number) => [
      ...(await sharp(
        await page.screenshot({ clip: { x, y, width: 1, height: 1 } }),
      )
        .removeAlpha()
        .raw()
        .toBuffer()),
    ];
    await expect.poll(() => pixel(640, 400)).toEqual([191, 0, 0]);
    await page.mouse.move(640, 400);
    await expect(mode(page, renderer).locator("canvas").first()).toHaveCSS(
      "cursor",
      "pointer",
    );
    const before = await cameraView(page);
    await page.mouse.click(640, 400);
    await expect(
      page.getByRole("dialog", { name: "Inspect photograph 0" }),
    ).toBeVisible();
    await expect.poll(() => pixel(1160, 376)).toEqual([0, 191, 0]);
    if (renderer === "3d") {
      const view = await cameraView(page);
      expect(20 * view[0] - 30 * view[8]).toBeCloseTo(0, 3);
      expect(20 * view[1] - 30 * view[9]).toBeCloseTo(0, 3);
      expect(20 * view[2] - 30 * view[10]).toBeLessThan(0);
    }
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    if (renderer === "3d")
      await expect
        .poll(async () => difference(before, await cameraView(page)))
        .toBeLessThan(0.001);
    expect(errors.get(page)).toEqual([]);
  });

  test(`${renderer}: touch pinch holds the photo until lift, reverses and supports a fresh tap`, async ({
    context,
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "Touch input");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const { previews, originals } = await previewScene(context, page);
    if (renderer === "2d") await open2D(page);
    else {
      await enable3D(page);
      await page.getByRole("button", { name: "Close graph controls" }).click();
      await photographPoint(page);
    }
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    const canvas = mode(page, renderer).locator("canvas").first();
    const bounds = (await canvas.boundingBox())!;
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    const cdp = await context.newCDPSession(page);
    const pinch = (type: "touchStart" | "touchMove" | "touchEnd", radius = 0) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: radius
          ? [
              { id: 1, x: x - radius, y },
              { id: 2, x: x + radius, y },
            ]
          : [],
      });
    const dialog = page.getByRole("dialog", { name: "Inspect photograph 1" });
    await pinch("touchStart", 18);
    await expect.poll(() => previews).toEqual(["1.webp"]);
    expect(originals).toEqual([]);
    await pinch("touchMove", 26);
    await pinch("touchMove", 98);
    await expect(dialog).toBeVisible();
    const image = dialog.locator("img");
    const centreY = async () => {
      const box = (await image.boundingBox())!;
      return Math.round(box.y + box.height / 2);
    };
    await expect(dialog.getByRole("link")).toHaveAttribute("href", /^blob:/);
    expect(await centreY()).toBeGreaterThan(y - 12);
    await pinch("touchEnd");
    await expect.poll(centreY).toBe(y - 24);
    const close = (await dialog.getByRole("button").boundingBox())!;
    expect(close.width).toBeGreaterThanOrEqual(44);
    expect(close.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: info.outputPath(`touch-${renderer}.png`) });
    const width = async () => (await image.boundingBox())!.width;
    const barY = async () =>
      (await dialog.getByRole("button").boundingBox())!.y;
    const fittedWidth = await width();
    await pinch("touchStart", 74);
    await pinch("touchMove", 42);
    await expect.poll(width).toBeLessThan(fittedWidth - 15);
    await expect.poll(barY).toBeGreaterThan(close.y + 10);
    const smallWidth = await width();
    await pinch("touchMove", 78);
    await expect.poll(width).toBeGreaterThan(smallWidth + 10);
    await pinch("touchEnd");
    await expect.poll(centreY).toBe(y - 24);
    await expect.poll(barY).toBeCloseTo(close.y, 0);
    await pinch("touchStart", 74);
    await pinch("touchMove", 42);
    await pinch("touchEnd");
    await expect(dialog).toHaveCount(0);
    await twoFrames(page);
    await page.touchscreen.tap(x, y);
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button").tap();
    await expect(dialog).toHaveCount(0);
    await cdp.detach();
    expect(errors.get(page)).toEqual([]);
  });

  test(`${renderer}: hover warms the preview and wheel inspection waits for release before centring`, async ({
    context,
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "Desktop wheel gesture");
    await page.clock.install();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const { previews, originals } = await previewScene(context, page);
    if (renderer === "3d") {
      await enable3D(page);
      await page.getByRole("button", { name: "Close graph controls" }).click();
      await photographPoint(page);
    } else {
      await open2D(page);
      await expect(mode(page, "2d").locator("canvas").first()).toBeVisible();
      await expect(
        page.getByRole("progressbar", { name: "Loading photographs" }),
      ).toHaveCount(0);
    }
    const dialog = page.getByRole("dialog", { name: "Inspect photograph 0" });
    await page.mouse.move(180, 400);
    await expect.poll(() => previews).toEqual(["0.webp"]);
    expect(originals).toEqual([]);
    // Keep driver/GPU latency outside the gesture's 60ms release interval.
    // Advance time explicitly from the first wheel tick through the hold.
    await page.clock.pauseAt(
      new Date((await page.evaluate(() => Date.now())) + 100),
    );
    await page.mouse.wheel(0, -100);
    await page.clock.runFor(32);
    await expect(dialog).toHaveCount(0);
    for (let i = 0; i < 8 && !(await dialog.count()); i++) {
      await page.mouse.wheel(0, -400);
      await page.clock.runFor(32);
    }
    await expect(dialog).toBeVisible();
    const image = dialog.locator("img");
    const centre = async () => {
      const box = (await image.boundingBox())!;
      return Math.round(box.x + box.width / 2);
    };
    for (let i = 0; i < 12; i++) {
      await image.dispatchEvent("wheel", {
        deltaY: -12,
        bubbles: true,
        cancelable: true,
      });
      await page.clock.runFor(12);
    }
    const heldCentre = await image.evaluate((image) => {
      const box = image.getBoundingClientRect();
      return box.x + box.width / 2;
    });
    expect(heldCentre).toBeLessThan(320);
    await page.clock.resume();
    await expect(dialog.getByRole("button")).toBeInViewport();
    await expect.poll(centre).toBe(640);
    await expect(dialog.getByRole("link")).toHaveAttribute("href", /^blob:/);
    await page.mouse.wheel(100, 0);
    await twoFrames(page);
    await expect(dialog).toBeVisible();
    const centred = await cameraView(page);
    const interrupted = await image.evaluate(async (image) => {
      const wheel = (deltaY: number) =>
        image.dispatchEvent(
          new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }),
        );
      const bar = image.closest("dialog")!.querySelector("button")!;
      const start = image.getBoundingClientRect();
      const top = bar.getBoundingClientRect().top;
      wheel(100);
      await new Promise((resolve) => setTimeout(resolve, 115));
      const smaller = image.getBoundingClientRect();
      const shrink = start.width - smaller.width;
      const slide = bar.getBoundingClientRect().top - top;
      wheel(-100);
      return { shrink, slide, x: smaller.x + smaller.width / 2 };
    });
    expect(interrupted.shrink).toBeGreaterThan(10);
    expect(interrupted.slide).toBeGreaterThan(4);
    if (renderer === "3d") expect(interrupted.x).toBeCloseTo(640, 0);
    await expect.poll(centre).toBe(640);
    expect(originals).toHaveLength(1);
    await page.mouse.wheel(0, 100);
    await expect(dialog).toHaveCount(0);
    if (renderer === "3d") {
      await twoFrames(page);
      const after = await cameraView(page);
      expect(difference(orientation(centred), orientation(after))).toBeLessThan(
        0.001,
      );
      expect(after[14]).toBeLessThan(centred[14] - 1);
      expect(after[12] - 350 * after[0]).toBeCloseTo(0, 2);
      expect(after[13] - 350 * after[1]).toBeCloseTo(0, 2);
    }
    await expect(
      page.getByRole("region", { name: "Interactive photograph graph" }),
    ).toBeFocused();
    expect(errors.get(page)).toEqual([]);
  });

  test(`${renderer}: desktop inspection zooms the graph under the original and restores the view`, async ({
    context,
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "Desktop camera inspection");
    await page.setViewportSize({ width: 1280, height: 800 });
    await staticCameraScene(context, page);
    if (renderer === "3d") {
      await enable3D(page);
      await page.getByRole("button", { name: "Close graph controls" }).click();
    } else await open2D(page);
    const canvas = mode(page, renderer).locator("canvas").first();
    const dialog = page.getByRole("dialog", { name: /Inspect photograph/ });
    const entry = page.locator("summary", { hasText: "Browse photographs" });
    const open = page.getByRole("button", { name: "Open selected photograph" });
    await expect(canvas).toBeVisible();
    // Compare the graph itself; focus rings and panel hover styles are
    // expected to change between keyboard entry and pointer dismissal.
    const graphStrip = () =>
      page.screenshot({ clip: { x: 0, y: 320, width: 1280, height: 146 } });
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, -90);
    await entry.focus();
    await entry.press("Enter");
    await expect(open).toBeVisible();
    await open.focus();
    let before = await graphStrip();
    await expect
      .poll(async () => {
        const next = await graphStrip();
        const delta = await pixelDifference(before, next);
        before = next;
        return delta;
      })
      .toBeLessThan(0.01);
    await open.press("Enter");
    const close = dialog.getByRole("button", { name: "Close inspect overlay" });
    const download = dialog.getByRole("link", { name: "Download Original" });
    await expect(close).toBeFocused();
    await expect(download).toHaveAttribute("href", /^blob:/);
    for (const [width, height] of [
      [1280, 800],
      [1024, 940],
    ]) {
      await page.setViewportSize({ width, height });
      const image = dialog.locator("img");
      await expect
        .poll(async () => {
          const box = (await image.boundingBox())!;
          return Math.round(box.width);
        })
        .toBe(Math.round(Math.min(width - 64, (height - 112) * 1.6)));
      const bounds = (await image.boundingBox())!;
      expect(bounds.x + bounds.width / 2).toBeCloseTo(width / 2, 0);
      expect(bounds.y + bounds.height / 2).toBeCloseTo((height - 48) / 2, 0);
      for (const control of [close, download]) {
        const box = (await control.boundingBox())!;
        expect(box.y + box.height).toBe(height);
        expect(box.y).toBeGreaterThan(bounds.y + bounds.height);
      }
      await image.evaluate((el) => {
        el.style.visibility = "hidden";
      });
      await expect
        .poll(async () => {
          const pixel = await sharp(await page.screenshot())
            .extract({
              left: width / 2,
              top: Math.round(bounds.y) + 24,
              width: 1,
              height: 1,
            })
            .removeAlpha()
            .raw()
            .toBuffer();
          return pixel[0] > 150 && pixel[1] < 110 && pixel[2] < 100;
        })
        .toBe(true);
      await image.evaluate((el) => {
        el.style.visibility = "";
      });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.mouse.click(8, 8);
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();
    await expect
      .poll(async () => pixelDifference(before, await graphStrip()))
      .toBeLessThan(0.1);
    expect(errors.get(page)).toEqual([]);
  });
}

test("Shift changes an ongoing camera drag between orbit and pan without jumps", async ({
  context,
  page,
}) => {
  await staticCameraScene(context, page);
  await enable3D(page);
  await photographPoint(page);
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  const bounds = (await mode(page, "3d").locator("canvas").boundingBox())!;
  let x = bounds.x + bounds.width - 30;
  let y = bounds.y + bounds.height - 30;
  await page.mouse.move(x, y);
  await page.mouse.down();
  const initial = await cameraView(page);
  x -= 25;
  y -= 10;
  await page.mouse.move(x, y, { steps: 4 });
  await expect
    .poll(async () =>
      difference(orientation(initial), orientation(await cameraView(page))),
    )
    .toBeGreaterThan(0.01);
  for (let pass = 0; pass < 2; pass += 1) {
    const beforeShift = await cameraView(page);
    await page.keyboard.down("Shift");
    await twoFrames(page);
    expect(difference(beforeShift, await cameraView(page))).toBeLessThan(0.001);
    x -= 20;
    y -= 10;
    await page.mouse.move(x, y, { steps: 4 });
    await expect
      .poll(async () =>
        difference(
          beforeShift.slice(12, 15),
          (await cameraView(page)).slice(12, 15),
        ),
      )
      .toBeGreaterThan(0.01);
    const panned = await cameraView(page);
    expect(
      difference(orientation(beforeShift), orientation(panned)),
    ).toBeLessThan(0.001);
    await page.keyboard.up("Shift");
    await twoFrames(page);
    expect(difference(panned, await cameraView(page))).toBeLessThan(0.001);
    x -= 20;
    await page.mouse.move(x, y, { steps: 4 });
    await expect
      .poll(async () =>
        difference(orientation(panned), orientation(await cameraView(page))),
      )
      .toBeGreaterThan(0.01);
  }
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(errors.get(page)).toEqual([]);
});

test("a Shift-started drag can resume orbit and Ctrl/right drags retain native panning", async ({
  context,
  page,
}) => {
  await staticCameraScene(context, page);
  await enable3D(page);
  await photographPoint(page);
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  const bounds = (await mode(page, "3d").locator("canvas").boundingBox())!;
  const x = bounds.x + bounds.width - 30;
  const y = bounds.y + bounds.height - 30;
  await page.mouse.move(x, y);
  await page.keyboard.down("Shift");
  await page.mouse.down();
  const initial = await cameraView(page);
  await page.mouse.move(x - 25, y - 10, { steps: 4 });
  await twoFrames(page);
  expect(
    difference(orientation(initial), orientation(await cameraView(page))),
  ).toBeLessThan(0.001);
  await page.keyboard.up("Shift");
  const panned = await cameraView(page);
  await page.mouse.move(x - 50, y - 10, { steps: 4 });
  await expect
    .poll(async () =>
      difference(orientation(panned), orientation(await cameraView(page))),
    )
    .toBeGreaterThan(0.01);
  await page.mouse.up();
  for (const kind of ["Control", "right"] as const) {
    await page.mouse.move(x, y);
    if (kind === "Control") await page.keyboard.down("Control");
    await page.mouse.down({ button: kind === "right" ? "right" : "left" });
    const before = await cameraView(page);
    await page.keyboard.down("Shift");
    await page.keyboard.up("Shift");
    await page.mouse.move(x - 20, y - 10, { steps: 4 });
    await twoFrames(page);
    expect(
      difference(orientation(before), orientation(await cameraView(page))),
    ).toBeLessThan(0.001);
    expect(
      difference(before.slice(12, 15), (await cameraView(page)).slice(12, 15)),
    ).toBeGreaterThan(0.01);
    await page.mouse.up({ button: kind === "right" ? "right" : "left" });
    if (kind === "Control") await page.keyboard.up("Control");
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(errors.get(page)).toEqual([]);
});

test("mid-drag mode changes stop cross-mode inertia when damping is enabled", async ({
  context,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await staticCameraScene(context, page);
  await enable3D(page);
  await photographPoint(page);
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  const bounds = (await mode(page, "3d").locator("canvas").boundingBox())!;
  const x = bounds.x + bounds.width - 30;
  const y = bounds.y + bounds.height - 30;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 30, y - 10, { steps: 3 });
  await page.keyboard.down("Shift");
  await twoFrames(page);
  const panning = await cameraView(page);
  await page.mouse.move(x - 60, y - 20, { steps: 3 });
  await twoFrames(page);
  expect(
    difference(orientation(panning), orientation(await cameraView(page))),
  ).toBeLessThan(0.001);
  await page.keyboard.up("Shift");
  await twoFrames(page);
  const stopped = await cameraView(page);
  await twoFrames(page);
  expect(difference(stopped, await cameraView(page))).toBeLessThan(0.001);
  await page.mouse.up();
  expect(errors.get(page)).toEqual([]);
});

test("native touch orbit, two-finger pan and pinch still work after cancellation", async ({
  context,
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Requires the touch-enabled mobile context");
  await staticCameraScene(context, page);
  await enable3D(page);
  await photographPoint(page);
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  const bounds = (await mode(page, "3d").locator("canvas").boundingBox())!;
  const x = bounds.x + bounds.width - 100;
  const y = bounds.y + bounds.height - 80;
  const cdp = await context.newCDPSession(page);
  const initial = await cameraView(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ id: 1, x, y }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ id: 1, x: x - 30, y: y - 10 }],
  });
  await expect
    .poll(async () =>
      difference(orientation(initial), orientation(await cameraView(page))),
    )
    .toBeGreaterThan(0.01);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchCancel",
    touchPoints: [],
  });
  await twoFrames(page);
  const pannedFrom = await cameraView(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { id: 1, x: x - 20, y },
      { id: 2, x: x + 20, y },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { id: 1, x: x - 40, y: y - 10 },
      { id: 2, x, y: y - 10 },
    ],
  });
  await twoFrames(page);
  const panned = await cameraView(page);
  expect(difference(orientation(pannedFrom), orientation(panned))).toBeLessThan(
    0.001,
  );
  expect(
    difference(pannedFrom.slice(12, 15), panned.slice(12, 15)),
  ).toBeGreaterThan(0.01);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { id: 1, x: x - 60, y: y - 10 },
      { id: 2, x: x + 20, y: y - 10 },
    ],
  });
  await twoFrames(page);
  expect(
    difference(panned.slice(12, 15), (await cameraView(page)).slice(12, 15)),
  ).toBeGreaterThan(0.01);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(errors.get(page)).toEqual([]);
});

test("Shift does not move the camera during photograph dragging and blur releases the gesture", async ({
  context,
  page,
}) => {
  await staticCameraScene(context, page);
  await enable3D(page);
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  const photo = await photographPoint(page);
  const before = await cameraView(page);
  await page.mouse.move(photo.x, photo.y);
  await page.mouse.down();
  await page.keyboard.down("Shift");
  await page.mouse.move(photo.x + 30, photo.y + 15, { steps: 6 });
  await twoFrames(page);
  expect(difference(before, await cameraView(page))).toBeLessThan(0.001);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.keyboard.up("Shift");
  await page.mouse.up();
  await twoFrames(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const canvas = mode(page, "3d").locator("canvas");
  const bounds = (await canvas.boundingBox())!;
  const current = await cameraView(page);
  await page.mouse.move(
    bounds.x + bounds.width - 30,
    bounds.y + bounds.height - 30,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width - 60,
    bounds.y + bounds.height - 40,
    { steps: 4 },
  );
  await page.mouse.up();
  await expect
    .poll(async () =>
      difference(orientation(current), orientation(await cameraView(page))),
    )
    .toBeGreaterThan(0.01);
  expect(errors.get(page)).toEqual([]);
});

test("cancelling a photograph press never inspects on late release or loses the next click", async ({
  context,
  page,
}) => {
  await staticCameraScene(context, page);
  await enable3D(page);
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  const canvas = mode(page, "3d").locator("canvas");
  for (const cancellation of ["blur", "pointercancel"] as const) {
    const point = await photographPoint(page);
    await page.mouse.move(point.x, point.y);
    await expect(canvas).toHaveCSS("cursor", /pointer|grab/);
    await page.mouse.down();
    if (cancellation === "blur")
      await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    else
      await canvas.evaluate((element) => {
        const pointerId = (
          window as unknown as { photoGraphCameraProbe: { pointerId: number } }
        ).photoGraphCameraProbe.pointerId;
        element.dispatchEvent(
          new PointerEvent("pointercancel", {
            pointerId,
            pointerType: "mouse",
            bubbles: true,
          }),
        );
      });
    await page.mouse.move(point.x + 2, point.y + 2);
    await page.mouse.up();
    await twoFrames(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const fresh = await photographPoint(page);
    await page.mouse.move(fresh.x, fresh.y);
    await expect(canvas).toHaveCSS("cursor", /pointer|grab/);
    await page.mouse.click(fresh.x, fresh.y);
    await expect(
      page.getByRole("dialog", { name: /Inspect photograph/ }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
  }
  expect(errors.get(page)).toEqual([]);
});

test("control typography and spacing stay consistent at desktop and narrow widths", async ({
  page,
}, info) => {
  await enable3D(page);
  const close = page.getByRole("button", {
    name: "Close graph controls",
    exact: true,
  });
  const panel = close.locator("../..");
  const reset = page.getByRole("button", { name: "Reset", exact: true });
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const threeD of [false, true]) {
      await toggle(page).setChecked(threeD);
      await expect(
        mode(page, threeD ? "3d" : "2d")
          .locator("canvas")
          .first(),
      ).toBeVisible();
      const metrics = await panel.evaluate((element) => {
        const style = (node: Element) => {
          const css = getComputedStyle(node);
          return {
            size: css.fontSize,
            height: css.lineHeight,
            weight: css.fontWeight,
            tracking: css.letterSpacing,
          };
        };
        const labels = [...element.querySelectorAll("label, output")];
        const fields = [...element.querySelectorAll('input[type="range"]')].map(
          (input) => {
            const field = input.parentElement!;
            const row = field.firstElementChild!;
            const bounds = field.getBoundingClientRect();
            return {
              x: bounds.x,
              right: bounds.right,
              top: bounds.top,
              bottom: bounds.bottom,
              gap:
                input.getBoundingClientRect().top -
                row.getBoundingClientRect().bottom,
              textGap: getComputedStyle(row).columnGap,
            };
          },
        );
        const header = element.firstElementChild!;
        const headerButton = header.firstElementChild!;
        return {
          text: labels.map(style),
          fields,
          fieldGap: fields[1].top - fields[0].bottom,
          rowHeights: [
            ...element.querySelectorAll("label:has(input[type=checkbox])"),
          ].map((label) => label.getBoundingClientRect().height),
          headerHeight: header.getBoundingClientRect().height,
          buttonHeight: headerButton.getBoundingClientRect().height,
          overflow: element.scrollWidth > element.clientWidth,
          valueWrapping: [...element.querySelectorAll("output")].map(
            (output) => getComputedStyle(output).whiteSpace,
          ),
        };
      });
      const size = width < 768 ? 14 : 12;
      const expected = {
        size: `${size}px`,
        height: width < 768 ? "20px" : "16px",
        weight: "500",
        tracking: `${size * 0.04}px`,
      };
      expect(metrics.text.length).toBeGreaterThan(6);
      for (const text of metrics.text) expect(text).toEqual(expected);
      expect(
        await reset.evaluate((element) => {
          const css = getComputedStyle(element);
          return {
            size: css.fontSize,
            height: css.lineHeight,
            weight: css.fontWeight,
            tracking: css.letterSpacing,
          };
        }),
      ).toEqual(expected);
      expect(metrics.overflow).toBe(false);
      expect(metrics.valueWrapping.every((value) => value === "nowrap")).toBe(
        true,
      );
      expect(
        Math.abs(metrics.headerHeight - metrics.buttonHeight),
      ).toBeLessThanOrEqual(1);
      for (const height of metrics.rowHeights)
        expect(height).toBeGreaterThanOrEqual(
          width < 768 || info.project.name === "mobile" ? 44 : 32,
        );
      expect(metrics.fieldGap).toBe(12);
      for (const field of metrics.fields) {
        expect(field.gap).toBe(8);
        expect(field.textGap).toBe("12px");
        expect(field.x).toBe(metrics.fields[0].x);
        expect(field.right).toBe(metrics.fields[0].right);
      }
    }
    await page.screenshot({
      path: `.tmp/playwright-results/photo-graph-controls-${width}-${info.project.name}.png`,
    });
  }
  await close.click();
  const point = await photographPoint(page);
  await page.mouse.move(point.x, point.y);
  await expect(mode(page, "3d").locator("canvas")).toHaveCSS(
    "cursor",
    /pointer|grab/,
  );
  await page.mouse.click(point.x, point.y);
  const dialog = page.getByRole("dialog", { name: /Inspect photograph/ });
  await expect(dialog).toBeVisible();
  const download = dialog.getByRole("link", { name: "Download Original" });
  await expect(download).toHaveCSS("font-size", "14px");
  await expect(download).toHaveCSS("line-height", "20px");
  await expect(download).toHaveCSS("font-weight", "500");
  expect(errors.get(page)).toEqual([]);
});

test("orbiting and dragging work, and both modes restore their own camera and layout", async ({
  page,
}) => {
  await open2D(page);
  const twoD = mode(page, "2d").locator("canvas").first();
  await expect(twoD).toBeVisible();
  await openSettings(page);
  await expect(toggle(page)).toBeEnabled();
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  const bounds = (await twoD.boundingBox())!;
  await page.mouse.move(bounds.width * 0.7, bounds.height * 0.7);
  await page.mouse.wheel(0, -250);
  let before2D = await twoD.screenshot({ scale: "css" });
  await expect
    .poll(async () => {
      const next = await twoD.screenshot({ scale: "css" });
      const difference = await pixelDifference(before2D, next);
      before2D = next;
      return difference;
    })
    .toBeLessThan(0.01);
  await openSettings(page);
  await toggle(page).check();
  const threeD = mode(page, "3d").locator("canvas");
  await expect(threeD).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  await photographPoint(page);
  const beforeOrbit = await threeD.screenshot({ scale: "css" });
  await page.mouse.move(bounds.width - 20, bounds.height - 20);
  await page.mouse.down();
  await page.mouse.move(bounds.width - 150, bounds.height - 90, { steps: 8 });
  await page.mouse.up();
  expect(
    await pixelDifference(
      beforeOrbit,
      await threeD.screenshot({ scale: "css" }),
    ),
  ).toBeGreaterThan(0.05);
  const photo = await photographPoint(page);
  await page.mouse.move(photo.x, photo.y);
  await page.mouse.down();
  await page.mouse.move(photo.x + 25, photo.y + 15, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Match the restored view's pointer position, away from the dragged photo.
  await page.mouse.move(bounds.width * 0.7, bounds.height * 0.7);
  let before3D = await threeD.screenshot({ scale: "css" });
  await expect
    .poll(async () => {
      const next = await threeD.screenshot({ scale: "css" });
      const difference = await pixelDifference(before3D, next);
      before3D = next;
      return difference;
    })
    .toBeLessThan(0.01);
  await openSettings(page);
  await toggle(page).uncheck();
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  await expect(twoD).toBeVisible();
  // Canvas screenshots include the overlaid controls; compare neutral hover states.
  await page.mouse.move(bounds.width * 0.7, bounds.height * 0.7);
  await expect
    .poll(async () =>
      pixelDifference(before2D, await twoD.screenshot({ scale: "css" })),
    )
    .toBeLessThan(0.1);
  await openSettings(page);
  await toggle(page).check();
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  await expect(threeD).toBeVisible();
  await page.mouse.move(bounds.width * 0.7, bounds.height * 0.7);
  await expect
    .poll(async () =>
      pixelDifference(before3D, await threeD.screenshot({ scale: "css" })),
    )
    .toBeLessThan(0.1);
  expect(errors.get(page)).toEqual([]);
});

test("the saved 100-photo archive renders in both themes and resizes without reloading", async ({
  context,
  page,
}, info) => {
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({
      json: {
        nodes: archive.nodes.map((photo) => ({
          id: photo.id,
          sourceUrl: photo.src,
          baseSize: 100,
          aspectRatio: photo.width / photo.height,
          hasKnownAspectRatio: true,
          layerNoise: 0,
          w: 100 * Math.sqrt(photo.width / photo.height),
          h: 100 / Math.sqrt(photo.width / photo.height),
          renderArea: 10000,
        })),
        links: archive.defaultGraph.edges.map((edge) => ({
          source: edge.source,
          target: edge.target,
          value: edge.weight,
          baseValue: edge.weight,
        })),
      },
    }),
  );
  let images = 0;
  page.on("response", (response) => {
    if (response.ok() && response.url().includes("/worked-example/thumbnails/"))
      images += 1;
  });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await enable3D(page);
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  await expect.poll(() => images, { timeout: 20_000 }).toBeGreaterThan(40);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveClass(
      colorScheme === "dark" ? /dark/ : /^(?!.*dark)/,
    );
    await mode(page, "3d").screenshot({
      path: `.tmp/playwright-results/photo-graph-3d-${info.project.name}-${colorScheme}.png`,
    });
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(mode(page, "3d").locator("canvas")).toBeVisible();
  await openSettings(page);
  await expect(
    page.getByRole("button", { name: "Reset", exact: true }),
  ).toBeVisible();
  await expect(toggle(page)).toBeChecked();
  expect(errors.get(page)).toEqual([]);
});

test("3D opens by default on each visit and in the article preview", async ({
  page,
}) => {
  const chunks: string[] = [];
  page.on("request", (request) => {
    if (/PhotoGraph3DRenderer|react-force-graph-3d/.test(request.url()))
      chunks.push(request.url());
  });
  await page.goto("/write-ups/photo-graph");
  await page
    .locator("[data-write-up-preview]")
    .first()
    .scrollIntoViewIfNeeded();
  await expect(mode(page, "3d").locator("canvas").first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByLabel("3D", { exact: true })).toHaveCount(0);
  expect(chunks.length).toBeGreaterThan(0);
  await enable3D(page);
  expect(chunks.length).toBeGreaterThan(0);
  await toggle(page).focus();
  await page.keyboard.press("Space");
  await expect(mode(page, "2d").locator("canvas").first()).toBeVisible();
  await expect(toggle(page)).toBeFocused();
  await page.reload();
  await expect(mode(page, "3d").locator("canvas")).toBeVisible({
    timeout: 30_000,
  });
  expect(errors.get(page)).toEqual([]);
});

test("3D photographs inspect through the shared overlay and settings survive switching", async ({
  page,
}, info) => {
  const initialRequests = await enable3D(page);
  await expect(page.getByText("1600 units", { exact: true })).toBeVisible();
  const repel = page.getByRole("slider", {
    name: "Repel strength",
    exact: true,
  });
  await repel.focus();
  await page.keyboard.press("ArrowRight");
  const value = await repel.inputValue();
  await page
    .getByRole("checkbox", { name: "Show connecting lines", exact: true })
    .uncheck();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  const point = await photographPoint(page);
  await page.mouse.move(point.x, point.y);
  // The graph updates its native raycast/hover target on animation frames.
  await expect(mode(page, "3d").locator("canvas")).toHaveCSS(
    "cursor",
    /pointer|grab/,
  );
  if (info.project.name === "mobile")
    await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  const dialog = page.getByRole("dialog", { name: /Inspect photograph/ });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Download Original" }),
  ).not.toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("region", {
      name: "Interactive photograph graph",
      exact: true,
    }),
  ).toBeFocused();
  await openSettings(page);
  await toggle(page).uncheck();
  await expect(mode(page, "2d").locator("canvas").first()).toBeVisible();
  await expect(repel).toHaveValue(value);
  await expect(
    page.getByRole("checkbox", { name: "Show connecting lines", exact: true }),
  ).not.toBeChecked();
  await toggle(page).check();
  await expect(mode(page, "3d").locator("canvas")).toBeVisible();
  expect(graphRequests.get(page)).toHaveLength(initialRequests);
  expect(errors.get(page)).toEqual([]);
});

test("reset stays beside Projects and Write-up without overlapping graph settings", async ({
  page,
}) => {
  await open2D(page);
  const reset = page.getByRole("button", { name: "Reset", exact: true });
  const projects = page.getByRole("link", { name: "Projects", exact: true });
  const writeUp = page.getByRole("link", { name: "Write-up", exact: true });
  await expect(reset).toBeEnabled();
  for (const width of [320, 390, 844, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const resetBox = (await reset.boundingBox())!;
    const projectsBox = (await projects.boundingBox())!;
    const writeUpBox = (await writeUp.boundingBox())!;
    const controlsBox = (await page
      .getByRole("button", { name: "Open graph controls", exact: true })
      .locator("../..")
      .boundingBox())!;
    expect(resetBox.x + resetBox.width).toBeLessThan(projectsBox.x);
    expect(projectsBox.x + projectsBox.width).toBeLessThan(writeUpBox.x);
    expect(writeUpBox.x + writeUpBox.width).toBeLessThanOrEqual(width);
    expect(resetBox.y).toBe(projectsBox.y);
    expect(resetBox.y).toBe(writeUpBox.y);
    if (width <= 390) {
      expect(resetBox.y + resetBox.height).toBeLessThan(controlsBox.y);
      expect(projectsBox.height).toBeGreaterThanOrEqual(44);
      expect(writeUpBox.height).toBeGreaterThanOrEqual(44);
    } else {
      expect(controlsBox.x + controlsBox.width).toBeLessThan(resetBox.x);
    }
  }
  await openSettings(page);
  await toggle(page).check();
  await expect(mode(page, "3d").locator("canvas")).toBeVisible({
    timeout: 30_000,
  });
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  await expect(reset).toBeVisible();
  await expect(projects).toBeVisible();
  await expect(writeUp).toBeVisible();
  expect(errors.get(page)).toEqual([]);
});

test("only buttons and square slider handles invert, with stable borders and tracks", async ({
  page,
  isMobile,
}, info) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(experience);
  await openSettings(page);
  const checkbox = page.getByRole("checkbox", {
    name: "Show connecting lines",
    exact: true,
  });
  await expect(checkbox).toHaveCSS("border-radius", "0px");
  await expect(checkbox).toHaveCSS("appearance", "none");
  await checkbox.focus();
  await page.keyboard.press("Space");
  await expect(checkbox).not.toBeChecked();
  const slider = page.getByRole("slider", {
    name: "Repel strength",
    exact: true,
  });
  const thumbRadii = await slider.evaluate((input) => {
    const selectors = (input as HTMLInputElement).className
      .split(/\s+/)
      .map((name) => `.${CSS.escape(name)}::-`);
    return Array.from(document.styleSheets)
      .flatMap((sheet) => Array.from(sheet.cssRules))
      .filter(
        (rule): rule is CSSStyleRule =>
          rule instanceof CSSStyleRule &&
          selectors.some((selector) =>
            rule.selectorText.startsWith(selector),
          ) &&
          rule.selectorText.includes("::-webkit-slider-thumb"),
      )
      .map((rule) => rule.style.borderRadius)
      .filter(Boolean);
  });
  // Chromium omits unsupported Gecko pseudo-elements from its CSSOM.
  expect(thumbRadii).toEqual(["0px"]);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveClass(
      colorScheme === "dark" ? /dark/ : /^(?!.*dark)/,
    );
    if (!isMobile) {
      const reset = page.getByRole("button", { name: "Reset", exact: true });
      const original = await reset.evaluate(() => {
        const tokens = getComputedStyle(document.documentElement);
        const color = (token: string) =>
          `rgb(${tokens.getPropertyValue(token).trim().split(/\s+/).join(", ")})`;
        return { background: color("--canvas-rgb"), color: color("--ink-rgb") };
      });
      await expect(reset).toHaveCSS("background-color", original.background);
      await expect(reset).toHaveCSS("color", original.color);
      const border = await reset.evaluate(
        (element) => getComputedStyle(element).borderColor,
      );
      await reset.hover();
      await expect(reset).toHaveCSS("background-color", original.color);
      await expect(reset).toHaveCSS("color", original.background);
      await expect(reset).toHaveCSS("border-color", border);
      for (const name of ["Projects", "Write-up"]) {
        const link = page.getByRole("link", { name, exact: true });
        await link.hover();
        await expect(link).toHaveCSS("background-color", original.color);
        await expect(link).toHaveCSS("border-color", original.color);
      }
      const appearance = (input: Locator) =>
        input.locator("..").evaluate((label) => {
          const style = getComputedStyle(label);
          const checkbox = label.querySelector("input")!;
          return {
            background: style.backgroundColor,
            color: style.color,
            inputBackground: getComputedStyle(checkbox).backgroundColor,
          };
        });
      for (const input of [
        checkbox,
        toggle(page),
        page.getByRole("checkbox", { name: /^(Light|Dark)$/ }),
      ]) {
        await page.mouse.move(0, page.viewportSize()!.height - 1);
        const before = await appearance(input);
        const switchBefore =
          input === checkbox ? null : await switchAppearance(input);
        await input.locator("..").hover();
        expect(await appearance(input)).toEqual(before);
        if (switchBefore)
          expect(await switchAppearance(input)).toEqual(switchBefore);
      }
      const bounds = (await slider.boundingBox())!;
      const fraction = await slider.evaluate((input) => {
        const range = input as HTMLInputElement;
        return (
          (range.valueAsNumber - Number(range.min)) /
          (Number(range.max) - Number(range.min))
        );
      });
      const thumbX = 8 + (bounds.width - 16) * fraction;
      const samples = async () => {
        const { data, info } = await sharp(
          await slider.screenshot({ scale: "css", animations: "disabled" }),
        )
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        const pixel = (x: number) => [
          ...data.subarray(
            (Math.floor(info.height / 2) * info.width + Math.round(x)) *
              info.channels,
            (Math.floor(info.height / 2) * info.width + Math.round(x)) *
              info.channels +
              3,
          ),
        ];
        return { thumb: pixel(thumbX), track: pixel(info.width - 4) };
      };
      await page.mouse.move(0, page.viewportSize()!.height - 1);
      const beforeSlider = await samples();
      await page.mouse.move(bounds.x + thumbX, bounds.y + bounds.height / 2);
      await expect.poll(samples).toEqual({
        thumb: original.background.match(/\d+/g)!.map(Number),
        track: beforeSlider.track,
      });
      await page.mouse.move(
        bounds.x + bounds.width - 4,
        bounds.y + bounds.height / 2,
      );
      await expect.poll(samples).toEqual(beforeSlider);
      await page.mouse.move(0, page.viewportSize()!.height - 1);
    }
    await page
      .getByRole("button", { name: "Close graph controls", exact: true })
      .locator("../..")
      .screenshot({
        path: `.tmp/playwright-results/photo-graph-square-${info.project.name}-${colorScheme}.png`,
        animations: "disabled",
      });
  }
  expect(errors.get(page)).toEqual([]);
});

test("only slider handles drag, tracks do not seek, and keyboard control remains", async ({
  page,
  context,
  isMobile,
}) => {
  await page.goto(experience);
  await openSettings(page);
  const slider = page.getByRole("slider", {
    name: "Repel strength",
    exact: true,
  });
  const initialValue = await slider.inputValue();
  const bounds = (await slider.boundingBox())!;
  const fraction = await slider.evaluate((input) => {
    const range = input as HTMLInputElement;
    return (
      (range.valueAsNumber - Number(range.min)) /
      (Number(range.max) - Number(range.min))
    );
  });
  const thumb = {
    x: bounds.x + 8 + (bounds.width - 16) * fraction,
    y: bounds.y + bounds.height / 2,
  };
  const track = { x: bounds.x + bounds.width - 8, y: thumb.y };
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.matches('input[type="range"]'),
      thumb,
    ),
  ).toBe(true);
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.matches('input[type="range"]'),
      track,
    ),
  ).toBe(false);
  if (isMobile) await page.touchscreen.tap(track.x, track.y);
  else {
    await page.mouse.click(track.x, track.y);
    await page.mouse.down();
    await page.mouse.move(track.x - 40, track.y, { steps: 4 });
    await page.mouse.up();
  }
  await expect(slider).toHaveValue(initialValue);
  if (isMobile) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [thumb],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: thumb.x + 40, y: thumb.y }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await cdp.detach();
  } else {
    await page.mouse.move(thumb.x, thumb.y);
    await page.mouse.down();
    await page.mouse.move(thumb.x + 40, thumb.y, { steps: 8 });
    await page.mouse.up();
  }
  await expect(slider).not.toHaveValue(initialValue);
  const draggedValue = Number(await slider.inputValue());
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  expect(Number(await slider.inputValue())).toBe(draggedValue + 1);
  expect(errors.get(page)).toEqual([]);
});

test("horizontal trackpad scrolling adjusts only the hovered slider in both modes", async ({
  page,
}) => {
  await page.goto(experience);
  await openSettings(page);
  await expect(toggle(page)).toBeEnabled();
  const slider = page.getByRole("slider", {
    name: "Repel strength",
    exact: true,
  });
  const sliders = page.getByRole("slider");
  for (const graphMode of ["2d", "3d"] as const) {
    if (graphMode === "2d") await toggle(page).uncheck();
    if (graphMode === "3d") {
      await toggle(page).check();
      await expect(mode(page, "3d").locator("canvas")).toBeVisible({
        timeout: 30_000,
      });
    }
    const otherValues = await sliders.evaluateAll((inputs) =>
      inputs.slice(1).map((input) => (input as HTMLInputElement).value),
    );
    const initial = Number(await slider.inputValue());
    const bounds = (await slider.boundingBox())!;
    await page.mouse.move(
      bounds.x + bounds.width - 4,
      bounds.y + bounds.height / 2,
    );
    await page.mouse.wheel(48, 0);
    await expect
      .poll(async () => Number(await slider.inputValue()))
      .toBeGreaterThan(initial);
    const increased = Number(await slider.inputValue());
    await expect(slider).toHaveAttribute(
      "aria-valuetext",
      `${(increased * 0.1).toFixed(1)}x`,
    );
    await page.mouse.wheel(-48, 0);
    await expect
      .poll(async () => Number(await slider.inputValue()))
      .toBeLessThan(increased);
    expect(
      await sliders.evaluateAll((inputs) =>
        inputs.slice(1).map((input) => (input as HTMLInputElement).value),
      ),
    ).toEqual(otherValues);
    await expect(slider).not.toBeFocused();
  }
  expect(errors.get(page)).toEqual([]);
});

test("slider wheel input handles fractional gestures and bounds without hijacking vertical scroll or pinch", async ({
  page,
}) => {
  await page.goto(experience);
  await openSettings(page);
  await expect(toggle(page)).toBeEnabled();
  const slider = page.getByRole("slider", {
    name: "Repel strength",
    exact: true,
  });
  const initial = await slider.inputValue();
  for (const delta of [
    { deltaX: 0, deltaY: 60 },
    { deltaX: 8, deltaY: 60 },
    { deltaX: 60, deltaY: 0, ctrlKey: true },
  ]) {
    expect(
      await slider.evaluate((input, delta) => {
        const event = new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          ...delta,
        });
        input.parentElement!.dispatchEvent(event);
        return event.defaultPrevented;
      }, delta),
    ).toBe(false);
    await expect(slider).toHaveValue(initial);
  }
  await slider.focus();
  await page.keyboard.press("Home");
  const min = Number(await slider.getAttribute("min"));
  await slider.evaluate((input) => {
    const range = input as HTMLInputElement;
    const deltaX =
      ((range.getBoundingClientRect().width /
        (Number(range.max) - Number(range.min))) *
        2.5) /
      20;
    for (let index = 0; index < 20; index += 1)
      range.parentElement!.dispatchEvent(
        new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX }),
      );
  });
  await expect(slider).toHaveValue(String(min + 2));
  expect(
    await slider.evaluate((input) => {
      const event = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaX: 1,
        deltaMode: WheelEvent.DOM_DELTA_PAGE,
      });
      input.parentElement!.dispatchEvent(event);
      return event.defaultPrevented;
    }),
  ).toBe(true);
  const max = Number(await slider.getAttribute("max"));
  await expect(slider).toHaveValue(String(max));
  await slider.evaluate((input) =>
    input.parentElement!.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaX: 100000,
      }),
    ),
  );
  await expect(slider).toHaveValue(String(max));
  await slider.evaluate((input) => {
    const range = input as HTMLInputElement;
    const pixelsPerStep =
      range.getBoundingClientRect().width /
      (Number(range.max) - Number(range.min));
    for (let index = 0; index < 10; index += 1)
      range.parentElement!.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaX: pixelsPerStep * 0.05,
        }),
      );
    range.parentElement!.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaX: -pixelsPerStep * 1.25,
      }),
    );
  });
  await expect(slider).toHaveValue(String(max - 1));
  await slider.evaluate((input) =>
    input.parentElement!.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaX: -1,
        deltaMode: WheelEvent.DOM_DELTA_PAGE,
      }),
    ),
  );
  await expect(slider).toHaveValue(String(min));
  await slider.evaluate((input) =>
    input.parentElement!.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaX: 1,
        deltaMode: WheelEvent.DOM_DELTA_LINE,
      }),
    ),
  );
  await expect
    .poll(async () => Number(await slider.inputValue()))
    .toBeGreaterThan(min);
  await page.setViewportSize({ width: 1000, height: 280 });
  const panel = page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .locator("../..");
  const beforeVertical = await slider.inputValue();
  const bounds = (await slider.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width - 4,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.wheel(0, 80);
  await expect
    .poll(() => panel.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  await expect(slider).toHaveValue(beforeVertical);
  expect(errors.get(page)).toEqual([]);
});

test("3D uses nearest-neighbour images with real antialiasing and upgrades zoomed GPU textures", async ({
  context,
  page,
}) => {
  await context.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({
      json: {
        nodes: [-2400, 0, 2400].map((x, index) => ({
          id: String(index + 1),
          sourceUrl: `https://media.dextery.dev/photo-graph/photography-images/${index + 1}.webp`,
          storagePath: `photography-images/${index + 1}.webp`,
          storageProvider: "r2",
          baseSize: 100,
          aspectRatio: 1.6,
          hasKnownAspectRatio: true,
          layerNoise: 0,
          w: 160,
          h: 100,
          renderArea: 16000,
          x,
          y: 0,
          z: 0,
        })),
        links: [],
        defaultGraphControls: {
          ...DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
          chargeMult: 0,
          collideStrength: 0,
          collideIterations: 0,
        },
      },
    }),
  );
  const widths: number[] = [];
  const textureRequests: string[] = [];
  await context.route("https://images.dextery.dev/photo-graph/**", (route) => {
    const width = Number(
      new URL(route.request().url()).searchParams.get("width"),
    );
    widths.push(width);
    textureRequests.push(route.request().url());
    return route.fulfill({
      contentType: "image/svg+xml",
      headers: { "access-control-allow-origin": "*" },
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${Math.round(width / 1.6)}"><rect width="100%" height="100%" fill="#c43b2c"/><path d="M0 0L${width} ${Math.round(width / 1.6)}" stroke="#f2a168" stroke-width="2"/></svg>`,
    });
  });
  await page.addInitScript(() => {
    const uploads: number[] = [];
    const samples: { min: number; mag: number; smoothing: boolean }[] = [];
    Object.assign(window, {
      graphTextureWidths: uploads,
      graphTextureSamples: samples,
    });
    const original = WebGL2RenderingContext.prototype.texSubImage2D;
    WebGL2RenderingContext.prototype.texSubImage2D = function (
      this: WebGL2RenderingContext,
      ...args: Parameters<typeof original>
    ) {
      const image = args.at(-1);
      if (image instanceof HTMLCanvasElement) {
        uploads.push(image.width);
        samples.push({
          min: this.getTexParameter(this.TEXTURE_2D, this.TEXTURE_MIN_FILTER),
          mag: this.getTexParameter(this.TEXTURE_2D, this.TEXTURE_MAG_FILTER),
          smoothing: image.getContext("2d")!.imageSmoothingEnabled,
        });
      }
      return Reflect.apply(original, this, args);
    } as typeof original;
  });
  await enable3D(page);
  const canvas = mode(page, "3d").locator("canvas");
  const resolution = await canvas.evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const bounds = canvas.getBoundingClientRect();
    return {
      width: canvas.width,
      height: canvas.height,
      cssWidth: bounds.width,
      cssHeight: bounds.height,
      dpr: devicePixelRatio,
    };
  });
  const ratio = photoGraphRenderPixelRatio(
    resolution.cssWidth,
    resolution.cssHeight,
    resolution.dpr,
  );
  expect(Math.abs(resolution.width - resolution.cssWidth * ratio)).toBeLessThan(
    1,
  );
  expect(
    Math.abs(resolution.height - resolution.cssHeight * ratio),
  ).toBeLessThan(1);
  expect(
    await canvas.evaluate(
      (element) =>
        (element as HTMLCanvasElement)
          .getContext("webgl2")
          ?.getContextAttributes()?.antialias,
    ),
  ).toBe(true);
  const uploadedWidths = () =>
    page.evaluate(
      () =>
        (window as unknown as { graphTextureWidths: number[] })
          .graphTextureWidths,
    );
  await expect
    .poll(async () => (await uploadedWidths()).length)
    .toBeGreaterThanOrEqual(3);
  const initialWidth = Math.max(...(await uploadedWidths()));
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height * 0.75,
  );
  const zoomRequestStart = textureRequests.length;
  for (let step = 0; step < 8; step += 1) {
    await canvas.dispatchEvent("wheel", {
      deltaY: -500,
      deltaMode: 0,
      ctrlKey: false,
    });
  }
  await expect
    .poll(async () => Math.max(...(await uploadedWidths())), {
      timeout: 15_000,
    })
    .toBeGreaterThan(initialWidth);
  expect(Math.max(...widths)).toBeGreaterThan(initialWidth);
  expect(Math.max(...(await uploadedWidths()))).toBeLessThanOrEqual(
    PHOTO_GRAPH_MAX_TEXTURE_SIDE,
  );
  // Zoom can pass through several legitimate tiers. Wait for both requests and
  // GPU uploads to settle before checking that periodic allocation stays quiet.
  let lastActivity = Date.now();
  let previousActivity = "";
  await expect
    .poll(
      async () => {
        const activity = `${widths.length}:${(await uploadedWidths()).length}`;
        if (activity !== previousActivity) {
          previousActivity = activity;
          lastActivity = Date.now();
        }
        return Date.now() - lastActivity;
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThan(1000);
  const count = widths.length;
  await page.waitForTimeout(1600);
  expect(widths).toHaveLength(count);
  const zoomRequests = textureRequests.slice(zoomRequestStart);
  expect(new Set(zoomRequests).size).toBe(zoomRequests.length);
  const samples = await page.evaluate(
    () =>
      (
        window as unknown as {
          graphTextureSamples: {
            min: number;
            mag: number;
            smoothing: boolean;
          }[];
        }
      ).graphTextureSamples,
  );
  expect(samples.length).toBeGreaterThanOrEqual(3);
  for (const sample of samples)
    expect(sample).toEqual({ min: 0x2600, mag: 0x2600, smoothing: false }); // WebGL NEAREST
  expect(errors.get(page)).toEqual([]);
});

for (const density of [1, 2]) {
  test.describe(`crowded close-ups at density ${density}`, () => {
    test.use({ deviceScaleFactor: density });

    test("a viewport-filling photo upgrades with 102 visible background photos", async ({
      page,
      context,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const aspectRatio = 1.81;
      await context.route("**/api/photo-graph/graph", (route) =>
        route.fulfill({
          json: {
            nodes: Array.from({ length: 103 }, (_, index) => ({
              id: String(index + 1),
              sourceUrl: `https://media.dextery.dev/photo-graph/photography-images/${index + 1}.webp`,
              storagePath: `photography-images/${index + 1}.webp`,
              storageProvider: "r2",
              baseSize: 100,
              aspectRatio,
              hasKnownAspectRatio: true,
              layerNoise: 0,
              w: 160,
              h: 160 / aspectRatio,
              renderArea: (160 * 160) / aspectRatio,
              x: index === 0 ? 0 : (((index - 1) % 17) - 8) * 50,
              y: index === 0 ? 0 : (Math.floor((index - 1) / 17) - 2.5) * 50,
              z: index === 0 ? 0 : -2500,
            })),
            links: [],
            defaultGraphControls: {
              ...DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
              chargeMult: 0,
              collideStrength: 0,
              collideIterations: 0,
            },
          },
        }),
      );
      const requests: string[] = [];
      await context.route(
        "https://images.dextery.dev/photo-graph/**",
        (route) => {
          const url = new URL(route.request().url());
          const width = Number(url.searchParams.get("width"));
          requests.push(url.toString());
          return route.fulfill({
            contentType: "image/svg+xml",
            headers: { "access-control-allow-origin": "*" },
            body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${Math.round(width / aspectRatio)}"><rect width="100%" height="100%" fill="#c43b2c"/></svg>`,
          });
        },
      );
      await page.addInitScript(() => {
        const state = {
          heroScreenWidth: 0,
          peakBytes: 0,
          textures: new Map<
            WebGLTexture,
            { id: string; width: number; height: number }
          >(),
        };
        Object.assign(window, { crowdedGraphTextures: state });
        const sources = new WeakMap<HTMLCanvasElement, string>();
        const drawImage = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (
          this: CanvasRenderingContext2D,
          ...args: Parameters<typeof drawImage>
        ) {
          const image = args[0];
          const id =
            image instanceof HTMLImageElement
              ? new URL(image.src, location.href).pathname.match(
                  /\/(\d+)\.webp$/,
                )?.[1]
              : image instanceof HTMLCanvasElement
                ? sources.get(image)
                : undefined;
          if (id) sources.set(this.canvas, id);
          return Reflect.apply(drawImage, this, args);
        } as typeof drawImage;
        const upload = WebGL2RenderingContext.prototype.texSubImage2D;
        WebGL2RenderingContext.prototype.texSubImage2D = function (
          this: WebGL2RenderingContext,
          ...args: Parameters<typeof upload>
        ) {
          const image = args.at(-1);
          if (image instanceof HTMLCanvasElement && sources.has(image)) {
            const texture = this.getParameter(
              this.TEXTURE_BINDING_2D,
            ) as WebGLTexture;
            state.textures.set(texture, {
              id: sources.get(image)!,
              width: image.width,
              height: image.height,
            });
            state.peakBytes = Math.max(
              state.peakBytes,
              [...state.textures.values()].reduce(
                (sum, entry) => sum + entry.width * entry.height * 4,
                0,
              ),
            );
          }
          return Reflect.apply(upload, this, args);
        } as typeof upload;
        const remove = WebGL2RenderingContext.prototype.deleteTexture;
        WebGL2RenderingContext.prototype.deleteTexture = function (texture) {
          if (texture) state.textures.delete(texture);
          return remove.call(this, texture);
        };
        const names = new WeakMap<WebGLUniformLocation, string>();
        const getUniformLocation =
          WebGL2RenderingContext.prototype.getUniformLocation;
        WebGL2RenderingContext.prototype.getUniformLocation = function (
          ...args
        ) {
          const result = Reflect.apply(getUniformLocation, this, args);
          if (result) names.set(result, args[1]);
          return result;
        };
        let projection = 0;
        const matrix = WebGL2RenderingContext.prototype.uniformMatrix4fv;
        WebGL2RenderingContext.prototype.uniformMatrix4fv = function (...args) {
          const name = args[0] && names.get(args[0]);
          const values = args[2] as Float32Array;
          if (name === "projectionMatrix") projection = values[0];
          if (
            name === "modelViewMatrix" &&
            Math.abs(values[12]) < 0.01 &&
            Math.abs(values[13]) < 0.01 &&
            values[14] < 0
          ) {
            state.heroScreenWidth =
              (Math.abs((values[0] * projection) / values[14]) *
                (this.canvas as HTMLCanvasElement).clientWidth) /
              2;
          }
          return Reflect.apply(matrix, this, args);
        };
      });
      await enable3D(page);
      const canvas = mode(page, "3d").locator("canvas");
      const sample = () =>
        page.evaluate(() => {
          const state = (
            window as unknown as {
              crowdedGraphTextures: {
                heroScreenWidth: number;
                peakBytes: number;
                textures: Map<
                  WebGLTexture,
                  { id: string; width: number; height: number }
                >;
              };
            }
          ).crowdedGraphTextures;
          const textures = [...state.textures.values()];
          return {
            screenWidth: state.heroScreenWidth,
            hero: textures.find(({ id }) => id === "1"),
            backgrounds: textures.filter(({ id }) => id !== "1"),
            count: state.textures.size,
            peakBytes: state.peakBytes,
          };
        });
      await expect
        .poll(async () => (await sample()).count, { timeout: 20_000 })
        .toBe(103);
      const initialWidth = (await sample()).hero!.width;
      // At z=-2500 the final tiers are 64/128px. Fitting the rounded SVG
      // height to whole texture rows can cost one row's worth of width.
      const minThumbnail = 64 * density - Math.ceil(aspectRatio);
      const minHeight = Math.round((64 * density) / aspectRatio) - 1;
      const backgroundIds = Array.from({ length: 102 }, (_, i) =>
        String(i + 2),
      ).sort();
      await page
        .getByRole("button", { name: "Close graph controls", exact: true })
        .click();
      for (let pass = 0; pass < 2; pass += 1) {
        await zoomCrowdedGraph(canvas);
        const screenWidth = (await sample()).screenWidth;
        expect(screenWidth).toBeGreaterThanOrEqual(1440 * 0.8);
        expect(screenWidth).toBeLessThan(1440 * 1.05);
        // The foreground can finish before the last 112px → 128px upgrades.
        const requiredWidth = Math.floor(screenWidth * density) - 1;
        const expectCloseUp = async () => {
          const { hero, backgrounds, count, peakBytes } = await sample();
          expect(count).toBe(103);
          expect(hero?.width).toBeGreaterThanOrEqual(requiredWidth);
          expect(hero?.height).toBeGreaterThanOrEqual(
            Math.floor((screenWidth * density) / aspectRatio) - 1,
          );
          expect(hero?.width).toBeGreaterThan(initialWidth);
          if (density === 2) expect(hero?.width).toBeGreaterThan(1280);
          expect(backgrounds.map(({ id }) => id).sort()).toEqual(backgroundIds);
          expect(
            backgrounds.filter(
              ({ width, height }) => width < minThumbnail || height < minHeight,
            ),
          ).toEqual([]);
          expect(peakBytes).toBeLessThanOrEqual(PHOTO_GRAPH_TEXTURE_BUDGET);
        };
        await expect(expectCloseUp).toPass({ timeout: 15_000 });
        await page.waitForTimeout(600);
        const count = requests.length;
        await page.waitForTimeout(1600);
        expect(requests).toHaveLength(count);
        await expectCloseUp();
        if (pass === 0) {
          await page
            .getByRole("button", { name: "Reset", exact: true })
            .click();
          await expect
            .poll(async () => (await sample()).hero?.width ?? Infinity)
            .toBeLessThan(initialWidth + 2);
        }
      }
      expect(errors.get(page)).toEqual([]);
    });
  });
}

test.describe("Retina rendering", () => {
  test.use({ deviceScaleFactor: 2 });

  test("3D keeps a sharp backing buffer through density, viewport and mode changes", async ({
    page,
    context,
    isMobile,
  }) => {
    await page.addInitScript(() => {
      const state = { tracking: false, allocations: [] as number[] };
      Object.assign(window, { graphBufferAllocations: state });
      for (const property of ["width", "height"] as const) {
        const descriptor = Object.getOwnPropertyDescriptor(
          HTMLCanvasElement.prototype,
          property,
        )!;
        Object.defineProperty(HTMLCanvasElement.prototype, property, {
          ...descriptor,
          set(this: HTMLCanvasElement, value: number) {
            descriptor.set!.call(this, value);
            if (state.tracking && this.closest('[data-graph-mode="3d"]'))
              state.allocations.push(this.width * this.height);
          },
        });
      }
    });
    await enable3D(page);
    const expectResolution = async (dpr: number) => {
      await expect
        .poll(async () => {
          const size = await mode(page, "3d")
            .locator("canvas")
            .evaluate((element) => {
              const canvas = element as HTMLCanvasElement;
              const bounds = canvas.getBoundingClientRect();
              const gl = canvas.getContext("webgl2")!;
              return {
                width: canvas.width,
                height: canvas.height,
                cssWidth: bounds.width,
                cssHeight: bounds.height,
                dpr: devicePixelRatio,
                viewport: [...(gl.getParameter(gl.VIEWPORT) as Int32Array)],
              };
            });
          const ratio = photoGraphRenderPixelRatio(
            size.cssWidth,
            size.cssHeight,
            dpr,
          );
          return {
            dpr: size.dpr,
            widthError: size.width - Math.floor(size.cssWidth * ratio),
            heightError: size.height - Math.floor(size.cssHeight * ratio),
            viewportMatches:
              size.viewport.join(",") ===
              [0, 0, size.width, size.height].join(","),
          };
        })
        .toEqual({ dpr, widthError: 0, heightError: 0, viewportMatches: true });
    };
    await expectResolution(2);
    await page.evaluate(() => {
      (
        window as unknown as { graphBufferAllocations: { tracking: boolean } }
      ).graphBufferAllocations.tracking = true;
    });
    const viewport = page.viewportSize()!;
    const cdp = await context.newCDPSession(page);
    for (const deviceScaleFactor of [1, 2]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        ...viewport,
        deviceScaleFactor,
        mobile: isMobile,
      });
      // CDP changes density without emitting the real browser's screen-change
      // notification, even though resolution queries now have different matches.
      await page.evaluate(() => window.dispatchEvent(new Event("resize")));
      await expectResolution(deviceScaleFactor);
    }
    for (const viewport of [
      { width: 3840, height: 2160 },
      { width: 1920, height: 1080 },
      { width: 1600, height: 2400 },
      { width: 2400, height: 1600 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(viewport);
      await expectResolution(2);
    }
    await toggle(page).uncheck();
    await expect(mode(page, "2d").locator("canvas").first()).toBeVisible();
    await toggle(page).check();
    await expectResolution(2);
    const allocations = await page.evaluate(
      () =>
        (
          window as unknown as {
            graphBufferAllocations: { allocations: number[] };
          }
        ).graphBufferAllocations.allocations,
    );
    expect(allocations.length).toBeGreaterThan(0);
    expect(Math.max(...allocations)).toBeLessThanOrEqual(
      PHOTO_GRAPH_RENDER_PIXEL_BUDGET,
    );
    await cdp.detach();
    expect(errors.get(page)).toEqual([]);
  });
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`reset moves the camera without reloading, with ${reducedMotion} motion`, async ({
    context,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await context.route("**/api/photo-graph/graph", (route) =>
      route.fulfill({
        json: {
          nodes: [-600, 0, 600].map((x, index) => ({
            id: String(index),
            sourceUrl: `/__photo-graph-test.svg?id=${index}`,
            baseSize: 100,
            aspectRatio: 1.6,
            hasKnownAspectRatio: true,
            layerNoise: 0,
            w: 160,
            h: 100,
            renderArea: 16000,
            x,
            y: 0,
            z: 0,
          })),
          links: [],
          defaultGraphControls: {
            ...DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
            chargeMult: 0,
            collideStrength: 0,
            collideIterations: 0,
          },
        },
      }),
    );
    await page.addInitScript(() => {
      type Sample = { mode: string; value: number; time: number };
      const state: { samples: Sample[]; tracking: boolean } = {
        samples: [],
        tracking: false,
      };
      Object.assign(window, { graphResetSamples: state });
      const drawImage = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (
        this: CanvasRenderingContext2D,
        ...args: Parameters<typeof drawImage>
      ) {
        if (state.tracking && this.canvas.closest('[data-graph-mode="2d"]'))
          state.samples.push({
            mode: "2d",
            value: this.getTransform().a,
            time: performance.now(),
          });
        return Reflect.apply(drawImage, this, args);
      } as typeof drawImage;
      const locations = new WeakSet<WebGLUniformLocation>();
      const getUniformLocation =
        WebGL2RenderingContext.prototype.getUniformLocation;
      WebGL2RenderingContext.prototype.getUniformLocation = function (
        this: WebGL2RenderingContext,
        ...args: Parameters<typeof getUniformLocation>
      ) {
        const location = Reflect.apply(getUniformLocation, this, args);
        if (location && args[1] === "modelViewMatrix") locations.add(location);
        return location;
      };
      const uniformMatrix = WebGL2RenderingContext.prototype.uniformMatrix4fv;
      WebGL2RenderingContext.prototype.uniformMatrix4fv = function (
        this: WebGL2RenderingContext,
        ...args: Parameters<typeof uniformMatrix>
      ) {
        if (state.tracking && args[0] && locations.has(args[0]))
          state.samples.push({
            mode: "3d",
            value: Number((args[2] as Float32Array)[14]),
            time: performance.now(),
          });
        return Reflect.apply(uniformMatrix, this, args);
      } as typeof uniformMatrix;
    });
    await open2D(page);
    await expect(
      page.getByRole("button", { name: "Reset", exact: true }),
    ).toBeEnabled();
    const initialRequests = graphRequests.get(page)!.length;
    for (const name of ["2d", "3d"] as const) {
      if (name === "3d") {
        await openSettings(page);
        await toggle(page).check();
        await expect(mode(page, "3d").locator("canvas")).toBeVisible({
          timeout: 30_000,
        });
        await page
          .getByRole("button", { name: "Close graph controls", exact: true })
          .click();
        await photographPoint(page);
      }
      const canvas = mode(page, name).locator("canvas").first();
      await expect(canvas).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Reset", exact: true }),
      ).toBeEnabled();
      const bounds = (await canvas.boundingBox())!;
      await page.mouse.move(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height * 0.75,
      );
      const before = await canvas.screenshot({ scale: "css" });
      await canvas.dispatchEvent("wheel", {
        deltaY: -1200,
        deltaMode: 0,
        ctrlKey: false,
      });
      await expect
        .poll(async () =>
          pixelDifference(before, await canvas.screenshot({ scale: "css" })),
        )
        .toBeGreaterThan(0.1);
      let previous = await canvas.screenshot({ scale: "css" });
      await expect
        .poll(async () => {
          const next = await canvas.screenshot({ scale: "css" });
          const difference = await pixelDifference(previous, next);
          previous = next;
          return difference;
        })
        .toBeLessThan(0.01);
      await page.evaluate(() => {
        const state = (
          window as unknown as {
            graphResetSamples: { samples: unknown[]; tracking: boolean };
          }
        ).graphResetSamples;
        state.samples = [];
        state.tracking = true;
      });
      await page.getByRole("button", { name: "Reset", exact: true }).click();
      await page.waitForTimeout(1100);
      const samples = await page.evaluate((mode) => {
        const state = (
          window as unknown as {
            graphResetSamples: {
              samples: { mode: string; value: number; time: number }[];
              tracking: boolean;
            };
          }
        ).graphResetSamples;
        state.tracking = false;
        const unique = new Map<string, number>();
        for (const sample of state.samples.filter(
          (sample) => sample.mode === mode,
        ))
          if (!unique.has(sample.value.toFixed(4)))
            unique.set(sample.value.toFixed(4), sample.time);
        return [...unique.values()];
      }, name);
      expect(samples.length).toBeGreaterThan(0);
      expect(
        await pixelDifference(
          previous,
          await canvas.screenshot({ scale: "css" }),
        ),
      ).toBeGreaterThan(0.1);
      if (reducedMotion === "reduce")
        expect(samples.length).toBeLessThanOrEqual(2);
      else {
        expect(samples.length).toBeGreaterThanOrEqual(4);
        expect(samples.at(-1)! - samples[0]).toBeGreaterThan(600);
      }
      expect(graphRequests.get(page)).toHaveLength(initialRequests);
    }
    expect(errors.get(page)).toEqual([]);
  });
}

test("repeated switches release owned WebGL contexts and never accumulate canvases", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const contexts: {
      canvas: HTMLCanvasElement;
      gl: WebGL2RenderingContext;
    }[] = [];
    Object.assign(window, { graphContexts: contexts });
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      options?: unknown,
    ) {
      const result = original.call(
        this,
        type as "2d",
        options as CanvasRenderingContext2DSettings,
      );
      if (
        type === "webgl2" &&
        result &&
        !contexts.some(({ canvas }) => canvas === this)
      )
        contexts.push({
          canvas: this,
          gl: result as unknown as WebGL2RenderingContext,
        });
      return result;
    } as typeof original;
  });
  const initialRequests = await enable3D(page);
  for (let cycle = 0; cycle < 4; cycle += 1) {
    await toggle(page).uncheck();
    await expect(mode(page, "2d").locator("canvas").first()).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const { graphContexts } = window as unknown as {
            graphContexts: {
              canvas: HTMLCanvasElement;
              gl: WebGL2RenderingContext;
            }[];
          };
          return graphContexts.every(
            ({ canvas, gl }) => !canvas.isConnected && gl.isContextLost(),
          );
        }),
      )
      .toBe(true);
    await toggle(page).check();
    await expect(mode(page, "3d").locator("canvas")).toHaveCount(1);
  }
  expect(graphRequests.get(page)).toHaveLength(initialRequests);
  expect(errors.get(page)).toEqual([]);
});

test("context loss restores 2D with an accessible explanation and a retry", async ({
  page,
}) => {
  const initialRequests = await enable3D(page);
  const browser = await selectBrowserPhotograph(page);
  await page
    .getByRole("button", { name: "Close graph controls", exact: true })
    .click();
  await mode(page, "3d").locator("canvas").dispatchEvent("webglcontextlost");
  await expect(mode(page, "2d").locator("canvas").first()).toBeVisible();
  // The outgoing loading overlay also has status semantics during its exit.
  const fallback = page
    .getByRole("status")
    .filter({ hasText: /3D is unavailable on this device/ });
  await expect(fallback).toBeVisible();
  await expect(fallback).toContainText("Showing 2D");
  await expect(fallback).toContainText("you can try 3D again");
  expect(await browser!.evaluate((element) => element.isConnected)).toBe(true);
  await expect(
    page.getByLabel("Select a photograph", { exact: true }),
  ).toHaveValue("related");
  await page.setViewportSize({ width: 844, height: 390 });
  const disclosure = page.locator("details");
  const disclosureBounds = (await disclosure.boundingBox())!;
  const statusBounds = (await fallback.boundingBox())!;
  expect(disclosureBounds.y).toBeGreaterThanOrEqual(0);
  expect(disclosureBounds.y + disclosureBounds.height).toBeLessThanOrEqual(
    statusBounds.y,
  );
  expect(statusBounds.y + statusBounds.height).toBeLessThanOrEqual(390);
  await openSettings(page);
  await expect(toggle(page)).not.toBeChecked();
  await toggle(page).check();
  await expect(mode(page, "3d").locator("canvas")).toBeVisible();
  expect(graphRequests.get(page)).toHaveLength(initialRequests);
});

test("force sliders still rearrange a restored view, including settings changed in the other mode", async ({
  page,
}) => {
  await enable3D(page);
  await toggle(page).uncheck();
  const twoD = mode(page, "2d").locator("canvas").first();
  await expect(twoD).toBeVisible();
  const before2D = await twoD.screenshot({ scale: "css" });
  const distance = page.getByRole("slider", {
    name: "Widest link distance",
    exact: true,
  });
  await distance.focus();
  await page.keyboard.press("End");
  await expect
    .poll(async () =>
      pixelDifference(before2D, await twoD.screenshot({ scale: "css" })),
    )
    .toBeGreaterThan(0.1);
  await toggle(page).check();
  const threeD = mode(page, "3d").locator("canvas");
  await expect(threeD).toBeVisible();
  await expect(page.getByText("8000 units", { exact: true })).toBeVisible();
  const before3D = await threeD.screenshot({ scale: "css" });
  await distance.focus();
  await page.keyboard.press("Home");
  await expect
    .poll(async () =>
      pixelDifference(before3D, await threeD.screenshot({ scale: "css" })),
    )
    .toBeGreaterThan(0.1);
  expect(errors.get(page)).toEqual([]);
});

test.describe("bounded texture budget", () => {
  // Keep desktop at 1x and mobile at 2x; native DPR has separate coverage.
  test.use({
    deviceScaleFactor: async ({ isMobile }, provide) => {
      await provide(isMobile ? 2 : 1);
    },
  });

  test("texture-budget pressure downscales visible photos without repeatedly fetching them", async ({
    context,
    page,
  }) => {
    test.setTimeout(100_000);
    await context.route("**/api/photo-graph/graph", (route) =>
      route.fulfill({
        json: {
          nodes: Array.from({ length: 103 }, (_, index) => ({
            id: String(index),
            sourceUrl: `/__photo-graph-test.svg?id=${index}`,
            baseSize: 1000,
            aspectRatio: 1,
            hasKnownAspectRatio: true,
            layerNoise: 0,
            w: 1000,
            h: 1000,
            renderArea: 1000000,
            // Keep the native viewport and overlap all 103 sprites, but
            // spread their centres to bound software rasterization. Fitting
            // 1650 units into 720px at 1x or 390px at 2x still requires
            // > 375 physical pixels per photo before budget downscaling.
            x: ((index % 11) - 5) * 65,
            y: (Math.floor(index / 11) - 4.5) * 72,
            z: 0,
          })),
          links: [],
          defaultGraphControls: {
            ...DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
            chargeMult: 0,
            collideStrength: 0,
            collideIterations: 0,
          },
        },
      }),
    );
    await context.route("**/__photo-graph-test.svg*", (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        // 103 x 512² RGBA pixels still exceed 48 MiB, without 1024² decode cost.
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#c43b2c"/></svg>',
      }),
    );
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("__photo-graph-test.svg"))
        requests.push(request.url());
    });
    type Upload = { width: number; height: number; source?: string };
    await page.addInitScript(() => {
      const uploads: Upload[] = [];
      Object.assign(window, { graphTextureUploads: uploads });
      const sources = new WeakMap<HTMLCanvasElement, string>();
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (
        this: CanvasRenderingContext2D,
        ...args: Parameters<typeof draw>
      ) {
        const image = args[0];
        const source =
          image instanceof HTMLImageElement
            ? image.src
            : image instanceof HTMLCanvasElement
              ? sources.get(image)
              : undefined;
        const result = Reflect.apply(draw, this, args);
        if (source) sources.set(this.canvas, source);
        else sources.delete(this.canvas);
        return result;
      } as typeof draw;
      const original = WebGL2RenderingContext.prototype.texSubImage2D;
      WebGL2RenderingContext.prototype.texSubImage2D = function (
        this: WebGL2RenderingContext,
        ...args: Parameters<typeof original>
      ) {
        const image = args.at(-1);
        const result = Reflect.apply(original, this, args);
        if (image instanceof HTMLCanvasElement)
          uploads.push({
            width: image.width,
            height: image.height,
            source: sources.get(image),
          });
        return result;
      } as typeof original;
    });
    await enable3D(page);
    // Hosted software WebGL can take 40s just to reach the last batch of
    // overlapping sprites. Wait for all uploads before measuring refetches.
    // Sample in Chromium: tracing repeated driver round trips can delay the
    // final sample past the deadline even after upload 103 has completed.
    await page.waitForFunction(
      () => {
        const { graphTextureUploads } = window as unknown as {
          graphTextureUploads: Upload[];
        };
        return (
          graphTextureUploads.filter(
            ({ width, height }) => width === 349 && height === 349,
          ).length >= 103
        );
      },
      undefined,
      { timeout: 75_000, polling: 100 },
    );
    const uploads = await page.evaluate(
      () =>
        (
          window as unknown as {
            graphTextureUploads: Upload[];
          }
        ).graphTextureUploads,
    );
    expect(uploads.length).toBeGreaterThanOrEqual(103);
    expect(
      uploads.every(({ width, height }) => width <= 349 && height <= 349),
    ).toBe(true);
    expect(new Set(requests).size).toBe(103);
    expect(requests).toHaveLength(103);
    const budgetUploads = uploads.filter(
      ({ width, height }) => width === 349 && height === 349,
    );
    expect(budgetUploads).toHaveLength(103);
    const expected = Array.from(
      { length: 103 },
      (_, id) => new URL(`/__photo-graph-test.svg?id=${id}`, page.url()).href,
    ).sort();
    expect([...requests].sort()).toEqual(expected);
    expect(budgetUploads.map(({ source }) => source).sort()).toEqual(expected);
    const count = requests.length;
    // Observe several real 500 ms budget scans; a static viewport must stay quiet.
    await page.waitForTimeout(1600);
    expect(requests).toHaveLength(count);
    expect(errors.get(page)).toEqual([]);
  });
});

test("unsupported WebGL falls back without breaking graph controls", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      options?: unknown,
    ) {
      if (/webgl/i.test(type)) return null;
      return original.call(
        this,
        type as "2d",
        options as CanvasRenderingContext2DSettings,
      );
    } as typeof original;
  });
  await page.goto(experience);
  await openSettings(page);
  const browser = await selectBrowserPhotograph(page);
  await expect(toggle(page)).toBeEnabled();
  await expect(page.getByText(/3D is unavailable on this device/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(toggle(page)).not.toBeChecked();
  await expect(mode(page, "2d").locator("canvas").first()).toBeVisible();
  expect(await browser!.evaluate((element) => element.isConnected)).toBe(true);
  await expect(
    page.getByLabel("Select a photograph", { exact: true }),
  ).toHaveValue("related");
  await expect(
    page.getByRole("slider", { name: "Repel strength", exact: true }),
  ).toBeEnabled();
});

test("a failed lazy chunk retains 2D and reports how to retry", async ({
  context,
  page,
}) => {
  await context.route("**/*PhotoGraph3DRenderer*", (route) => route.abort());
  await page.goto(experience);
  await openSettings(page);
  const browser = await selectBrowserPhotograph(page);
  await expect(toggle(page)).toBeEnabled();
  const fallback = page
    .getByRole("status")
    .filter({ hasText: /3D could not load/ });
  await expect(fallback).toBeVisible({
    timeout: 30_000,
  });
  await expect(fallback).toContainText("Showing 2D");
  await expect(fallback).toContainText("enable 3D to try again");
  await expect(toggle(page)).not.toBeChecked();
  await expect(mode(page, "2d").locator("canvas").first()).toBeVisible();
  expect(await browser!.evaluate((element) => element.isConnected)).toBe(true);
  await expect(
    page.getByLabel("Select a photograph", { exact: true }),
  ).toHaveValue("related");
});

test("turning off 3D during its download ignores the stale completion", async ({
  context,
  page,
}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route("**/*PhotoGraph3DRenderer*", async (route) => {
    await held;
    await route.continue();
  });
  try {
    await page.goto(experience);
    await openSettings(page);
    const browser = await selectBrowserPhotograph(page);
    await expect(toggle(page)).toBeEnabled();
    const initialRequests = graphRequests.get(page)!.length;
    await expect(toggle(page)).toBeChecked();
    await expect(
      page.getByText("Loading 3D view…", { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Select a photograph", { exact: true }).focus();
    expect(await browser!.evaluate((element) => element.isConnected)).toBe(
      true,
    );
    await expect(
      page.getByLabel("Select a photograph", { exact: true }),
    ).toHaveValue("related");
    await toggle(page).focus();
    await toggle(page).uncheck();
    release();
    await expect(mode(page, "2d").locator("canvas").first()).toBeVisible();
    await expect(toggle(page)).not.toBeChecked();
    await toggle(page).check();
    await expect(mode(page, "3d").locator("canvas")).toBeVisible({
      timeout: 30_000,
    });
    expect(graphRequests.get(page)).toHaveLength(initialRequests);
    expect(errors.get(page)).toEqual([]);
  } finally {
    release();
  }
});

test("completing a delayed 3D import does not replace or defocus the browser", async ({
  context,
  page,
}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route("**/*PhotoGraph3DRenderer*", async (route) => {
    await held;
    await route.continue();
  });
  try {
    await page.goto(experience);
    await openSettings(page);
    const browser = await selectBrowserPhotograph(page);
    const initialRequests = graphRequests.get(page)!.length;
    await expect(toggle(page)).toBeChecked();
    await expect(
      page.getByText("Loading 3D view…", { exact: true }),
    ).toBeVisible();
    const select = page.getByLabel("Select a photograph", { exact: true });
    await select.focus();
    release();
    await expect(mode(page, "3d").locator("canvas")).toBeVisible({
      timeout: 30_000,
    });
    await expect(select).toBeFocused();
    await expect(select).toHaveValue("related");
    expect(await browser!.evaluate((element) => element.isConnected)).toBe(
      true,
    );
    expect(graphRequests.get(page)).toHaveLength(initialRequests);
  } finally {
    release();
  }
});

async function pinned3DScene(page: Page) {
  await page.emulateMedia({ colorScheme: "light" });
  const requests: string[] = [];
  await page.route("**/api/photo-graph/graph", (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      json: {
        nodes: [-350, 0, 350].map((x, index) => ({
          id: String(index),
          sourceUrl: `/__photo-graph-test.svg?id=${index}`,
          baseSize: 100,
          aspectRatio: 1.6,
          hasKnownAspectRatio: true,
          layerNoise: 0,
          w: 160,
          h: 100,
          renderArea: 16000,
          x,
          y: 0,
          z: 0,
          fx: x,
          fy: 0,
          fz: 0,
        })),
        links: [{ source: "0", target: "1", value: 0.8, baseValue: 0.8 }],
      },
    });
  });
  await page.addInitScript(() => {
    const draws = new WeakMap<HTMLCanvasElement, number>();
    Object.assign(window, { webglDraws: draws });
    const gl = WebGL2RenderingContext.prototype;
    for (const method of ["drawArrays", "drawElements"] as const) {
      const draw = gl[method];
      gl[method] = function (this: WebGL2RenderingContext, ...args: number[]) {
        if (this.canvas instanceof HTMLCanvasElement)
          draws.set(this.canvas, (draws.get(this.canvas) ?? 0) + 1);
        Reflect.apply(draw, this, args);
      };
    }
  });
  return requests;
}

function sceneDraws(canvas: Locator, frames = 0) {
  return canvas.evaluate(async (element, frames) => {
    if (!(element instanceof HTMLCanvasElement))
      throw new Error("Expected the WebGL canvas");
    if (!("webglDraws" in window) || !(window.webglDraws instanceof WeakMap))
      throw new Error("Expected the WebGL draw probe");
    for (let frame = 0; frame < frames; frame++)
      await new Promise(requestAnimationFrame);
    const count: unknown = window.webglDraws.get(element);
    return typeof count === "number" ? count : 0;
  }, frames);
}

async function waitForSceneIdle(canvas: Locator) {
  await expect
    .poll(
      async () => {
        const before = await sceneDraws(canvas);
        return (await sceneDraws(canvas, 30)) - before;
      },
      { timeout: 15_000, message: "No WebGL draws over 30 foreground frames" },
    )
    .toBe(0);
}

test("retained 3D preview suspends draws offscreen and document-hidden and resumes the same view", async ({
  page,
}) => {
  const requests = await pinned3DScene(page);
  await page.goto("/write-ups/photo-graph");
  const canvas = page
    .locator("[data-write-up-preview]")
    .locator('[data-graph-mode="3d"] canvas');
  const showPreview = () =>
    canvas.evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
  await showPreview();
  await photographPoint(page);
  const original = await canvas.elementHandle();
  const screenshot = () => canvas.screenshot({ scale: "css" });
  const initialView = await screenshot();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height / 2);
  await page.mouse.wheel(0, 300);
  await page.mouse.move(0, 0);
  await expect
    .poll(async () => pixelDifference(initialView, await screenshot()))
    .toBeGreaterThan(0.1);
  const retainedView = await screenshot();
  const initialRequests = requests.length;
  expect(initialRequests).toBeGreaterThan(0);

  const setDocumentHidden = (hidden: boolean) =>
    page.evaluate((hidden) => {
      if (hidden) {
        Object.defineProperties(document, {
          hidden: { configurable: true, get: () => true },
          visibilityState: { configurable: true, get: () => "hidden" },
        });
      } else {
        Reflect.deleteProperty(document, "hidden");
        Reflect.deleteProperty(document, "visibilityState");
      }
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);

  for (const suspension of ["offscreen", "document hidden"] as const) {
    await test.step(suspension, async () => {
      if (suspension === "offscreen") {
        await canvas.evaluate((element) =>
          window.scrollBy({
            top: element.getBoundingClientRect().bottom + 32,
            behavior: "instant",
          }),
        );
        await expect(canvas).not.toBeInViewport();
      } else {
        await setDocumentHidden(true);
      }
      await waitForSceneIdle(canvas);
      const suspended = await sceneDraws(canvas);
      for (const colorScheme of ["dark", "light"] as const) {
        await page.emulateMedia({ colorScheme });
        await expect(page.locator("html")).toHaveCSS(
          "color-scheme",
          colorScheme,
        );
        expect(await sceneDraws(canvas, 30)).toBe(suspended);
      }
      if (suspension === "offscreen") await showPreview();
      else await setDocumentHidden(false);
      await expect.poll(() => sceneDraws(canvas)).toBeGreaterThan(suspended);
      expect(
        await canvas.evaluate((element, first) => element === first, original),
      ).toBe(true);
      await expect
        .poll(async () => pixelDifference(retainedView, await screenshot()))
        .toBeLessThan(0.01);
      expect(requests).toHaveLength(initialRequests);
    });
  }
  expect(errors.get(page)).toEqual([]);
});

test("settled 3D scene repaints its background and connecting line after settings toggles", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop theme switch and fixed projected line sample");
  await page.setViewportSize({ width: 1280, height: 800 });
  const requests = await pinned3DScene(page);
  await enable3D(page);
  await photographPoint(page);
  const canvas = mode(page, "3d").locator("canvas");
  const theme = page.getByRole("checkbox", { name: /^(Light|Dark)$/ });
  const lines = page.getByRole("checkbox", { name: "Show connecting lines" });
  const connectionRegion = { x: 384, y: 388, width: 32, height: 24 };
  const sampleScene = async () => {
    const pixels = await sharp(
      await page.screenshot({
        clip: connectionRegion,
        scale: "css",
      }),
    )
      .greyscale()
      .raw()
      .toBuffer();
    const background = pixels[0];
    const contrast = pixels.reduce(
      (peak, pixel) => Math.max(peak, Math.abs(pixel - background)),
      0,
    );
    return { background, lineVisible: contrast > 30 };
  };
  await expect
    .poll(sampleScene)
    .toEqual({ background: 255, lineVisible: true });
  const initialRequests = requests.length;
  expect(initialRequests).toBeGreaterThan(0);
  for (const { control, background, lineVisible } of [
    { control: theme, background: 0, lineVisible: true },
    { control: lines, background: 0, lineVisible: false },
    { control: lines, background: 0, lineVisible: true },
    { control: theme, background: 255, lineVisible: true },
  ]) {
    await waitForSceneIdle(canvas);
    const before = await sceneDraws(canvas);
    await control.press("Space");
    await expect.poll(sampleScene).toEqual({ background, lineVisible });
    expect(await sceneDraws(canvas)).toBeGreaterThan(before);
  }
  expect(requests).toHaveLength(initialRequests);
  expect(errors.get(page)).toEqual([]);
});

// Drive each wheel step from the rendered WebGL projection, without
// a round trip to the test runner for every intermediate frame.
async function zoomCrowdedGraph(canvas: Locator) {
  const widths = await canvas.evaluate(async (element) => {
    const state = Reflect.get(window, "crowdedGraphTextures") as {
      heroScreenWidth: number;
    };
    const measured = [state.heroScreenWidth];
    for (let step = 0; step < 80; step += 1) {
      const before = state.heroScreenWidth;
      if (before >= 1440 * 0.8) break;
      element.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          composed: true,
          deltaY: before < 1440 * 0.4 ? -100 : -10,
        }),
      );
      const deadline = performance.now() + 5000;
      while (state.heroScreenWidth <= before) {
        if (performance.now() >= deadline)
          throw Error(`No zoom after wheel step ${step + 1}`);
        await new Promise<number>((resolve) => requestAnimationFrame(resolve));
      }
      measured.push(state.heroScreenWidth);
    }
    return measured;
  });
  for (let i = 1; i < widths.length; i++)
    expect(widths[i]).toBeGreaterThan(widths[i - 1]);
}
