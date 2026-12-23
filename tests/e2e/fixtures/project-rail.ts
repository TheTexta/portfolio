import { expect, type Page } from "@playwright/test";

// Server-rendered triggers can receive focus before the rail has installed
// its navigation handlers. The motion effect disables the CSS animation.
export async function waitForProjectRail(page: Page) {
  await expect
    .poll(() =>
      page
        .locator(".project-rail-track")
        .evaluate((track: HTMLElement) => track.style.animationName),
    )
    .toBe("none");
}

export async function waitForProjectGallery(page: Page) {
  await page.waitForLoadState("load");
  await page.evaluate(() => document.fonts.ready);
  if (await page.evaluate(() => matchMedia("(min-width: 48rem)").matches)) {
    await waitForProjectRail(page);
  } else {
    // Hydration removes the server-rendered rail on mobile.
    await expect(page.locator("#projects .project-rail")).toHaveCount(0);
  }
  await expect(
    page.locator("#projects [data-project-trigger]").first(),
  ).toBeVisible();
}

// Navigate through the index so Back can unmount an article in the same
// document. A brand link reload would also discard test instrumentation.
export async function openWriteUpFromIndex(page: Page, path: string) {
  await page.goto("/#about");
  await waitForProjectGallery(page);
  await page.locator(`#write-ups a[href="${path}"]`).press("Enter");
  await expect(page).toHaveURL(path);
}
