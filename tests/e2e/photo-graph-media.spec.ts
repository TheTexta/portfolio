import { expect, test, type Page } from "@playwright/test";
import type { PhotoGraphMediaResponse } from "../../lib/photo-graph/admin-types";
import { DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS } from "../../lib/photo-graph/graph-controls";
import { DEFAULT_SPARSE_EDGE_GENERATION_CONFIG } from "../../lib/photo-graph/sparse-edge-generation";
import { PHOTO_GRAPH_UPLOAD_RECOVERY_KEY } from "../../lib/photo-graph/upload-recovery";

const original = "photography-images/999.png";
const fingerprint = `${"a".repeat(64)}:${"b".repeat(64)}`;
const inventory: PhotoGraphMediaResponse = {
  hasMore: false,
  deleteEnabled: true,
  assets: [
    {
      id: 1,
      nodeId: 999,
      storagePath: original,
      status: "unused",
      reason: "Withdrawn upload; no current references.",
      object: {
        exists: true,
        fingerprint,
        etag: '"original"',
        size: 123,
        lastModified: "2026-12-13T00:00:00.000Z",
      },
    },
    {
      id: 2,
      nodeId: 998,
      storagePath: "photography-images/998.png",
      status: "protected",
      reason: "Reserved by an unfinished upload.",
    },
    {
      id: 3,
      nodeId: 997,
      storagePath: "photography-images/997.png",
      status: "uncertain",
      reason: "References could not be verified.",
    },
    {
      id: 4,
      nodeId: 10,
      storagePath: "photography-images/10.png",
      status: "in-use",
      reason: "Still referenced by the checked-in static fallback.",
    },
  ],
};

async function inspect(page: Page, path = original) {
  await page
    .getByRole("button", {
      name: `Inspect cleanup original ${path}`,
      exact: true,
    })
    .click();
  return page.getByRole("dialog", { name: /Cleanup original/ });
}

test.beforeEach(async ({ context, page }) => {
  await context.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => route.abort(),
  );
  await page.route("**/api/admin/photo-graph/graph-preview?**", (route) =>
    route.fulfill({ json: { nodes: [], links: [] } }),
  );
  await page.route("**/api/admin/photo-graph/graph", (route) =>
    route.fulfill({
      json: {
        source: "database",
        writesEnabled: true,
        nodes: [
          {
            id: "10",
            storageProvider: "r2",
            storagePath: "photography-images/10.png",
            correlations: {},
          },
          {
            id: "20",
            url: "https://example.test/external.png",
            correlations: {},
          },
        ],
        defaultEdgeGeneration: DEFAULT_SPARSE_EDGE_GENERATION_CONFIG,
        defaultGraphControls: DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
      },
    }),
  );
  expect(
    (
      await context.request.post("/api/admin/photo-graph/login", {
        data: { email: "admin@example.test", password: "test-password" },
      })
    ).ok(),
  ).toBeTruthy();
});

