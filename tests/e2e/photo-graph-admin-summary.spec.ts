import { expect, test, type Page } from "@playwright/test";
import type { AdminPhotoGraphResponse } from "../../lib/photo-graph/admin-types";
import { DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS } from "../../lib/photo-graph/graph-controls";
import { DEFAULT_SPARSE_EDGE_GENERATION_CONFIG } from "../../lib/photo-graph/sparse-edge-generation";
import { PHOTO_GRAPH_UPLOAD_RECOVERY_KEY } from "../../lib/photo-graph/upload-recovery";

const graph: AdminPhotoGraphResponse = {
  source: "database",
  writesEnabled: true,
  defaultEdgeGeneration: DEFAULT_SPARSE_EDGE_GENERATION_CONFIG,
  defaultGraphControls: DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
  nodes: [
    {
      id: "10",
      storageProvider: "r2",
      storagePath: "photography-images/10.png",
      correlations: { "10": 1, "20": 0, "30": 0.8, "40": -1 },
      dimensions: { width: 1600, height: 1200, aspectRatio: 4 / 3 },
      feature: {
        rgb: [128, 128, 128],
        lab: [53, 0, 0],
        hue: 0,
        longSide: 1600,
        colorV1: {
          version: 1,
          sampleCount: 1,
          meanOklab: [0.6, 0, 0],
          histogram: [],
          palette: [],
        },
      },
    },
    {
      id: "20",
      storagePath: "photography-images/20.png",
      correlations: {},
    },
    {
      id: "30",
      url: "https://example.test/photos/30.png",
      correlations: { "10": 0.8 },
    },
    { id: "40", correlations: {} },
  ],
};

function summaryFor(page: Page, id: string) {
  return page
    .getByRole("dialog", { name: `Node ${id}`, exact: true })
    .locator("details")
    .filter({
      has: page.getByText("Usage & source", { exact: true }),
    });
}

async function openPhoto(page: Page, id: string) {
  await page
    .getByRole("region", { name: "Manage Photos" })
    .getByRole("button", { name: `View photo ${id}`, exact: true })
    .click();
  return page.getByRole("dialog", { name: `Node ${id}`, exact: true });
}

test.beforeEach(async ({ context }) => {
  // All backend calls use the isolated local Auth fixture; no remote requests.
  await context.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => route.abort(),
  );
  await context.route("**/api/admin/photo-graph/graph-preview?**", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  expect(
    (
      await context.request.post("/api/admin/photo-graph/login", {
        data: { email: "admin@example.test", password: "test-password" },
      })
    ).ok(),
  ).toBeTruthy();
});

test("delete review identifies retained neighbours and cancels without a write", async ({
  page,
}) => {
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: graph }),
  );
  let writes = 0;
  await page.route("**/api/admin/photo-graph/delete", (route) => {
    writes++;
    return route.abort();
  });
  await page.goto("/admin#photos");
  const detail = await openPhoto(page, "10");
  const trigger = detail.getByRole("button", { name: "Delete", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Delete photo 10?" });
  await expect(dialog).toContainText(
    "This removes the public photo and its graph connections.",
  );
  await expect(dialog).toContainText("You cannot undo this here.");
  await expect(dialog).toContainText("Connected photos: 30.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
  await expect(
    page.locator("#photos").getByRole("button", { name: "View photo 10" }),
  ).toBeFocused();
  expect(writes).toBe(0);
});

test("source, visibility and relationships use loaded metadata, not preview settings", async ({
  page,
}, info) => {
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: graph }),
  );
  await page.goto("/admin");
  await page.getByRole("link", { name: "Graph preview" }).click();
  await expect(
    page.getByRole("region", { name: "Graph preview", exact: true }),
  ).toBeInViewport();
  await expect(
    page.getByRole("heading", { name: "Graph preview", exact: true }),
  ).not.toBeInViewport();
  await page.locator("#photo-graph-model").selectOption("mean-oklab");
  await page.getByRole("link", { name: "Photos", exact: true }).click();
  const manage = page.getByRole("region", { name: "Manage Photos" });
  let dialog = await openPhoto(page, "10");
  const first = summaryFor(page, "10");
  await first.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("open", "");
  await expect(first).toContainText("R2 original");
  await expect(first).toContainText("Public database graph.");
  await expect(first).toContainText("1 connection · node IDs 30");
  await expect(first).toContainText("Mean colour recorded. Oklab v1 recorded.");
  await expect(first).toContainText("1600 × 1200 px");
  await expect(first).toContainText("1 connection · node IDs 30");
  await expect(manage).toContainText("not the unsaved preview");
  await expect(manage).toContainText(
    "usage outside Photo Graph are not checked",
  );
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );
  await dialog.screenshot({ path: info.outputPath("admin-photo-summary.png") });
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  for (const [id, source] of [
    ["20", "Supabase original"],
    ["30", "External URL"],
    ["40", "No source recorded"],
  ]) {
    dialog = await openPhoto(page, id);
    const details = summaryFor(page, id);
    await details.locator("summary").click();
    await expect(details).toContainText(source);
    await expect(details).toContainText("Mean colour not recorded.");
    await expect(details).toContainText("Oklab v1 not recorded.");
    await expect(details).toContainText("Dimensions not recorded.");
    if (id === "20") {
      await expect(details).toContainText("No connections in this snapshot.");
    }
    if (id === "30") {
      await expect(details).toContainText("https://example.test/photos/30.png");
    }
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
  }
  await page.getByRole("link", { name: "Uploads", exact: true }).click();
  await expect(
    page.getByText("No pending upload on this device."),
  ).toBeVisible();
});

