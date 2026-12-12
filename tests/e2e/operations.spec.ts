import { expect, test } from "@playwright/test";
import { DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS } from "../../lib/photo-graph/graph-controls";
import { DEFAULT_SPARSE_EDGE_GENERATION_CONFIG } from "../../lib/photo-graph/sparse-edge-generation";

test("reports stay in project order across refresh and never imply missing readings are healthy", async ({
  page,
  context,
}, info) => {
  await context.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => route.abort(),
  );
  await context.request.post("/api/admin/photo-graph/login", {
    data: { email: "admin@example.test", password: "test-password" },
  });
  const observed = new Date(Date.now() - 60000).toISOString();
  const reports = [
    {
      project: "anya",
      observed,
      status: "ok",
      siteStatus: 200,
      worker: "ok",
      queueDepth: 1,
      leased: 1,
      freeBytes: 48 * 1024 ** 3,
      reserveBytes: 8 * 1024 ** 3,
      streamFailures: 0,
      cleanup: "ok",
    },
    { project: "elliot", observed, status: "ok", siteStatus: 200 },
    {
      project: "bur1alrites",
      observed: new Date(Date.now() - 480000).toISOString(),
      status: "ok",
      siteStatus: 200,
    },
    { project: "arnaud", observed, status: "ok", siteStatus: 200 },
    { project: "portfolio", observed, status: "ok", siteStatus: 200 },
  ];
  const projects = reports.map(({ project }) => ({
    project,
    registered: observed,
  }));
  await page.route("**/api/admin/operations", (route) =>
    route.fulfill({ json: { reports, projects, members: [], audit: [] } }),
  );
  await page.setViewportSize({
    width: info.project.name === "mobile" ? 320 : 1010,
    height: 844,
  });
  await page.goto("/admin/operations");
  await expect(page.getByRole("status")).toHaveText("5 sites · 1 stale report");
  const rows = page.locator(".ops-directory").getByRole("button");
  await expect(rows).toHaveText([
    /Photo Graph.*Online/,
    /Anya.*Processing/,
    /Arnaud.*Online/,
    /Elliot.*Online/,
    /bur1alrites.*Stale/,
  ]);
  await rows.nth(1).click();
  await expect(page.getByText("Website responding · HTTP 200")).toBeVisible();
  await expect(
    page.getByText("Deployment and storage data unavailable."),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath("directory.png") });
  reports.pop();
  reports.reverse();
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(rows.first()).toContainText("Unknown");
  await expect(rows.nth(1)).toHaveAttribute("aria-expanded", "true");
  await rows.first().click();
  await expect(page.getByText("Waiting for the first report.")).toBeVisible();
  await expect(rows.nth(1)).toHaveAttribute("aria-expanded", "false");
});

test("owner reviews a project grant, cancels without writing and confirms once", async ({
  page,
  context,
}, info) => {
  const member = "22222222-2222-4222-8222-222222222222";
  const changes: unknown[] = [];
  await context.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => route.abort(),
  );
  page.on("request", (request) => {
    if (
      request.url().endsWith("/api/admin/operations") &&
      request.method() === "POST"
    )
      changes.push(request.postDataJSON());
  });
  expect((await context.request.get("/api/admin/operations")).status()).toBe(
    403,
  );
  await page.setViewportSize({
    width: info.project.name === "mobile" ? 390 : 1440,
    height: 900,
  });
  await page.route("**/api/admin/photo-graph/graph**", (route) =>
    route.fulfill({
      json: {
        source: "database",
        nodes: [],
        links: [],
        writesEnabled: true,
        defaultEdgeGeneration: DEFAULT_SPARSE_EDGE_GENERATION_CONFIG,
        defaultGraphControls: DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
      },
    }),
  );
  await page.goto("/admin");
  await page.getByLabel("Email").fill("admin@example.test");
  await page.getByLabel("Password").fill("test-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("link", { name: "Operations" })).toBeVisible();
  const firstReport = page.waitForResponse("**/api/admin/operations");
  await page.goto("/admin/operations");
  expect(await (await firstReport).text()).not.toContain(
    "must-never-reach-browser",
  );
  await expect(page.getByText("Stale", { exact: true })).toBeVisible();
  const masthead = page.getByRole("banner");
  const ticks = masthead.locator("[data-header-gutter-ticks]");
  await page.evaluate(() => document.fonts.ready);
  const mobile = (page.viewportSize()?.width ?? 0) < 768;
  await expect(ticks).toHaveCSS("top", mobile ? "56px" : "28px");
  await expect(ticks).toHaveCSS("height", "28px");
  const directory = page.locator(".ops-directory");
  await expect(directory.getByRole("button")).toHaveText([
    /Photo Graph/,
    /Anya/,
    /Arnaud/,
    /Elliot/,
    /bur1alrites/,
  ]);
  const anya = directory.getByRole("button", { name: /Anya/ });
  await anya.click();
  await expect(directory.getByText(/Last known/)).toBeVisible();
  await expect(directory.getByText(/Jobs: 0/)).toBeVisible();
  await expect(
    directory.getByText(/Deployment and storage data unavailable/),
  ).toBeVisible();
  await anya.press("1");
  await expect(anya).toHaveAttribute("aria-expanded", "false");
  const first = directory.getByRole("button").first();
  await expect(first).toBeFocused();
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await first.press("Escape");
  await expect(directory.getByRole("button", { expanded: true })).toHaveCount(
    0,
  );
  const account = masthead.getByRole("button", { name: "Account" });
  await account.click();
  await page.getByLabel("Appearance").selectOption("dark");
  await expect(page.locator(".cms")).toHaveAttribute("data-cms-theme", "dark");
  await page.screenshot({ path: info.outputPath("account.png") });
  await page.keyboard.press("Escape");
  await expect(account).toBeFocused();
  await expect(ticks).toHaveCSS("border-left-color", "rgb(235, 235, 235)");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const register = page.getByRole("button", { name: "Register project" });
  await expect(register).toHaveCount(4);
  await expect(register.first()).toBeEnabled();
  await page.screenshot({ path: info.outputPath("projects.png") });
  await register.first().click();
  await expect(page.getByRole("dialog")).toContainText(
    "Register project: Photo Graph?",
  );
  await page.keyboard.press("Escape");
  expect(changes).toEqual([]);
  await page.getByRole("button", { name: "Access", exact: true }).click();
  await page.getByLabel(/existing supabase user id/i).fill(member);
  const review = page.getByRole("button", { name: "Review grant" });
  await expect(review).toBeEnabled();
  await page.screenshot({ path: info.outputPath("access.png") });
  await review.click();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(changes).toEqual([]);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(ticks).toHaveCSS("top", "56px");
  await expect(masthead.locator(".cms-bar")).toHaveCSS("width", "320px");
  await expect(masthead.getByRole("navigation")).toHaveCSS("width", "288px");
  await expect(masthead.getByRole("navigation")).toHaveCSS("height", "28px");
  await page.addStyleTag({ content: "html{font-size:200% !important}" });
  await review.click();
  await expect(page.getByRole("dialog")).toContainText(member);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "Grant access", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Revoke access" }),
  ).toBeVisible();
  expect(changes).toEqual([{ project: "anya", action: "grant", user: member }]);
  await page.getByRole("button", { name: "Revoke access" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Revoke access" })
    .click();
  await expect(page.getByText("No central memberships.")).toBeVisible();
  expect(changes.slice(1)).toEqual([
    { project: "anya", action: "revoke", user: member },
  ]);
});