test("Media separates in-use uploads, protected files and explicit one-file deletion", async ({
  page,
}, info) => {
  let writes = 0;
  let removed = false;
  await page.route("**/api/admin/photo-graph/cleanup", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({
        json: removed
          ? { ...inventory, assets: inventory.assets.slice(1) }
          : inventory,
      });
    writes++;
    expect(route.request().postDataJSON()).toEqual({
      id: 1,
      storagePath: original,
      fingerprint,
      confirmation: "PERMANENTLY DELETE UNUSED",
    });
    removed = true;
    return route.fulfill({ json: { ok: true, id: 1 } });
  });
  await page.goto("/admin#media");
  await expect(
    page.getByRole("link", { name: "Media", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  const media = page.getByRole("region", { name: "Media", exact: true });
  await expect(media).toHaveAttribute("aria-busy", "false");
  const gallery = media.getByRole("group", { name: "In-use graph assets" });
  await expect(gallery.getByRole("button")).toHaveCount(1);
  await expect(media).toContainText(
    "there are no stored derivatives to delete here",
  );
  await page.screenshot({
    path: info.outputPath("photo-graph-media.png"),
    fullPage: true,
  });
  let detail = await inspect(page, "photography-images/998.png");
  await expect(
    detail.getByRole("button", { name: "Review permanent deletion" }),
  ).toBeDisabled();
  await detail.getByRole("button", { name: "Close" }).click();
  detail = await inspect(page, "photography-images/997.png");
  await expect(
    detail.getByRole("button", { name: "Review permanent deletion" }),
  ).toBeDisabled();
  await detail.getByRole("button", { name: "Close" }).click();
  detail = await inspect(page, "photography-images/10.png");
  await expect(
    detail.getByRole("button", { name: "Review permanent deletion" }),
  ).toBeDisabled();
  await detail.getByRole("button", { name: "Close" }).click();
  detail = await inspect(page);
  await expect(detail).toContainText(fingerprint);
  await expect(detail).toContainText('ETag "original"');
  await expect(detail).toContainText("123 bytes");
  expect(
    await detail.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await detail.screenshot({
    path: info.outputPath("media-object-identity.png"),
  });
  const trigger = detail.getByRole("button", {
    name: "Review permanent deletion",
  });
  await trigger.click();
  let review = page.getByRole("dialog", {
    name: "Permanently delete unused original?",
  });
  await expect(review).toContainText(original);
  await expect(review).toContainText("no undo");
  await expect(review).toContainText(fingerprint);
  expect(
    await review.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await review.screenshot({
    path: info.outputPath("media-version-review.png"),
  });
  await page.keyboard.press("Escape");
  await expect(review).toHaveCount(0);
  expect(writes).toBe(0);
  await trigger.click();
  review = page.getByRole("dialog", {
    name: "Permanently delete unused original?",
  });
  await review
    .getByRole("button", { name: "Permanently delete original", exact: true })
    .click();
  await expect(
    media.getByRole("status").filter({ hasText: "Permanently deleted" }),
  ).toContainText(original);
  await expect(
    media.getByRole("button", { name: `Inspect cleanup original ${original}` }),
  ).toHaveCount(0);
  expect(writes).toBe(1);
  await gallery.getByRole("button", { name: "View photo 10" }).click();
  await expect(
    page.getByRole("dialog", { name: "Node 10", exact: true }),
  ).toContainText(
    "Removes the photo from the graph. Review file cleanup in Media.",
  );
});

test("failed refresh preserves read-only readings and authorization denial clears them", async ({
  page,
}) => {
  let status = 200;
  let writes = 0;
  const refresh = Promise.withResolvers<void>();
  let retries = 0;
  await page.route("**/api/admin/photo-graph/cleanup", async (route) => {
    if (route.request().method() !== "GET") writes++;
    if (status === 503) {
      retries++;
      await refresh.promise;
    }
    return route.fulfill({ status, json: status === 200 ? inventory : {} });
  });
  await page.goto("/admin#media");
  const media = page.getByRole("region", { name: "Media", exact: true });
  await expect(
    media.getByRole("button", { name: "Refresh media" }),
  ).toBeEnabled();
  const filters = media.locator(".pg-media-filters");
  await expect(filters.locator(":scope > .cms-field")).toHaveCount(2);
  await expect(filters.locator(".cms-select svg")).toHaveCount(1);
  const filter = filters.getByLabel("Filter cleanup candidates");
  await expect(filter).toHaveCSS("padding-inline-end", "40px");
  await expect(filters.locator("label").first()).toHaveCSS("font-size", "14px");
  await filter.selectOption("uncertain");
  await expect(
    media.getByText("References could not be verified."),
  ).toBeVisible();
  await filter.selectOption("unused");
  const search = media.getByRole("searchbox", { name: "Find an upload" });
  await filters.getByText("Find an upload").click();
  await expect(search).toBeFocused();
  await search.fill("999");
  await expect(
    media.getByRole("button", { name: /Inspect cleanup original/ }),
  ).toHaveCount(1);
  status = 503;
  const button = media.getByRole("button", { name: "Refresh media" });
  await page.evaluate(() => document.fonts.ready);
  const width = (await button.boundingBox())?.width;
  await button.evaluate((node: HTMLButtonElement) => {
    node.click();
    node.click();
  });
  const busy = media.getByRole("button", { name: "Refreshing…" });
  await expect(busy).toHaveAttribute("aria-busy", "true");
  await expect(busy).toBeDisabled();
  expect((await busy.boundingBox())?.width).toBe(width);
  refresh.resolve();
  await expect(media.getByRole("alert")).toContainText("read-only");
  expect(retries).toBe(1);
  await expect(search).toHaveValue("999");
  await expect(filter).toHaveValue("unused");
  const detail = await inspect(page);
  await expect(
    detail.getByRole("button", { name: "Review permanent deletion" }),
  ).toBeDisabled();
  await detail.getByRole("button", { name: "Close" }).click();
  status = 200;
  const recovered = page.waitForResponse("**/api/admin/photo-graph/cleanup");
  await button.click();
  const response = await recovered;
  expect(response.request().method()).toBe("GET");
  expect(response.status()).toBe(200);
  await expect(button).toBeEnabled();
  await expect(media.getByRole("alert")).toHaveCount(0);
  const verified = await inspect(page);
  await expect(
    verified.getByRole("button", { name: "Review permanent deletion" }),
  ).toBeEnabled();
  await verified.getByRole("button", { name: "Close" }).click();
  // A denial must clear even a stale, read-only snapshot.
  status = 503;
  await button.click();
  await expect(media.getByRole("alert")).toContainText("read-only");
  expect(retries).toBe(2);
  const candidates = media.getByRole("button", {
    name: /Inspect cleanup original/,
  });
  await expect(candidates).toHaveCount(1);
  status = 403;
  await button.click();
  await expect(button).toBeEnabled();
  await expect(candidates).toHaveCount(0);
  expect(writes).toBe(0);
});

test("unreadable browser recovery protects otherwise-unused originals", async ({
  page,
}) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, "{invalid"),
    PHOTO_GRAPH_UPLOAD_RECOVERY_KEY,
  );
  await page.route("**/api/admin/photo-graph/cleanup", (route) =>
    route.fulfill({ json: inventory }),
  );
  await page.goto("/admin#media");
  const media = page.getByRole("region", { name: "Media", exact: true });
  await expect(media).toContainText("pending or unreadable");
  const detail = await inspect(page);
  await expect(
    detail.getByRole("button", { name: "Review permanent deletion" }),
  ).toBeDisabled();
  await detail.getByRole("button", { name: "Close" }).click();
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
});

test("an unconfirmed deletion never retries and requires refreshed inspection", async ({
  page,
}) => {
  let writes = 0;
  await page.route("**/api/admin/photo-graph/cleanup", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: inventory });
    writes++;
    return route.abort();
  });
  await page.goto("/admin#media");
  const media = page.getByRole("region", { name: "Media", exact: true });
  const detail = await inspect(page);
  await detail
    .getByRole("button", { name: "Review permanent deletion" })
    .click();
  await page
    .getByRole("dialog", { name: "Permanently delete unused original?" })
    .getByRole("button", { name: "Permanently delete original", exact: true })
    .click();
  await expect(media.getByRole("alert")).toContainText("not confirmed");
  await expect(
    detail.getByRole("button", { name: "Review permanent deletion" }),
  ).toBeDisabled();
  await detail.getByRole("button", { name: "Close" }).click();
  await media.getByRole("button", { name: "Refresh media" }).click();
  const fresh = await inspect(page);
  await expect(
    fresh.getByRole("button", { name: "Review permanent deletion" }),
  ).toBeEnabled();
  expect(writes).toBe(1);
});

