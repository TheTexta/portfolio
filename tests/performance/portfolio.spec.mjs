import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { installProbes } from "./probes.mjs";

const archive = JSON.parse(
  readFileSync(
    new URL(
      "../../public/projects/photo-graph/worked-example/fixture.json",
      import.meta.url,
    ),
  ),
);
const graph = {
  nodes: archive.nodes.map(({ id, src, width, height }) => ({
    id,
    sourceUrl: src,
    baseSize: 100,
    aspectRatio: width / height,
    hasKnownAspectRatio: true,
    layerNoise: 0,
    w: 100 * Math.sqrt(width / height),
    h: 100 / Math.sqrt(width / height),
    renderArea: 10000,
  })),
  links: archive.defaultGraph.edges.map(({ source, target, weight }) => ({
    source,
    target,
    value: weight,
    baseValue: weight,
  })),
};
const thumbnails = graph.nodes.map((node) => node.sourceUrl).sort();

async function monitor(page, baseURL) {
  const errors = [];
  const scripts = [];
  const photos = [];
  const started = [];
  const pending = new Set();
  let closingEarly = false;
  let requests = 0;
  await page.addInitScript(installProbes);
  await page.addInitScript(() => performance.setResourceTimingBufferSize(1000));
  await page.context().route("**/*", (route) => {
    const request = route.request();
    const { origin, pathname } = new URL(request.url());
    if (origin !== baseURL) return route.abort();
    if (pathname === "/api/photo-graph/graph") {
      requests++;
      return route.fulfill({ json: graph });
    }
    if (
      pathname.startsWith("/projects/photo-graph/worked-example/thumbnails/")
    ) {
      started.push(pathname);
      pending.add(request);
    }
    if (pathname.startsWith("/_vercel/"))
      return route.fulfill({ body: "", contentType: "application/javascript" });
    if (
      pathname.startsWith("/_next/static/") &&
      pathname.endsWith(".js") &&
      request.frame() === page.mainFrame()
    )
      scripts.push(request);
    return route.continue();
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400)
      errors.push(`${response.status()} ${response.url()}`);
  });
  page.on("requestfailed", (request) => {
    const thumbnail = pending.delete(request);
    if (
      new URL(request.url()).origin === baseURL &&
      ((thumbnail && !closingEarly) ||
        request.failure()?.errorText !== "net::ERR_ABORTED")
    )
      errors.push(request.url());
  });
  page.on("requestfinished", (request) => {
    if (pending.delete(request)) photos.push(new URL(request.url()).pathname);
  });
  return {
    errors,
    photos,
    started,
    async closeDuringLoad(close) {
      await expect.poll(() => pending.size).toBeGreaterThan(0);
      closingEarly = true;
      await close();
      await expect.poll(() => pending.size).toBe(0);
      closingEarly = false;
    },
    async loaded(previous = 0) {
      await expect
        .poll(() => photos.length, { timeout: 30_000 })
        .toBeGreaterThanOrEqual(previous + thumbnails.length);
      await expect.poll(() => pending.size, { timeout: 30_000 }).toBe(0);
    },
    get requests() {
      return requests;
    },
    async bytes() {
      expect(scripts.length).toBeGreaterThan(0);
      for (const request of scripts) {
        const response = await request.response();
        expect(response?.ok(), request.url()).toBe(true);
        expect(await response.finished(), request.url()).toBeNull();
      }
      // Chromium can discard large response bodies before the cumulative check.
      const urls = scripts.map((request) => request.url());
      const entries = await page.evaluate(
        (urls) =>
          performance
            .getEntriesByType("resource")
            .filter(({ name }) => urls.includes(name))
            .map(({ name, decodedBodySize }) => ({
              url: name,
              size: decodedBodySize,
            })),
        urls,
      );
      expect(entries.map(({ url }) => url).sort()).toEqual(urls.sort());
      for (const { url, size } of entries) expect(size, url).toBeGreaterThan(0);
      return entries.reduce((total, { size }) => total + size, 0);
    },
  };
}

async function home(page, mobile) {
  await page.goto("/");
  const trigger = page.getByRole("button", {
    name: "Show Photo Node-Gallery in focus view",
    exact: true,
  });
  await trigger.waitFor();
  await page.waitForFunction(
    (touch) =>
      touch
        ? !document.querySelector("#projects .project-rail")
        : document.querySelector(".project-rail-track")?.style.animationName ===
          "none",
    mobile,
  );
  await page.evaluate(async () => {
    await document.fonts.ready;
    await window.probe.sample(20);
  });
  return trigger;
}

