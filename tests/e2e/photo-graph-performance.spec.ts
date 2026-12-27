import { expect, test, type Locator } from "@playwright/test";
import { DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS } from "../../lib/photo-graph/graph-controls";

type PaintWindow = Window & {
  graphPaints: WeakMap<HTMLCanvasElement, number>;
  graphAnimationFrames: number;
};
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#c43b2c"/></svg>';
const payload = {
  nodes: Array.from({ length: 8 }, (_, index) => ({
    id: String(index + 1),
    sourceUrl: `/__graph-performance.svg?id=${index + 1}`,
    baseSize: 400,
    aspectRatio: 1.5,
    hasKnownAspectRatio: true,
    layerNoise: 0,
    w: 600,
    h: 400,
    renderArea: 240000,
    x: (index % 4) * 240 - 360,
    y: Math.floor(index / 4) * 200 - 100,
  })),
  links: [{ source: "1", target: "2", value: 0.8, baseValue: 0.8 }],
  defaultGraphControls: {
    ...DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
    chargeMult: 0,
    collideStrength: 0,
    collideIterations: 0,
  },
};

async function paintDelta(canvas: Locator) {
  return canvas.evaluate(async (element) => {
    const counts = (window as unknown as PaintWindow).graphPaints;
    const before = counts.get(element as HTMLCanvasElement) ?? 0;
    // Sample real foreground frames, including while this canvas is hidden.
    await new Promise<void>((resolve) => {
      let remaining = 12;
      const tick = () => {
        if (--remaining) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    return (counts.get(element as HTMLCanvasElement) ?? 0) - before;
  });
}

async function backgroundFrameDelta(canvas: Locator) {
  return canvas.evaluate(async () => {
    const probe = window as unknown as PaintWindow;
    const before = probe.graphAnimationFrames;
    await new Promise<void>((resolve) => {
      let remaining = 12;
      const tick = () => {
        if (--remaining) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    return probe.graphAnimationFrames - before - 12;
  });
}

test.beforeEach(async ({ context, page }) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.route("**/__graph-performance.svg*", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: svg }),
  );
  await context.route("**/api/photo-graph/graph*", (route) =>
    route.fulfill({ json: payload }),
  );
  await page.addInitScript(() => {
    const counts = new WeakMap<HTMLCanvasElement, number>();
    Object.assign(window, { graphPaints: counts, graphAnimationFrames: 0 });
    const requestFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      requestFrame((time) => {
        (window as unknown as PaintWindow).graphAnimationFrames++;
        callback(time);
      });
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      counts.set(this.canvas, (counts.get(this.canvas) ?? 0) + 1);
      return clear.apply(this, args);
    };
  });
});

test("offscreen and document-hidden graphs pause without losing their canvas or selection", async ({
  page,
}) => {
  let graphRequests = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/photo-graph/graph")) graphRequests++;
  });
  await page.goto("/test-fixtures/photo-graph-keyboard");
  const graph = page.getByRole("region", {
    name: "First embedded graph",
    exact: true,
  });
  const canvas = graph.locator("canvas").first();
  await expect(canvas).toBeVisible();
  await expect.poll(() => paintCount(canvas)).toBeGreaterThan(0);
  await graph.locator("summary").click();
  await graph
    .getByLabel("Select a photograph", { exact: true })
    .selectOption("2");
  const original = await canvas.elementHandle();
  const requests = graphRequests;
  await page.evaluate(() => {
    document.querySelector("main")!.style.paddingBottom = "120vh";
    window.scrollTo(0, document.body.scrollHeight);
  });
  await expect.poll(() => paintDelta(canvas)).toBe(0);
  // A visibility event alone must not wake an offscreen graph.
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  expect(await paintDelta(canvas)).toBe(0);
  const offscreen = await paintCount(canvas);
  await graph.scrollIntoViewIfNeeded();
  await expect.poll(() => paintCount(canvas)).toBeGreaterThan(offscreen);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => paintDelta(canvas)).toBe(0);
  const hidden = await paintCount(canvas);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => paintCount(canvas)).toBeGreaterThan(hidden);
  expect(await original!.evaluate((element) => element.isConnected)).toBe(true);
  await expect(
    graph.getByLabel("Select a photograph", { exact: true }),
  ).toHaveValue("2");
  expect(graphRequests).toBe(requests);
});

