import { expect, test } from "@playwright/test";
import { DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS } from "../../lib/photo-graph/graph-controls";
import { DEFAULT_SPARSE_EDGE_GENERATION_CONFIG } from "../../lib/photo-graph/sparse-edge-generation";

test("local fleet imports never upload or extend access, and clear on authority loss", async ({
  page,
  context,
}) => {
  await context.route("https://**/*", (route) => route.abort());
  await context.request.post("/api/admin/photo-graph/login", {
    data: { email: "admin@example.test", password: "test-password" },
  });
  let denied = false;
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(request.url());
  });
  await page.route("**/api/admin/operations", (route) =>
    route.fulfill(
      denied
        ? { status: 403, json: null }
        : {
            json: { reports: [], projects: [], members: [], audit: [] },
          },
    ),
  );
  await page.goto("/admin/operations");
  const panel = page.getByRole("region", { name: "Local fleet report" });
  const picker = page.getByLabel("Choose local fleet JSON");
  await expect(picker).toBeEnabled();
  await picker.setInputFiles({
    name: "private-name.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        sampledAt: new Date(Date.now() - 360000).toISOString(),
        checks: [
          {
            id: "mybrain.http",
            ok: false,
            status: null,
            ms: 0,
            reason: "secret-reason",
          },
        ],
        sites: [{ id: "mybrain", bytes: 0, bytesPerDay: -5 }],
      }),
    ),
  });
  await expect(panel).toContainText("Stale sample");
  await expect(panel).toContainText("Last: Failed · HTTP unknown · 0 ms");
  await expect(panel).toContainText("Mybrain");
  await expect(panel).not.toContainText("secret-reason");
  await expect(panel).not.toContainText("private-name");
  await expect(page.locator(".ops-directory").getByRole("button")).toHaveCount(
    5,
  );
  await picker.setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"private-secret"'),
  });
  await expect(panel.getByRole("alert")).toContainText("Could not read");
  await expect(panel).not.toContainText("mybrain.http");
  await picker.setInputFiles({
    name: "report.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        sampledAt: new Date().toISOString(),
        checks: [{ id: "portfolio.http", ok: true, status: 200, ms: 0 }],
        sites: [],
      }),
    ),
  });
  await expect(panel).toContainText("portfolio.http");
  denied = true;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(panel).toHaveCount(0);
  expect(writes).toEqual([]);
});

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
      siteStatus: 503,
    },
    { project: "arnaud", observed, status: "ok", siteStatus: 200 },
    { project: "portfolio", observed, status: "ok", siteStatus: 200 },
  ];
  const projects = reports.map(({ project }) => ({
    project,
    registered: observed,
  }));
  let failure = 0;
  await page.route("**/api/admin/operations", (route) =>
    route.fulfill(
      failure
        ? { status: failure, json: null }
        : { json: { reports, projects, members: [], audit: [] } },
    ),
  );
  await page.setViewportSize({
    width: info.project.name === "mobile" ? 320 : 1010,
    height: 844,
  });
  await page.goto("/admin/operations");
  await expect(page.getByRole("status")).toHaveText(
    "5 sites · 1 stale report · 1 previously critical",
  );
  const rows = page.locator(".ops-directory").getByRole("button");
  await expect(rows).toHaveText([
    /Photo Graph.*Online/,
    /Anya.*Processing/,
    /Arnaud.*Online/,
    /Elliot.*Online/,
    /bur1alrites.*Stale.*Last: Critical/,
  ]);
  await rows.nth(1).click();
  const metrics = page.locator(".ops-metrics");
  await expect(metrics.getByText("HTTP 200")).toBeVisible();
  await expect(metrics.locator("dd")).toHaveText([
    "HTTP 200",
    "ok",
    "1",
    "1",
    "48 GiB",
    "8 GiB",
    "ok",
    "0",
    "unknown",
    "unknown",
  ]);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath("directory.png") });
  const refresh = page.getByRole("button", { name: "Refresh", exact: true });
  failure = 503;
  await refresh.click();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Unverified snapshot");
  await expect(metrics.getByText("HTTP 200")).toBeVisible();
  await expect(rows.nth(1)).toContainText("Last: Processing");
  await page.screenshot({ path: info.outputPath("unverified.png") });
  failure = 0;
  reports.pop();
  reports.reverse();
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(rows.first()).toContainText("Unknown");
  await expect(rows.nth(1)).toHaveAttribute("aria-expanded", "true");
  await rows.first().click();
  await expect(page.getByText("Waiting for the first report.")).toBeVisible();
  await expect(rows.nth(1)).toHaveAttribute("aria-expanded", "false");
  failure = 403;
  await refresh.click();
  await expect(alert).toContainText("Sign in again");
  await expect(rows).toHaveCount(0);
});