test("static fallback membership does not claim live catalogue visibility", async ({
  page,
}) => {
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({
      json: { ...graph, source: "static", writesEnabled: false },
    }),
  );
  await page.goto("/admin#photos");
  const manage = page.getByRole("region", { name: "Manage Photos" });
  await expect(manage).toContainText(
    "Static fallback, not the full live catalogue.",
  );
  const dialog = await openPhoto(page, "10");
  const details = summaryFor(page, "10");
  await details.locator("summary").click();
  await expect(details).toContainText(
    "Static fallback; live catalogue membership unconfirmed.",
  );
  await expect(dialog.getByRole("button", { name: "Delete" })).toBeDisabled();
});

test("failed refreshes show a contextual error, retain previous metadata and block writes", async ({
  page,
}) => {
  let fail = true;
  await page.route("**/api/admin/photo-graph/graph", (route) => {
    return route.fulfill(
      fail
        ? { status: 503, json: { error: "Fixture metadata unavailable." } }
        : { json: graph },
    );
  });
  await page.goto("/admin#photos");
  const manage = page.getByRole("region", { name: "Manage Photos" });
  const alert = page.locator("main > [role='alert']");
  await expect(alert).toContainText(
    "Graph refresh failed: Fixture metadata unavailable.",
  );
  await expect(manage).toContainText("Photo metadata is unavailable.");
  await expect(
    manage.getByRole("button", { name: "Review R2 Cleanup" }),
  ).toBeDisabled();
  fail = false;
  await manage.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(alert).toHaveCount(0);
  let dialog = await openPhoto(page, "10");
  await expect(dialog.getByRole("button", { name: "Delete" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Close" }).click();
  fail = true;
  await manage.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(alert).toContainText(
    "Previous metadata is still shown. Writes are disabled. Refresh to retry.",
  );
  dialog = await openPhoto(page, "10");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete" })).toBeDisabled();
});

for (const phase of ["uploading", "registering"] as const) {
  test(`saved ${phase} recovery describes intent, not confirmed publication`, async ({
    page,
  }) => {
    await page.route("**/api/admin/photo-graph/graph", (route) =>
      route.fulfill({ json: graph }),
    );
    await page.addInitScript(
      ({ key, phase }) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            uploadId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            phase,
            uploads: [
              { storagePath: "photography-images/_pending/fixture.png" },
            ],
          }),
        ),
      { key: PHOTO_GRAPH_UPLOAD_RECOVERY_KEY, phase },
    );
    await page.goto("/admin#uploads");
    await expect(
      page.getByText(
        phase === "registering"
          ? /Registration was started\./
          : /Upload was in progress when saved\./,
      ),
    ).toContainText("Saved intent does not confirm publication.");
    await expect(
      page.getByRole("button", { name: "Retry registration" }),
    ).toBeEnabled();
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => document.fonts.ready);
    await expect(
      page.getByRole("link", { name: /Uploads.*Recovery/ }),
    ).toBeVisible();
    await expect(page.locator(".cms-bar")).toHaveCSS("height", "60px");
  });
}