test("missing identity blocks deletion and confirmed absence reconciles without claiming file removal", async ({
  page,
}) => {
  let identified = false;
  let completed = false;
  let writes = 0;
  await page.route("**/api/admin/photo-graph/cleanup", (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({
        json: {
          hasMore: false,
          deleteEnabled: true,
          assets: completed
            ? []
            : [
                {
                  ...inventory.assets[0],
                  object: identified
                    ? { exists: false, fingerprint }
                    : undefined,
                },
              ],
        },
      });
    }
    writes++;
    expect(route.request().postDataJSON()).toMatchObject({
      fingerprint,
      storagePath: original,
    });
    completed = true;
    return route.fulfill({ json: { ok: true, id: 1, alreadyAbsent: true } });
  });
  await page.goto("/admin#media");
  let detail = await inspect(page);
  await expect(
    detail.getByRole("button", { name: "Review permanent deletion" }),
  ).toBeDisabled();
  await detail.getByRole("button", { name: "Close" }).click();
  identified = true;
  await page.getByRole("button", { name: "Refresh media" }).click();
  detail = await inspect(page);
  await expect(detail).toContainText(fingerprint);
  await expect(detail).toContainText("R2 HEAD confirmed absence");
  await detail
    .getByRole("button", { name: "Review cleanup reconciliation" })
    .click();
  const review = page.getByRole("dialog", {
    name: "Confirm cleanup of absent original?",
  });
  await expect(review).toContainText(fingerprint);
  await review
    .getByRole("button", { name: "Confirm absence", exact: true })
    .click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Confirmed R2 original is absent" }),
  ).toContainText("No file was deleted.");
  expect(writes).toBe(1);
});

