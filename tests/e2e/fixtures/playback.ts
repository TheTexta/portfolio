import { expect, type Locator } from "@playwright/test";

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
    if (previous) {
      // A mobile screenshot can move the viewport while the clock is frozen.
      // Cross the player's real visibility threshold while still paused so
      // the observer has reactivated the timeline before the next frame.
      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: "instant" }),
      );
      await expect(player).not.toBeInViewport();
      await centre();
      await expect(player).toHaveAttribute("data-time", String(previous));
      await play.evaluate((button: HTMLButtonElement) => button.click());
      await expect(pause).toBeEnabled();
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