test("unreadable recovery stays intact and reports its error beside uploads", async ({
  page,
}) => {
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: graph }),
  );
  await page.addInitScript(
    (key) => localStorage.setItem(key, "{invalid"),
    PHOTO_GRAPH_UPLOAD_RECOVERY_KEY,
  );
  await page.goto("/admin#uploads");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Upload recovery could not be read.",
  );
  await expect(page.locator('input[type="file"]')).toBeDisabled();
  await expect(page.getByText("No pending upload on this device.")).toHaveCount(
    0,
  );
  expect(
    await page.evaluate(
      (key) => localStorage.getItem(key),
      PHOTO_GRAPH_UPLOAD_RECOVERY_KEY,
    ),
  ).toBe("{invalid");
});

test("signed-out visitors do not receive the node summaries", async ({
  page,
  context,
}) => {
  await context.clearCookies();
  await page.goto("/admin#photos");
  await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Manage Photos" })).toHaveCount(
    0,
  );
  await expect(page.getByText("Usage & source", { exact: true })).toHaveCount(
    0,
  );
});

test("login keeps labels and errors without account boilerplate", async ({
  page,
  context,
}, info) => {
  await context.clearCookies();
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: graph }),
  );
  await page.goto("/admin");
  const form = page.locator("main form");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(form.locator(".cms-note")).toHaveCount(0);
  await page.getByLabel("Email", { exact: true }).fill("admin@example.test");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("incorrect");
  await form.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Unable to sign in with this account.",
  );
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAttribute(
    "aria-describedby",
    "admin-login-error",
  );
  await page.screenshot({
    path: info.outputPath("admin-login-error.png"),
    fullPage: true,
  });
  await password.fill("test-password");
  await form.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Graph preview" }),
  ).toHaveAttribute("aria-current", "page");
});

test("sign-in admits one submission and retains credentials on rejection", async ({
  page,
  context,
}) => {
  await context.clearCookies();
  const login = Promise.withResolvers<void>();
  let attempts = 0;
  await page.route("**/api/admin/photo-graph/login", async (route) => {
    attempts++;
    await login.promise;
    await route.fulfill({ status: 401, json: { error: "Try again" } });
  });
  await page.goto("/admin");
  await page.getByLabel("Email").fill("admin@example.test");
  await page.getByLabel("Password").fill("wrong");
  const form = page.locator("main form");
  await form.evaluate((node: HTMLFormElement) => {
    node.requestSubmit();
    node.requestSubmit();
  });
  const pending = form.getByRole("button", { name: "Signing in…" });
  await expect(pending).toBeDisabled();
  await page.getByLabel("Password").press("Enter");
  login.resolve();
  await expect(form.getByRole("alert")).toHaveText("Try again");
  await expect(page.getByLabel("Email")).toHaveValue("admin@example.test");
  await expect(page.getByLabel("Password")).toHaveValue("wrong");
  await expect(form.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(attempts).toBe(1);
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect.poll(() => attempts).toBe(2);
  await expect(form.getByRole("alert")).toHaveText("Try again");
});

test("Photos maintenance keeps only the requested action busy", async ({
  page,
}) => {
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: graph }),
  );
  await page.goto("/admin#photos");
  const tools = page.locator("#photos .pg-actions");
  await expect(
    tools.getByRole("button", { name: "Check R2 Access" }),
  ).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  const geometry = () =>
    tools.getByRole("button").evaluateAll((buttons) =>
      buttons.map((el) => {
        const { x, width } = el.getBoundingClientRect();
        return [x, width];
      }),
    );
  for (const [path, name, pending, other] of [
    ["graph", "Refresh", "Refreshing...", "Check R2 Access"],
    ["r2-diagnostic", "Check R2 Access", "Checking...", "Refresh"],
  ]) {
    const gate = Promise.withResolvers<void>();
    let requests = 0;
    await page.route(`**/api/admin/photo-graph/${path}`, async (route) => {
      requests++;
      await gate.promise;
      await route.fulfill({ json: path === "graph" ? graph : { ok: true } });
    });
    const before = await geometry();
    const button = tools.getByRole("button", { name, exact: true });
    await button.evaluate((node: HTMLButtonElement) => {
      node.click();
      node.click();
    });
    const busy = tools.locator('[aria-busy="true"]');
    await expect(busy).toHaveAccessibleName(pending);
    await expect(busy).toBeDisabled();
    await expect(
      tools.getByRole("button", { name: other, exact: true }),
    ).toBeVisible();
    expect(await geometry()).toEqual(before);
    gate.resolve();
    await expect(button).toBeEnabled();
    expect(requests).toBe(1);
  }

  const result =
    "R2 published read and private staging write/read/cleanup passed.";
  const live = page.getByRole("status").filter({ hasText: result });
  await expect(live).toHaveCount(1);
  await expect(page.locator("#photos")).toContainText(result);
  await page.getByRole("link", { name: "Graph preview" }).click();
  await expect(live).toHaveCount(1);
});