test("scrolling skips hidden directory measurements and moving cards reuse measured widths", async ({
  page,
  baseURL,
  isMobile,
}) => {
  const network = await monitor(page, baseURL);
  await home(page, isMobile);
  const scroll = await page.evaluate(async () => {
    const start = window.probe.work.sections;
    for (let i = 1; i <= 23; i++) {
      scrollTo({ top: 8 * i, behavior: "instant" });
      await window.probe.sample(1);
    }
    await window.probe.sample(3);
    return { sections: window.probe.work.sections - start, y: scrollY };
  });
  expect(scroll.y).toBe(184);
  if (isMobile) expect.soft(scroll.sections).toBe(0);
  else {
    expect(scroll.sections).toBeGreaterThan(0);
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    const track = page.locator(".project-rail-track").first();
    const sample = () =>
      track.evaluate(async (element) => {
        await window.probe.sample(25);
        const start = element.style.transform;
        const { cards } = await window.probe.sample();
        return { cards, moved: start !== element.style.transform };
      });
    await expect(track).not.toBeInViewport();
    expect(await page.evaluate(() => window.probe.work.cards)).toBeGreaterThan(
      0,
    );
    const hidden = await sample();
    expect.soft(hidden).toEqual({ cards: 0, moved: false });
    await page.locator(".project-rail").first().scrollIntoViewIfNeeded();
    await page.mouse.move(1, 1);
    await expect(track).toBeInViewport();
    const visible = await sample();
    expect.soft(visible).toEqual({ cards: 0, moved: true });
    console.log({ hidden, visible });
  }
  console.log(scroll);
  expect(network.errors).toEqual([]);
});

async function checkRenderer(page, mode) {
  const canvas = page.locator(`[data-graph-mode="${mode}"] canvas`).first();
  await expect(canvas).toBeVisible();
  const count = () =>
    canvas.evaluate((element) => window.probe.draws.get(element) ?? 0);
  const camera = () =>
    canvas.evaluate((element) => window.probe.camera.get(element));
  await expect.poll(count).toBeGreaterThan(0);
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * 0.92, box.y + box.height * 0.5);
  const idle = async () => {
    await page.evaluate(() => window.probe.sample(100));
    if (mode === "2d") {
      await expect
        .poll(() =>
          canvas.evaluate((element) => window.probe.placeholders.get(element)),
        )
        .toBe(0);
    }
    const delta = await page.evaluate(() => window.probe.sample());
    console.log(mode, delta);
    expect.soft(delta.webgl).toBe(0);
    expect.soft(delta.images).toBe(0);
    expect.soft(delta.clears).toBe(0);
    await expect(canvas).toBeInViewport();
  };
  await idle();
  const before = await count();
  const position = await camera();
  expect(Number.isFinite(position)).toBe(true);
  await page.mouse.wheel(0, mode === "2d" ? -100 : 100);
  await expect.poll(count).toBeGreaterThan(before);
  await idle();
  const after = await camera();
  expect(Number.isFinite(after)).toBe(true);
  expect(after).not.toBe(position);
}

test("gallery opens once, draws on demand and releases its renderer on close", async ({
  page,
  baseURL,
  isMobile,
}) => {
  const network = await monitor(page, baseURL);
  const trigger = await home(page, isMobile);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await trigger.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.probe.sample(15));
  const homeBytes = await network.bytes();
  expect.soft(homeBytes).toBeLessThanOrEqual(850_000);
  expect(network.requests).toBe(0);
  const start = Date.now();
  if (isMobile) await trigger.tap();
  else await trigger.press("Enter");
  const region = page.getByRole("region", {
    name: "Photo Node-Gallery focus view",
  });
  await expect(region).toBeVisible();
  await page.waitForFunction(() => window.probe.work.webgl > 0);
  const firstDrawMs = Date.now() - start;
  await network.loaded();
  await expect(
    page.getByRole("progressbar", { name: "Loading photographs" }),
  ).toBeHidden();
  await checkRenderer(page, "3d");
  const openBytes = await network.bytes();
  console.log({
    homeBytes,
    openBytes,
    firstDrawMs,
    requests: network.requests,
    photos: network.photos.length,
  });
  expect.soft(openBytes).toBeLessThanOrEqual(isMobile ? 2_750_000 : 2_550_000);
  expect(new Set(thumbnails).size).toBe(100);
  await closeGallery(page, region, trigger);
  expect.soft(network.started.sort()).toEqual(thumbnails);
  expect.soft(network.photos.sort()).toEqual(thumbnails);
  expect(network.requests).toBe(1);
  expect(network.errors).toEqual([]);
});

async function closeGallery(page, region, trigger) {
  await region.press("Escape");
  await expect(region).toHaveCount(0);
  await expect(trigger).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...window.probe.contexts].every((ref) => {
          const gl = ref.deref();
          return !gl || (!gl.canvas.isConnected && gl.isContextLost());
        }),
      ),
    )
    .toBe(true);
  expect((await page.evaluate(() => window.probe.sample())).webgl).toBe(0);
}