test("a CSS-hidden preview stays paused during its unfinished intro and resumes in place", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/test-fixtures/photo-graph-keyboard");
  await page.addStyleTag({
    content:
      'section[aria-label="Second embedded graph"], section[aria-label="Opt-out graph"] { display: none; }',
  });
  const graph = page.getByRole("region", {
    name: "First embedded graph",
    exact: true,
    includeHidden: true,
  });
  const canvas = graph.locator("canvas").first();
  await expect.poll(() => paintDelta(canvas)).toBeGreaterThan(0);
  const original = await canvas.elementHandle();
  await graph.evaluate((element) => (element.style.display = "none"));
  await expect.poll(() => paintDelta(canvas)).toBe(0);
  await expect.poll(() => backgroundFrameDelta(canvas)).toBe(0);
  // Multiple samples cover the old 1.3s intro completion, not only its first tick.
  for (let sample = 0; sample < 8; sample++)
    expect(await paintDelta(canvas)).toBe(0);
  await graph.evaluate((element) => (element.style.display = ""));
  await expect.poll(() => paintDelta(canvas)).toBeGreaterThan(0);
  // A second suspension catches orphan loops created by synchronous resume
  // callbacks and unfinished Motion drivers, not only visible canvas paints.
  await graph.evaluate((element) => (element.style.display = "none"));
  await expect.poll(() => paintDelta(canvas)).toBe(0);
  await expect.poll(() => backgroundFrameDelta(canvas)).toBe(0);
  await graph.evaluate((element) => (element.style.display = ""));
  await expect.poll(() => paintDelta(canvas)).toBeGreaterThan(0);
  expect(await original!.evaluate((element) => element.isConnected)).toBe(true);
  await expect(graph.getByRole("status")).toHaveCount(0);
});

test("a graph response arriving offscreen initializes when the retained preview returns", async ({
  context,
  page,
}) => {
  const response = Promise.withResolvers<void>();
  await context.route(
    "**/api/photo-graph/graph?fixture=initial",
    async (route) => {
      await response.promise;
      await route.fulfill({ json: payload });
    },
  );
  try {
    await page.goto("/test-fixtures/photo-graph-keyboard");
    const graph = page.getByRole("region", {
      name: "First embedded graph",
      exact: true,
    });
    const canvas = graph.locator("canvas").first();
    await expect(canvas).toBeVisible();
    await page.evaluate(() => {
      document.querySelector("main")!.style.paddingBottom = "120vh";
      window.scrollTo(0, document.body.scrollHeight);
    });
    await expect.poll(() => paintDelta(canvas)).toBe(0);
    response.resolve();
    await expect(
      graph.getByLabel("Select a photograph", { exact: true }),
    ).toHaveValue("1");
    expect(await paintDelta(canvas)).toBe(0);
    const offscreen = await paintCount(canvas);
    await graph.scrollIntoViewIfNeeded();
    await expect.poll(() => paintCount(canvas)).toBeGreaterThan(offscreen);
    await expect(graph.getByRole("status")).toHaveCount(0);
  } finally {
    response.resolve();
  }
});

test("initial thumbnails precede larger images and all requests use the same bounded queue", async ({
  context,
  page,
}) => {
  const requests: { id: string; width: number }[] = [];
  let active = 0;
  let maximum = 0;
  let release!: () => void;
  const thumbnails = new Promise<void>((resolve) => (release = resolve));
  await context.route("**/api/photo-graph/graph?fixture=initial", (route) =>
    route.fulfill({
      json: {
        ...payload,
        nodes: payload.nodes.map((node) => ({
          ...node,
          sourceUrl: `https://media.dextery.dev/photo-graph/photography-images/${node.id}.webp`,
          storagePath: `photography-images/${node.id}.webp`,
          storageProvider: "r2",
        })),
      },
    }),
  );
  await context.route(
    "https://images.dextery.dev/photo-graph/**",
    async (route) => {
      const url = new URL(route.request().url());
      const width = Number(url.searchParams.get("width"));
      requests.push({ id: url.pathname, width });
      maximum = Math.max(maximum, ++active);
      try {
        if (width <= 192) await thumbnails;
        await route.fulfill({
          contentType: "image/svg+xml",
          headers: { "access-control-allow-origin": "*" },
          body: svg,
        });
      } finally {
        active--;
      }
    },
  );
  try {
    await page.goto("/test-fixtures/photo-graph-keyboard");
    await expect.poll(() => requests.length).toBe(5);
    expect(requests.every(({ width }) => width <= 192)).toBe(true);
    release();
    await expect
      .poll(() => requests.some(({ width }) => width > 192))
      .toBe(true);
    await expect.poll(() => active).toBe(0);
    expect(maximum).toBeLessThanOrEqual(5);
    const firstRequests = new Map<string, number>();
    requests.forEach(({ id, width }) => {
      if (!firstRequests.has(id)) firstRequests.set(id, width);
    });
    expect([...firstRequests.values()].every((width) => width <= 192)).toBe(
      true,
    );
  } finally {
    release();
  }
});

function paintCount(canvas: Locator) {
  return canvas.evaluate(
    (element: HTMLCanvasElement) =>
      (window as unknown as PaintWindow).graphPaints.get(element) ?? 0,
  );
}