test("refresh activity rows remain unique when timestamps and random values coincide", async ({
  page,
}) => {
  const duplicateKeyErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("same key")) {
      duplicateKeyErrors.push(message.text());
    }
  });
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: graph }),
  );
  await page.goto("/admin#photos");
  const manage = page.getByRole("region", { name: "Manage Photos" });
  const refreshedLogs = page
    .locator("#photo-graph-activity li")
    .filter({ hasText: "Admin panel refreshed (" });
  await expect(manage).toHaveAttribute("aria-busy", "false");
  const initialCount = await refreshedLogs.count();
  expect(initialCount).toBeGreaterThan(0);
  await page.evaluate(() => {
    const timestamp = Date.now();
    Date.now = () => timestamp;
    Math.random = () => 0;
  });
  for (const extraCount of [1, 2]) {
    await manage.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(refreshedLogs).toHaveCount(initialCount + extraCount);
  }
  expect(duplicateKeyErrors).toEqual([]);
});

test("view navigation, runtime settings and enlarged preview remain functional", async ({
  page,
}, info) => {
  await page.route(
    (url) => url.pathname.includes("photography-images/10.png"),
    (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="160" height="120" fill="gray"/></svg>',
      }),
  );
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: graph }),
  );
  let writes = 0;
  await page.route("**/api/admin/photo-graph/*defaults", (route) => {
    writes++;
    return route.abort();
  });
  await page.goto("/admin");
  const graphTab = page.getByRole("link", { name: "Graph preview" });
  await expect(graphTab).toHaveAttribute("aria-current", "page");
  await page.screenshot({
    path: info.outputPath("photo-graph-admin-initial.png"),
    fullPage: true,
  });
  await page.locator("#photo-graph-model").selectOption("mean-oklab");
  await expect(
    page.getByText("Unsaved preview", { exact: true }),
  ).toBeVisible();
  const defaults = page.locator(".pg-defaults");
  await defaults.locator("summary").click();
  await defaults
    .getByRole("checkbox", { name: "Show connecting lines" })
    .uncheck();
  await expect(
    defaults.getByRole("button", { name: "Save as Default" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Add photos" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Uploads");
  await expect(
    page.getByRole("link", { name: "Uploads", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page.screenshot({
    path: info.outputPath("photo-graph-admin-uploads.png"),
    fullPage: true,
  });
  await page.getByRole("link", { name: "Manage photos" }).click();
  const gallery = page.getByRole("group", { name: "Photograph thumbnails" });
  const photos = gallery.getByRole("button");
  await expect(photos).toHaveCount(4);
  const firstImage = photos.first().locator("img");
  await expect(firstImage).toHaveCSS("object-fit", "contain");
  const tile = await photos.first().boundingBox();
  expect(tile!.width / tile!.height).toBeCloseTo(4 / 3, 2);
  await page.getByLabel("Filter photographs").selectOption("missing");
  await expect(photos).toHaveCount(3);
  await page
    .getByRole("searchbox", { name: "Find a photograph" })
    .fill("20.png");
  await expect(photos).toHaveCount(1);
  await expect(
    page.locator("#photos").getByRole("button", { name: "View photo 20" }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("photo-graph-admin-photos.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(photos).toHaveCount(4);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Uploads");
  await graphTab.click();
  await expect(page.locator("#photo-graph-model")).toHaveValue("mean-oklab");
  await expect(
    defaults.getByRole("checkbox", { name: "Show connecting lines" }),
  ).not.toBeChecked();
  await defaults.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(
    defaults.getByRole("checkbox", { name: "Show connecting lines" }),
  ).toBeChecked();
  await defaults.locator("summary").click();
  await page.getByRole("button", { name: "Enlarge", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Photo Graph", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enlarge" })).toBeFocused();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );
  await page.screenshot({
    path: info.outputPath("photo-graph-admin-layout.png"),
    fullPage: true,
  });
  expect(writes).toBe(0);
});

test("saving a snapshot does not replace a newer preview", async ({ page }) => {
  const saved = structuredClone(graph);
  await page.route("**/api/admin/photo-graph/graph-preview?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const photo = {
      id: "10",
      sourceUrl: "/preview.svg",
      baseSize: 100,
      aspectRatio: 1,
      hasKnownAspectRatio: true,
      layerNoise: 0,
      w: 100,
      h: 100,
      renderArea: 10000,
      x: 0,
      y: 0,
    };
    const nodes = params.get("model") === "mean-lab-cie76" ? [photo] : [];
    return route.fulfill({ json: { nodes, links: [] } });
  });
  await page.route("**/preview.svg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="gray"/></svg>',
    }),
  );
  const preview = page.getByRole("region", {
    name: "Interactive photograph graph",
  });
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: saved }),
  );
  const model = page.getByLabel("Color model");
  const defaults = page.locator(".pg-defaults");
  const lines = defaults.getByLabel("Show connecting lines");
  await page.goto("/admin");
  await model.selectOption("mean-oklab");
  await expect(
    page.getByText("Unsaved preview", { exact: true }),
  ).toBeVisible();
  await expect(preview.getByText("No photographs available")).toBeVisible();
  await defaults.locator("summary").click();
  await lines.uncheck();
  const requests: string[] = [];
  await page.route("**/api/admin/photo-graph/*-defaults", (route) => {
    requests.push("unexpected");
    return route.fulfill({ status: 409, json: { error: "Unexpected save" } });
  });
  for (const kind of ["edge", "graph"]) {
    const gate = Promise.withResolvers<void>();
    const url = `**/api/admin/photo-graph/${kind}-defaults`;
    const edge = kind === "edge";
    if (!edge) await model.selectOption("mean-lab-cie76");
    const row = edge ? page.locator(".pg-model") : defaults;
    const button = row.getByRole("button", { name: "Save as Default" });
    await page.route(url, async (route) => {
      requests.push(kind);
      const data = route.request().postDataJSON();
      await gate.promise;
      if (edge) saved.defaultEdgeGeneration = data.config;
      await route.fulfill({ json: { ...data, ok: true, edgeCount: 1 } });
    });
    const request = page.waitForRequest(url);
    await expect(button).toBeEnabled();
    const otherSave = (edge ? defaults : page.locator(".pg-model")).getByRole(
      "button",
      {
        name: "Save as Default",
        exact: true,
      },
    );
    await expect(otherSave).toBeEnabled();
    const otherHandle = await otherSave.elementHandle();
    expect(otherHandle).not.toBeNull();
    await button.evaluate(
      (node: HTMLButtonElement, other: HTMLElement | SVGElement | null) => {
        node.click();
        node.click();
        if (!(other instanceof HTMLButtonElement))
          throw new Error("Other save is not a button");
        other.click();
      },
      otherHandle,
    );
    await otherHandle?.dispose();
    await request;
    expect(requests).toEqual(edge ? ["edge"] : ["edge", "graph"]);
    if (edge) {
      await model.selectOption("mean-lab-cie76");
      await preview.scrollIntoViewIfNeeded();
      await expect(preview).toBeInViewport();
      await expect(preview.locator("canvas").first()).toBeVisible();
      await expect(preview.getByRole("status")).toHaveCount(0);
      await expect(preview.getByRole("alert")).toHaveCount(0);
    } else await lines.check();
    const refreshed = edge
      ? page.waitForResponse("**/api/admin/photo-graph/graph-preview?**")
      : null;
    gate.resolve();
    await expect(button).toBeEnabled();
    if (refreshed) {
      await expect(model).toHaveValue("mean-lab-cie76");
      const params = new URL((await refreshed).url()).searchParams;
      expect(params.get("model")).toBe("mean-lab-cie76");
      await expect(preview.locator("canvas").first()).toBeVisible();
      await expect(preview.getByRole("status")).toHaveCount(0);
      await expect(preview.getByRole("alert")).toHaveCount(0);
    } else await expect(lines).toBeChecked();
    await row.getByRole("button", { name: "Reset", exact: true }).click();
    if (edge) {
      await expect(model).toHaveValue("mean-oklab");
      await expect(preview.getByText("No photographs available")).toBeVisible();
    } else await expect(lines).not.toBeChecked();
    await expect(button).toBeDisabled();
  }
  await page
    .locator(".pg-model")
    .getByRole("button", { name: "Reset", exact: true })
    .click();
  await expect(
    page.getByText("Saved default view", { exact: true }),
  ).toBeVisible();
  expect(requests).toEqual(["edge", "graph"]);
});