test("standalone canvas stops painting and responds to camera input", async ({
  page,
  baseURL,
}) => {
  const network = await monitor(page, baseURL);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/projects/photo-graph/experience");
  await page.waitForFunction(() => window.probe.work.webgl > 0);
  await network.loaded();
  expect(network.photos.toSorted()).toEqual(thumbnails);
  await page.getByRole("button", { name: "Open graph controls" }).click();
  await page.getByRole("checkbox", { name: "3D", exact: true }).press("Space");
  await page.getByRole("button", { name: "Close graph controls" }).click();
  await page.waitForFunction(() => window.probe.work.images > 0);
  await checkRenderer(page, "2d");
  await network.loaded();
  expect(network.photos.toSorted()).toEqual(network.started.toSorted());
  expect(network.requests).toBe(1);
  expect(network.errors).toEqual([]);
});

test("repeated opens retire each WebGL context, including early closes", async ({
  page,
  baseURL,
  isMobile,
}) => {
  const cycles = Number(process.env.PORTFOLIO_PERF_CYCLES ?? 3);
  expect(Number.isSafeInteger(cycles) && cycles >= 3 && cycles <= 100).toBe(
    true,
  );
  test.setTimeout(60_000 + cycles * 20_000);
  const network = await monitor(page, baseURL);
  const trigger = await home(page, isMobile);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const region = page.getByRole("region", {
    name: "Photo Node-Gallery focus view",
  });
  const session = await page.context().newCDPSession(page);
  const slowPhotos = {
    urlPattern: `${baseURL}/projects/photo-graph/worked-example/thumbnails/*`,
    latency: 30_000,
    downloadThroughput: -1,
    uploadThroughput: -1,
  };
  for (let cycle = 1; cycle <= cycles; cycle++) {
    const early = cycle % 2 === 0;
    const previous = network.photos.length;
    const priorContexts = await page.evaluate(() => window.probe.contexts.size);
    await session.send("Network.emulateNetworkConditionsByRule", {
      offline: false,
      matchedNetworkConditions: early ? [slowPhotos] : [],
    });
    await trigger.scrollIntoViewIfNeeded();
    if (isMobile) await trigger.tap();
    else await trigger.press("Enter");
    await expect(region).toBeVisible();
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[data-graph-mode="3d"] canvas');
      return canvas && window.probe.draws.has(canvas);
    });
    expect(
      await page.evaluate(() => window.probe.contexts.size),
    ).toBeGreaterThan(priorContexts);
    const close = () => closeGallery(page, region, trigger);
    if (early) await network.closeDuringLoad(close);
    else {
      await network.loaded(previous);
      await page.evaluate(() => window.probe.sample());
      await close();
    }
    expect(network.photos.length).toBe(
      previous + (early ? 0 : thumbnails.length),
    );
    expect(network.requests).toBe(cycle);
    expect(network.errors).toEqual([]);
    await session.send("HeapProfiler.collectGarbage");
    const { usedSize } = await session.send("Runtime.getHeapUsage");
    const { nodes, jsEventListeners } = await session.send(
      "Memory.getDOMCounters",
    );
    const retained = await page.evaluate((prior) => {
      const contexts = [...window.probe.contexts];
      return {
        reachableContexts: contexts.filter((ref) => ref.deref()).length,
        historyLength: history.length,
        retainedFromEarlierOpens: contexts
          .slice(0, prior)
          .filter((ref) => ref.deref()).length,
      };
    }, priorContexts);
    console.log({ cycle, usedSize, nodes, jsEventListeners, ...retained });
    expect(retained.retainedFromEarlierOpens).toBe(0);
  }
});

test("article sends a compact example and defers the working math renderer", async ({
  page,
  baseURL,
}) => {
  const network = await monitor(page, baseURL);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const response = await page.goto("/write-ups/photo-graph");
  expect(response.ok()).toBe(true);
  const htmlBytes = (await response.body()).length;
  expect.soft(htmlBytes).toBeLessThanOrEqual(750_000);
  const figure = page.getByRole("figure", {
    name: "From photograph to colour difference",
    exact: true,
  });
  await expect(figure).toBeVisible();
  await expect(figure).not.toBeInViewport();
  await page.evaluate(() => window.probe.sample(100));
  const initialBytes = await network.bytes();
  expect.soft(initialBytes).toBeLessThanOrEqual(2_500_000);
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator('[data-renderer="manim-web"]')).toBeVisible({
    timeout: 45_000,
  });
  const slider = figure.getByRole("slider");
  await slider.press("Home");
  await slider.press("ArrowRight");
  await slider.press("ArrowRight");
  await expect(figure.locator("[data-vector-value]")).toHaveText([
    "21.67",
    "34.24",
    "-58.04",
  ]);
  const totalBytes = await network.bytes();
  console.log({ htmlBytes, initialBytes, totalBytes });
  expect.soft(totalBytes).toBeLessThanOrEqual(17_000_000);
  expect(network.errors).toEqual([]);
});
