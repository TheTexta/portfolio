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
  return page.locator("details").filter({
    has: page.getByText(`Usage & source for node ${id}`, { exact: true }),
  });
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
  await page.goto("/admin");
  const trigger = page
    .getByRole("button", { name: "Delete", exact: true })
    .first();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Delete photo 10?" });
  await expect(dialog).toContainText("Connected photos: 30.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeEnabled();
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
  await expect(page.getByText("Server Preview Graph")).toBeInViewport();
  const manage = page.getByRole("region", { name: "Manage Photos" });
  const first = summaryFor(page, "10");
  await first.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("open", "");
  await expect(first).toContainText("R2 original");
  await expect(first).toContainText("Included in the public database graph.");
  await expect(first).toContainText("1 connection · node IDs 30");
  await expect(first).toContainText("Mean colour recorded. Oklab v1 recorded.");
  await expect(first).toContainText("1600 × 1200 px");
  await page.locator("#photo-graph-model").selectOption("mean-oklab");
  await expect(first).toContainText("1 connection · node IDs 30");
  await expect(manage).toContainText("not the unsaved preview");
  await expect(manage).toContainText(
    "usage outside Photo Graph are not checked",
  );
  await manage.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );
  await manage.screenshot({ path: info.outputPath("admin-photo-summary.png") });

  for (const [id, source] of [
    ["20", "Supabase original (legacy provider default)"],
    ["30", "External URL"],
    ["40", "No source recorded"],
  ]) {
    const details = summaryFor(page, id);
    await details.locator("summary").click();
    await expect(details).toContainText(source);
    await expect(details).toContainText("Mean colour not recorded.");
    await expect(details).toContainText("Oklab v1 not recorded.");
    await expect(details).toContainText("Dimensions not recorded.");
  }
  await expect(summaryFor(page, "20")).toContainText(
    "No connections in this snapshot.",
  );
  await expect(summaryFor(page, "30")).toContainText(
    "https://example.test/photos/30.png",
  );
  await expect(
    page.getByText("No pending upload recorded in this browser."),
  ).toBeVisible();
  await expect(
    page.getByText("Server recovery journals are not queried here."),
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
  await page.goto("/admin");
  const details = summaryFor(page, "10");
  await details.locator("summary").click();
  await expect(details).toContainText(
    "Included in the static fallback; live catalogue membership unconfirmed.",
  );
  const manage = page.getByRole("region", { name: "Manage Photos" });
  await expect(manage).toContainText(
    "Static fallback, not the full live catalogue.",
  );
  await expect(
    manage.getByRole("button", { name: "Delete" }).first(),
  ).toBeDisabled();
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
  await page.goto("/admin");
  const manage = page.getByRole("region", { name: "Manage Photos" });
  await expect(manage.getByRole("alert")).toContainText(
    "Graph refresh failed: Fixture metadata unavailable.",
  );
  await expect(manage).toContainText("Photo metadata is unavailable.");
  await expect(
    manage.getByRole("button", { name: "Retry R2 Cleanup" }),
  ).toBeDisabled();
  fail = false;
  await manage.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(manage.getByRole("alert")).toHaveCount(0);
  await expect(
    manage.getByRole("button", { name: "Delete" }).first(),
  ).toBeEnabled();
  fail = true;
  await manage.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(manage.getByRole("alert")).toContainText(
    "Previous metadata is still shown. Writes are disabled. Refresh to retry.",
  );
  await expect(summaryFor(page, "10")).toBeVisible();
  await expect(
    manage.getByRole("button", { name: "Delete" }).first(),
  ).toBeDisabled();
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
    await page.goto("/admin");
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
  await page.goto("/admin");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Upload recovery could not be read.",
  );
  await expect(page.locator('input[type="file"]')).toBeDisabled();
  await expect(
    page.getByText("No pending upload recorded in this browser."),
  ).toHaveCount(0);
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
  await page.goto("/admin");
  await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Manage Photos" })).toHaveCount(
    0,
  );
  await expect(page.getByText(/Usage & source for node/)).toHaveCount(0);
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
  await page.goto("/admin");
  const manage = page.getByRole("region", { name: "Manage Photos" });
  const refreshedLogs = page
    .getByRole("listitem")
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