test("a failed change stays in view and an unverified snapshot locks writes", async ({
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
  await page.setViewportSize({
    width: info.project.name === "mobile" ? 320 : 1010,
    height: 740,
  });
  const ids = ["portfolio", "anya", "arnaud", "elliot", "bur1alrites"];
  const snapshot = {
    reports: [],
    audit: [],
    projects: ids.map((project) => ({
      project,
      registered: new Date().toISOString(),
    })),
    members: ids.map((project, i) => ({
      project,
      user: `22222222-2222-4222-8222-22222222222${i}`,
    })),
  };
  let offline = false;
  let writes = 0;
  await page.route("**/api/admin/operations", (route) => {
    if (route.request().method() === "POST") {
      writes++;
      offline = true;
    }
    return route.fulfill(
      offline ? { status: 503, json: null } : { json: snapshot },
    );
  });
  await page.goto("/admin/operations");
  await page.getByRole("button", { name: "Access", exact: true }).click();
  const revoke = page.getByRole("button", {
    name: /Revoke shared membership: bur1alrites/,
  });
  await revoke.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Site access is not verified");
  await dialog
    .getByRole("button", { name: "Revoke shared membership" })
    .click();
  const result = page.locator(".ops-result");
  await expect(result).toBeFocused();
  await expect(result).toBeInViewport();
  await expect(result).toContainText(snapshot.members[4].user);
  await expect(result).toContainText("Change unconfirmed");
  await expect(revoke).toBeDisabled();
  await page.screenshot({ path: info.outputPath("inline-error.png") });
  offline = false;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(revoke).toBeEnabled();
  await page
    .getByLabel(/Existing Supabase user ID for bur1alrites/)
    .fill(snapshot.members[4].user);
  await page.getByRole("button", { name: "Review grant: bur1alrites" }).click();
  await expect(result).toContainText("already has a shared membership");
  await expect(dialog).toHaveCount(0);
  expect(writes).toBe(1);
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
  await expect(directory.locator("dt:has-text('Jobs') + dd")).toHaveText("0");
  await expect(directory.locator("dt:has-text('Deployment') + dd")).toHaveText(
    "unknown",
  );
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
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(changes).toEqual([]);
  // Switching sections revalidates access and locks the form. Wait for that
  // specific read before typing, not the previous section's enabled state.
  const accessReport = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/admin/operations") &&
      response.request().method() === "GET",
  );
  await page.getByRole("button", { name: "Access", exact: true }).click();
  expect((await accessReport).status()).toBe(200);
  await expect(
    page.getByRole("button", { name: "Refresh", exact: true }),
  ).toBeEnabled();
  const user = page.getByLabel(/existing supabase user id/i);
  await user.fill(member);
  await expect(user).toHaveValue(member);
  const review = page.getByRole("button", { name: "Review grant" });
  await expect(review).toBeEnabled();
  await page.screenshot({ path: info.outputPath("access.png") });
  await review.click();
  await expect(page.getByRole("dialog")).toContainText(member);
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
  await page
    .getByRole("button", { name: "Grant shared membership", exact: true })
    .click();
  await expect(page.locator(".ops-result")).toContainText(
    "Shared membership granted",
  );
  await expect(page.locator(".ops-result")).toBeInViewport();
  await expect(page.getByLabel(/existing supabase user id/i)).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Revoke shared membership" }),
  ).toBeVisible();
  expect(changes).toEqual([{ project: "anya", action: "grant", user: member }]);
  await page.getByRole("button", { name: "Revoke shared membership" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Revoke shared membership" })
    .click();
  await expect(page.getByText("No shared memberships.")).toBeVisible();
  expect(changes.slice(1)).toEqual([
    { project: "anya", action: "revoke", user: member },
  ]);
});