for (const deleteEnabled of [false, undefined]) {
  test(`inspection-only Media has no cleanup controls when capability is ${deleteEnabled}`, async ({
    page,
    context,
  }, info) => {
    let writes = 0;
    await page.route("**/api/admin/photo-graph/cleanup", (route) => {
      if (route.request().method() !== "GET") {
        writes++;
        return route.abort();
      }
      return route.fulfill({
        json: {
          ...inventory,
          deleteEnabled,
          assets:
            deleteEnabled === undefined
              ? [
                  {
                    ...inventory.assets[0],
                    object: { exists: false, fingerprint },
                  },
                  ...inventory.assets.slice(1),
                ]
              : inventory.assets,
        },
      });
    });
    await page.goto("/admin#media");
    const media = page.getByRole("region", { name: "Media", exact: true });
    await expect(media).toHaveAttribute("aria-busy", "false");
    await expect(media.locator("> [role='status']")).toContainText(
      "Inspection only. File deletion and cleanup reconciliation are disabled.",
    );
    await expect(
      media.getByRole("button", { name: "Refresh media" }),
    ).toBeEnabled();
    const detail = await inspect(page);
    await expect(detail).toContainText(fingerprint);
    await expect(detail).toContainText(
      deleteEnabled === undefined ? "R2 HEAD confirmed absence" : "123 bytes",
    );
    await expect(detail).toContainText(
      "File deletion and cleanup reconciliation are disabled",
    );
    await expect(
      detail.getByRole("button", {
        name: /Review permanent deletion|Review cleanup reconciliation/,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("dialog", { name: "Permanently delete unused original?" }),
    ).toHaveCount(0);
    await detail.screenshot({
      path: info.outputPath("media-inspection-only.png"),
    });
    await detail.getByRole("button", { name: "Close" }).click();
    await media
      .getByRole("group", { name: "In-use graph assets" })
      .getByRole("button", { name: "View photo 10" })
      .click();
    await expect(
      page
        .getByRole("dialog", { name: "Node 10", exact: true })
        .getByRole("button", { name: "Delete", exact: true }),
    ).toBeEnabled();
    // This request reaches only the isolated local fixture (not the page stub).
    // Its server flag stays off, so even a forged enabled client cannot remove a file.
    const response = await context.request.post(
      "/api/admin/photo-graph/cleanup",
      {
        headers: { origin: new URL(page.url()).origin },
        data: {
          id: 1,
          storagePath: original,
          fingerprint,
          confirmation: "PERMANENTLY DELETE UNUSED",
          deleteEnabled: true,
        },
      },
    );
    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("inspection-only"),
    });
    expect(writes).toBe(0);
  });
}