test("failed default save retains edits and permits a retry", async ({
  page,
}) => {
  const saved = structuredClone(graph);
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: saved }),
  );
  let requests = 0;
  await page.route("**/api/admin/photo-graph/edge-defaults", (route) => {
    requests++;
    if (requests === 1)
      return route.fulfill({ status: 503, json: { error: "Save failed" } });
    const data = route.request().postDataJSON();
    saved.defaultEdgeGeneration = data.config;
    return route.fulfill({
      json: { ok: true, config: data.config, edgeCount: 1 },
    });
  });
  await page.goto("/admin");
  const model = page.getByLabel("Color model", { exact: true });
  await model.selectOption("mean-oklab");
  const save = page
    .locator(".pg-model")
    .getByRole("button", { name: "Save as Default", exact: true });
  await save.click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Save failed" }),
  ).toBeVisible();
  await expect(model).toHaveValue("mean-oklab");
  await expect(save).toBeEnabled();
  await save.click();
  await expect.poll(() => requests).toBe(2);
  await expect(save).toBeDisabled();
});

test("model and runtime defaults save independently through their existing endpoints", async ({
  page,
}) => {
  const saved = structuredClone(graph);
  const writes: { path: string; data: Record<string, unknown> }[] = [];
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: saved }),
  );
  const edge = Promise.withResolvers<void>();
  const runtime = Promise.withResolvers<void>();
  await page.route("**/api/admin/photo-graph/edge-defaults", async (route) => {
    const data = route.request().postDataJSON();
    writes.push({ path: "edge-defaults", data });
    await edge.promise;
    saved.defaultEdgeGeneration = data.config;
    return route.fulfill({
      json: {
        ok: true,
        source: "database",
        config: data.config,
        edgeCount: 1,
      },
    });
  });
  await page.route("**/api/admin/photo-graph/graph-defaults", async (route) => {
    const data = route.request().postDataJSON();
    writes.push({ path: "graph-defaults", data });
    await runtime.promise;
    return route.fulfill({ json: { ok: true, controls: data.controls } });
  });
  await page.goto("/admin");
  const model = page.getByLabel("Color model", { exact: true });
  await expect(model).toHaveId("photo-graph-model");
  await expect(page.locator(".pg-model .cms-field-label")).toHaveCSS(
    "font-size",
    "16px",
  );
  await expect(page.locator(".pg-model .cms-select svg")).toHaveCount(1);
  await expect(model).toHaveCSS("padding-inline-end", "40px");
  await model.selectOption("mean-oklab");
  await page.evaluate(() => document.fonts.ready);
  expect(writes).toHaveLength(0);
  const modelSave = page
    .locator(".pg-model")
    .getByRole("button", { name: "Save as Default" });
  const width = (await modelSave.boundingBox())?.width;
  await modelSave.click();
  await expect.poll(() => writes.length).toBe(1);
  const saving = page.getByRole("button", { name: "Saving...", exact: true });
  await expect(saving).toHaveAttribute("aria-busy", "true");
  await expect(saving).toBeDisabled();
  expect((await saving.boundingBox())?.width).toBe(width);
  edge.resolve();
  await expect(modelSave).toBeDisabled();
  expect(writes).toEqual([
    {
      path: "edge-defaults",
      data: {
        config: expect.objectContaining({
          model: "mean-oklab",
          neighborsPerNode: 4,
        }),
      },
    },
  ]);
  const defaults = page.locator(".pg-defaults");
  await defaults.locator("summary").click();
  await defaults
    .getByRole("checkbox", { name: "Show connecting lines" })
    .uncheck();
  const runtimeSave = defaults.getByRole("button", { name: "Save as Default" });
  const runtimeWidth = (await runtimeSave.boundingBox())?.width;
  await runtimeSave.click();
  await expect.poll(() => writes.length).toBe(2);
  await expect(saving).toHaveAttribute("aria-busy", "true");
  await expect(saving).toBeDisabled();
  expect((await saving.boundingBox())?.width).toBe(runtimeWidth);
  runtime.resolve();
  await expect(runtimeSave).toBeDisabled();
  expect(writes[1]).toEqual({
    path: "graph-defaults",
    data: {
      controls: {
        ...DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
        hideConnections: true,
      },
    },
  });
  await expect(
    page.getByText("Saved default view", { exact: true }),
  ).toBeVisible();
});

