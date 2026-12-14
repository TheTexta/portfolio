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
