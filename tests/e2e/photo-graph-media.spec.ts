import { expect, test, type Page } from "@playwright/test";
import type { PhotoGraphMediaResponse } from "../../lib/photo-graph/admin-types";
import { DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS } from "../../lib/photo-graph/graph-controls";
import { DEFAULT_SPARSE_EDGE_GENERATION_CONFIG } from "../../lib/photo-graph/sparse-edge-generation";
import { PHOTO_GRAPH_UPLOAD_RECOVERY_KEY } from "../../lib/photo-graph/upload-recovery";

const original = "photography-images/999.png";
const inventory: PhotoGraphMediaResponse = {
  hasMore: false,
  assets: [
    {
      id: 1,
      nodeId: 999,
      storagePath: original,
      status: "unused",
      reason: "Withdrawn upload; no current references.",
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
    "There are no editor-managed stored derivatives",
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
  const trigger = detail.getByRole("button", {
    name: "Review permanent deletion",
  });
  await trigger.click();
  let review = page.getByRole("dialog", {
    name: "Permanently delete unused original?",
  });
  await expect(review).toContainText(original);
  await expect(review).toContainText("no undo");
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
  ).toContainText("Catalogue withdrawal, not unused-file cleanup.");
});

test("failed refresh preserves read-only readings and authorization denial clears them", async ({
  page,
}) => {
  let status = 200;
  let writes = 0;
  await page.route("**/api/admin/photo-graph/cleanup", (route) => {
    if (route.request().method() !== "GET") writes++;
    return route.fulfill({ status, json: status === 200 ? inventory : {} });
  });
  await page.goto("/admin#media");
  const media = page.getByRole("region", { name: "Media", exact: true });
  await expect(
    media.getByRole("button", { name: "Refresh media" }),
  ).toBeEnabled();
  await media.getByRole("searchbox", { name: "Find an upload" }).fill("999");
  await expect(
    media.getByRole("button", { name: /Inspect cleanup original/ }),
  ).toHaveCount(1);
  status = 503;
  await media.getByRole("button", { name: "Refresh media" }).click();
  await expect(media.getByRole("alert")).toContainText("read-only");
  const detail = await inspect(page);
  await expect(
    detail.getByRole("button", { name: "Review permanent deletion" }),
  ).toBeDisabled();
  await detail.getByRole("button", { name: "Close" }).click();
  status = 403;
  await media.getByRole("button", { name: "Refresh media" }).click();
  await expect(
    media.getByRole("button", { name: /Inspect cleanup original/ }),
  ).toHaveCount(0);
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