test("real provider-aware thumbnails and queued files survive view changes", async ({
  page,
}) => {
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=",
    "base64",
  );
  await page.route("https://images.dextery.dev/photo-graph/**", (route) =>
    route.fulfill({ contentType: "image/png", body: image }),
  );
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({ json: graph }),
  );
  await page.goto("/admin#photos");
  const thumbnail = page
    .locator("#photos")
    .getByRole("img", { name: "Photo 10", exact: true });
  await expect(thumbnail).toHaveAttribute(
    "src",
    "https://images.dextery.dev/photo-graph/photography-images/10.png?width=640&quality=75&format=auto",
  );
  const dialog = await openPhoto(page, "10");
  await expect(
    dialog.getByRole("img", { name: "Photo 10", exact: true }),
  ).toHaveAttribute("src", /width=1280&quality=75/);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Add photos" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "queued-photo.png",
    mimeType: "image/png",
    buffer: image,
  });
  await expect(
    page.getByText("1 file(s) selected", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Photos", exact: true }).click();
  await page.getByRole("link", { name: "Uploads", exact: true }).click();
  await expect(
    page.getByText("1 file(s) selected", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Upload + Update Graph" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Deselect queued-photo.png" }).click();
  await expect(
    page.getByRole("button", { name: "Upload + Update Graph" }),
  ).toHaveCount(0);
});

