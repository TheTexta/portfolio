import { expect, test } from "@playwright/test";

test("owner reviews a project grant, cancels without writing and confirms once", async ({
  page,
  context,
}) => {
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
  expect(
    (
      await context.request.post("/api/admin/photo-graph/login", {
        data: { email: "admin@example.test", password: "test-password" },
      })
    ).ok(),
  ).toBeTruthy();
  const firstReport = page.waitForResponse("**/api/admin/operations");
  await page.goto("/admin/operations");
  expect(await (await firstReport).text()).not.toContain(
    "must-never-reach-browser",
  );
  await expect(page.getByText("stale", { exact: true })).toBeVisible();
  const masthead = page.getByRole("banner");
  const ticks = masthead.locator("[data-header-gutter-ticks]");
  await page.evaluate(() => document.fonts.ready);
  await expect(ticks).toHaveCSS("top", "28px");
  await expect(ticks).toHaveCSS("height", "28px");
  await page.getByLabel("Appearance").selectOption("dark");
  await expect(page.locator(".cms")).toHaveAttribute("data-cms-theme", "dark");
  await expect(ticks).toHaveCSS("border-left-color", "rgb(235, 235, 235)");
  await page.getByRole("button", { name: "Access", exact: true }).click();
  await page.getByLabel(/existing supabase user id/i).fill(member);
  const review = page.getByRole("button", { name: "Review grant" });
  await review.click();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(changes).toEqual([]);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(ticks).toHaveCSS("top", "28px");
  await expect(ticks).toHaveCSS("left", "20px");
  await expect(masthead.getByRole("navigation")).toHaveCSS("height", "48px");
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