for (const mode of ["3d", "2d"]) {
  test(`settled ${mode} stops drawing and repaints on camera input`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const clear = WebGL2RenderingContext.prototype.clear;
      WebGL2RenderingContext.prototype.clear = function (mask) {
        const counts = (window as unknown as PaintWindow).graphPaints;
        if (this.canvas instanceof HTMLCanvasElement)
          counts.set(this.canvas, (counts.get(this.canvas) ?? 0) + 1);
        clear.call(this, mask);
      };
    });
    await page.goto("/projects/photo-graph/experience");
    await expect(page.locator('[data-graph-mode="3d"] canvas')).toBeVisible();
    if (mode === "2d") {
      await page.getByRole("button", { name: "Open graph controls" }).click();
      await page
        .getByRole("checkbox", { name: "3D", exact: true })
        .press("Space");
      await page.getByRole("button", { name: "Close graph controls" }).click();
    }
    const canvas = page.locator(`[data-graph-mode="${mode}"] canvas`).first();
    await expect(canvas).toBeVisible();
    await expect.poll(() => paintCount(canvas)).toBeGreaterThan(0);
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.92, box.y + box.height * 0.5);
    await expect.poll(() => paintDelta(canvas)).toBe(0);
    const before = await paintCount(canvas);
    // Zoom out: on a narrow screen a zoom-in over a photo opens inspection.
    await page.mouse.wheel(0, 100);
    await expect.poll(() => paintCount(canvas)).toBeGreaterThan(before);
    await expect.poll(() => paintDelta(canvas)).toBe(0);
  });
}

test("failed textures outside the new view skip originals and retry on return", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Uses desktop right-drag pan");
  const held = Promise.withResolvers<void>();
  const requests: string[] = [];
  let originals = 0;
  let released = false;
  await page.route("**/api/photo-graph/graph", (route) =>
    route.fulfill({
      json: {
        ...payload,
        links: [],
        nodes: payload.nodes.slice(0, 5).map((node) => ({
          ...node,
          storageProvider: "r2",
          storagePath: `photography-images/${node.id}.webp`,
          sourceUrl: `https://media.dextery.dev/photo-graph/photography-images/${node.id}.webp`,
          z: 0,
        })),
      },
    }),
  );
  await page.route("https://media.dextery.dev/**", (route) => {
    originals++;
    return route.abort();
  });
  await page.route("https://images.dextery.dev/**", async (route) => {
    requests.push(new URL(route.request().url()).pathname);
    if (!released) {
      await held.promise;
      return route.abort();
    }
    return route.fulfill({
      contentType: "image/svg+xml",
      body: svg,
      headers: { "access-control-allow-origin": "*" },
    });
  });
  try {
    await page.goto("/projects/photo-graph/experience");
    const canvas = page.locator('[data-graph-mode="3d"] canvas');
    await expect(canvas).toBeVisible();
    await expect.poll(() => new Set(requests).size).toBe(5);
    const box = (await canvas.boundingBox())!;
    // Start on empty space, because a drag over a photo moves the node.
    const y = box.y + box.height - 30;
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(box.x + box.width - 30, y);
      await page.mouse.down({ button: "right" });
      await page.mouse.move(box.x + 30, y, { steps: 4 });
      await page.mouse.up({ button: "right" });
    }
    await page.waitForTimeout(350);
    released = true;
    held.resolve();
    await page.waitForTimeout(250);
    expect(originals).toBe(0);
    const count = requests.length;
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect.poll(() => new Set(requests.slice(count)).size).toBe(5);
  } finally {
    held.resolve();
  }
});

test("a settled 2D graph paints a late image and tracks a four-pixel drag", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop mouse drag below the library's click threshold");
  const image = Promise.withResolvers<void>();
  await page.route("**/api/photo-graph/graph?fixture=initial", (route) =>
    route.fulfill({
      json: {
        ...payload,
        nodes: [{ ...payload.nodes[0], x: 0, y: 0, sourceUrl: "/late.svg" }],
        links: [],
      },
    }),
  );
  await page.route("**/late.svg", async (route) => {
    await image.promise;
    await route.fulfill({ contentType: "image/svg+xml", body: svg });
  });
  const requested = page.waitForRequest("**/late.svg");
  await page.goto("/test-fixtures/photo-graph-keyboard");
  const canvas = page
    .getByRole("region", { name: "First embedded graph" })
    .locator("canvas")
    .first();
  const left = () =>
    canvas.evaluate((element: HTMLCanvasElement) => {
      const { width, height, clientWidth } = element;
      const row = element
        .getContext("2d")!
        .getImageData(0, height / 2, width, 1).data;
      for (let x = 0; x < width; x++) {
        if (row[4 * x] === 196 && row[4 * x + 1] === 59)
          return (x * clientWidth) / width;
      }
      return -1;
    });
  try {
    await requested;
    await expect.poll(() => paintDelta(canvas)).toBe(0);
    expect(await left()).toBe(-1);
  } finally {
    image.resolve();
  }
  await expect.poll(left).toBeGreaterThan(0);
  await canvas.hover();
  await expect.poll(() => paintDelta(canvas)).toBe(0);
  const before = await left();
  const box = (await canvas.boundingBox())!;
  await page.mouse.down();
  try {
    await page.mouse.move(box.x + box.width / 2 + 4, box.y + box.height / 2);
    await expect.poll(left).toBe(before + 4);
  } finally {
    await page.mouse.up();
  }
});