test("refresh after initial failure restores both saved defaults without creating edits", async ({
  page,
}) => {
  let recovered = false;
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    recovered
      ? route.fulfill({
          json: {
            ...graph,
            defaultGraphControls: {
              ...graph.defaultGraphControls,
              hideConnections: true,
            },
            defaultEdgeGeneration: {
              ...graph.defaultEdgeGeneration,
              model: "mean-oklab",
            },
          },
        })
      : route.fulfill({ status: 503, json: { error: "Unavailable" } }),
  );
  await page.goto("/admin");
  const retry = page
    .getByRole("alert")
    .getByRole("button", { name: "Refresh graph" });
  await expect(retry).toBeEnabled();
  recovered = true;
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(page.getByLabel("Color model", { exact: true })).toHaveValue(
    "mean-oklab",
  );
  await page.locator(".pg-defaults summary").click();
  await expect(
    page.getByRole("checkbox", { name: "Show connecting lines" }),
  ).not.toBeChecked();
  const save = page.getByRole("button", { name: "Save as Default" });
  await expect(save).toHaveCount(2);
  await expect(save.first()).toBeDisabled();
  await expect(save.last()).toBeDisabled();
});

test("a refresh arriving during the preview debounce preserves the new draft", async ({
  page,
}) => {
  await page.clock.install();
  const pending = Promise.withResolvers<void>();
  const models: string[] = [];
  await page.route("**/api/admin/photo-graph/graph-preview?**", (route) => {
    models.push(new URL(route.request().url()).searchParams.get("model")!);
    return route.fulfill({ json: { nodes: [], links: [] } });
  });
  await page.route("**/api/admin/photo-graph/graph", async (route) => {
    await pending.promise;
    await route.fulfill({
      json: {
        ...graph,
        defaultEdgeGeneration: {
          ...graph.defaultEdgeGeneration,
          model: "mean-oklab",
        },
      },
    });
  });
  const request = page.waitForRequest("**/api/admin/photo-graph/graph");
  await page.goto("/admin");
  await request;
  const model = page.getByLabel("Color model", { exact: true });
  await expect(model).toBeVisible();
  try {
    await page.clock.pauseAt(
      new Date((await page.evaluate(() => Date.now())) + 100),
    );
    await model.selectOption("mean-lab-cie76");
  } finally {
    pending.resolve();
  }
  await expect(page.locator(".pg-model .pg-source")).toHaveText("database");
  await expect(model).toHaveValue("mean-lab-cie76");
  await page.clock.runFor(300);
  await expect.poll(() => models.at(-1)).toBe("mean-lab-cie76");
  expect(models).not.toContain("mean-oklab");
  await expect(
    page.getByText("Unsaved preview", { exact: true }),
  ).toBeVisible();
});

