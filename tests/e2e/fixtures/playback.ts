import { expect, type Locator, type Page } from "@playwright/test";

// Make the off-screen and entering notifications arrive in the same delivery
// using real browser entries. Only intercept the specified renderer's observer.
export async function batchSceneEntrance(page: Page, selector: string) {
  await page.addInitScript((selector) => {
    const NativeObserver = window.IntersectionObserver;
    window.IntersectionObserver = class extends NativeObserver {
      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit,
      ) {
        const queued: IntersectionObserverEntry[] = [];
        super((entries, observer) => {
          const target = entries[0]?.target;
          if (!target?.matches(selector)) {
            callback(entries, observer);
            return;
          }
          queued.push(...entries);
          if (entries.some((entry) => entry.isIntersecting)) {
            callback(queued.splice(0), observer);
          } else {
            target.setAttribute("data-test-intersection", "offscreen");
          }
        }, options);
      }
    };
  }, selector);
  return page.locator(selector);
}

export async function revealScene(figure: Locator) {
  // The figure exists in SSR. The player's first effect writes data-time
  // after the scene's layout effect has installed its visibility observer.
  const player = figure.locator("[data-animation-player]");
  await expect(player).toHaveAttribute("data-time", /\d/, { timeout: 45000 });
  const scene = player.locator("[data-elliot-demo], [data-neighbour-scene]");
  await scene.scrollIntoViewIfNeeded();
  await expect(scene).toBeInViewport();
}

// Cross the real autoplay threshold even for a player near the article top.
// Scroll towards the side with more space, just far enough to leave the view.
export async function leavePlayer(player: Locator) {
  await player.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const above = window.scrollY + box.top - window.innerHeight - 1;
    const below = window.scrollY + box.bottom + 1;
    const end = document.documentElement.scrollHeight - window.innerHeight;
    const top = above >= end - below ? above : below;
    window.scrollTo({ top, behavior: "instant" });
  });
  await expect(player).not.toBeInViewport({ ratio: 0.5 });
}

// Start with reduced motion and an installed Playwright clock. Drive the
// actual loop, not the settled keyframes selected by the seek slider.
export async function samplePlayback(figure: Locator) {
  const page = figure.page();
  const player = figure.locator("[data-animation-player]");
  const pause = player.getByRole("button", { name: "Pause animation" });
  const play = player.getByRole("button", { name: "Play animation" });
  async function centre() {
    // Screenshots can scroll the player past its 50% visibility threshold.
    await player.evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await expect(player).toBeInViewport({ ratio: 0.5 });
  }

  await page.evaluate(() => document.fonts.ready);
  await centre();
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 1000),
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(pause).toBeEnabled();
  await page.clock.fastForward(32);
  await expect(player).toHaveAttribute("data-resetting", "true");
  await page.clock.fastForward(480);
  await expect(player).toHaveAttribute("data-time", "0");

  let previous = 0;
  return async (time: number) => {
    const gap = time - previous;
    // The installed clock schedules animation frames every 16 ms. Both
    // advances must reach a frame when we check the first 32 ms separately.
    expect(gap).toBeGreaterThanOrEqual(16);
    if (previous) {
      // A mobile screenshot can move the viewport while the clock is frozen.
      // Cross the player's real visibility threshold while still paused so
      // the observer has reactivated the timeline before the next frame.
      await leavePlayer(player);
      await expect(player).not.toBeInViewport();
      await centre();
      await expect(player).toHaveAttribute("data-time", String(previous));
      await play.evaluate((button: HTMLButtonElement) => button.click());
      await expect(pause).toBeEnabled();
      if (gap >= 32 + 16) {
        await page.clock.fastForward(32);
        previous += 32;
        await expect(player).toHaveAttribute("data-time", String(previous));
      }
    }
    await page.clock.fastForward(time - previous);
    previous = time;
    await expect(player).toHaveAttribute("data-time", String(time));
    await expect(player).toHaveAttribute("data-resetting", "false");
    await pause.evaluate((button: HTMLButtonElement) => button.click());
    await expect(play).toBeEnabled();
    await page.clock.fastForward(100);
    await expect(player).toHaveAttribute("data-time", String(time));
  };
}