test("the preview keeps newly loaded defaults until the next draft is applied", async ({
  page,
}) => {
  await page.clock.install();
  const metadata = Promise.withResolvers<void>();
  const neighborsRequested: (string | null)[] = [];
  page.on("request", (request) => {
    const { pathname, searchParams } = new URL(request.url());
    if (
      pathname === "/api/admin/photo-graph/graph-preview" &&
      searchParams.get("revision") !== "0"
    ) {
      neighborsRequested.push(searchParams.get("neighborsPerNode"));
    }
  });
  await page.route("**/api/admin/photo-graph/graph", async (route) => {
    await metadata.promise;
    await route.fulfill({
      json: {
        ...graph,
        defaultEdgeGeneration: {
          ...graph.defaultEdgeGeneration,
          neighborsPerNode: 6,
        },
      },
    });
  });

  const neighbors = page.getByRole("slider", { name: "Neighbors per photo" });
  try {
    await page.goto("/admin");
    await expect(neighbors).toHaveValue("4");
    await page.clock.pauseAt(
      new Date((await page.evaluate(() => Date.now())) + 100),
    );
  } finally {
    metadata.resolve();
  }
  await expect(neighbors).toHaveValue("6");
  await expect.poll(() => neighborsRequested).toEqual(["6"]);

  await neighbors.press("ArrowRight");
  await expect(neighbors).toHaveValue("7");
  await expect(
    page.getByText("Updating preview…", { exact: true }),
  ).toBeVisible();
  await page.clock.runFor(300);
  await expect.poll(() => neighborsRequested.at(-1)).toBe("7");
  expect(neighborsRequested).toEqual(["6", "7"]);
});

test("manual refresh keeps drafts and queued uploads while metadata is pending", async ({
  page,
}) => {
  const metadata = Promise.withResolvers<void>();
  let refreshing = false;
  let uploadRequests = 0;
  await page.route("**/api/admin/photo-graph/upload*", (route) => {
    uploadRequests++;
    return route.abort();
  });
  await page.route("**/api/admin/photo-graph/graph", async (route) => {
    if (!refreshing) return route.fulfill({ json: graph });
    await metadata.promise;
    await route.fulfill({
      json: {
        ...graph,
        defaultEdgeGeneration: {
          ...graph.defaultEdgeGeneration,
          neighborsPerNode: 6,
        },
      },
    });
  });

  const uploads = page.getByRole("link", { name: "Uploads", exact: true });
  const upload = page.getByRole("button", { name: "Upload + Update Graph" });
  const queued = page.getByText("1 file(s) selected", { exact: true });
  await page.goto("/admin#uploads");
  const fileInput = page.locator('input[type="file"]');
  await expect(fileInput).toBeEnabled();
  await fileInput.setInputFiles({
    name: "queued-photo.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await expect(upload).toBeEnabled();

  await page.getByRole("link", { name: "Photos", exact: true }).click();
  const manage = page.getByRole("region", { name: "Manage Photos" });
  const model = page.locator(".pg-model");
  const neighbors = page.getByRole("slider", { name: "Neighbors per photo" });
  const defaults = page.locator(".pg-defaults");
  const lines = defaults.getByRole("checkbox", {
    name: "Show connecting lines",
  });
  const saveModel = model.getByRole("button", { name: "Save as Default" });
  const saveGraph = defaults.getByRole("button", { name: "Save as Default" });
  refreshing = true;
  try {
    await manage.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(manage).toHaveAttribute("aria-busy", "true");
    await uploads.press("Enter");
    await expect(queued).toBeVisible();
    await expect(upload).toBeDisabled();

    await page.getByRole("link", { name: "Graph preview" }).press("Enter");
    await neighbors.fill("7");
    await defaults.locator("summary").click();
    await lines.uncheck();
    await expect(saveModel).toBeDisabled();
    await expect(saveGraph).toBeDisabled();
  } finally {
    metadata.resolve();
  }

  await expect(saveModel).toBeEnabled();
  await expect(saveGraph).toBeEnabled();
  await expect(neighbors).toHaveValue("7");
  await expect(lines).not.toBeChecked();
  await model.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(neighbors).toHaveValue("6");
  await defaults.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(lines).toBeChecked();

  await uploads.press("Enter");
  await expect(queued).toBeVisible();
  await expect(upload).toBeEnabled();
  expect(uploadRequests).toBe(0);
});
