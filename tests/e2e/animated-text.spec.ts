import { expect, test } from "@playwright/test";

const characterSelector = "[data-animated-text-character]";

test("animates raw text inside controls without replacing them on replay", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/test-fixtures/animated-text");
  const reveal = page.getByRole("region", { name: "Reusable reveal" });
  const counter = reveal.getByRole("button", { name: "Count", exact: true });
  await expect(
    reveal.getByRole("heading", { name: "Open project" }),
  ).toBeVisible();
  await expect(reveal.getByRole("link", { name: "More" })).toHaveAttribute(
    "href",
    "#destination",
  );
  // The text wrapper does not replace the surrounding semantic elements.
  expect(
    await reveal.evaluate((element) => element.parentElement?.tagName),
  ).toBe("MAIN");
  expect(await reveal.locator(characterSelector).allTextContents()).toEqual(
    Array.from("Open projectCountMore42"),
  );
  await counter.click();
  await expect(counter).toHaveAttribute("data-count", "1");
  const original = await counter.elementHandle();
  await page.getByRole("button", { name: "Change text", exact: true }).click();
  await expect(
    reveal.getByRole("heading", { name: "Open photographs" }),
  ).toBeVisible();
  await expect(counter).toHaveAttribute("data-count", "1");
  expect(await original!.evaluate((element) => element.isConnected)).toBe(true);

  // Replaying identical text remounts characters, not the interactive child.
  const firstCharacter = await counter
    .locator(characterSelector)
    .first()
    .elementHandle();
  await page.getByRole("button", { name: "Replay", exact: true }).click();
  await expect
    .poll(() => firstCharacter!.evaluate((element) => element.isConnected))
    .toBe(false);
  expect(await original!.evaluate((element) => element.isConnected)).toBe(true);
  await expect(counter).toHaveAttribute("data-count", "1");
  await expect
    .poll(() =>
      reveal
        .locator(characterSelector)
        .evaluateAll((characters) =>
          characters.every(
            (character) => getComputedStyle(character).display === "inline",
          ),
        ),
    )
    .toBe(true);
  await counter.focus();
  await expect(counter).toBeFocused();
  await page.screenshot({ path: info.outputPath("animated-text.png") });
});

test("reduced motion shows all reusable text immediately", async ({ page }) => {
  await page.goto("/test-fixtures/animated-text");
  await page.getByRole("button", { name: "Change text", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Open photographs" }),
  ).toBeVisible();
  expect(
    await page
      .locator(characterSelector)
      .evaluateAll((characters) =>
        characters.every(
          (character) => getComputedStyle(character).display === "inline",
        ),
      ),
  ).toBe(true);
});

test("positive float speed multipliers scale the character reveal timing", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/test-fixtures/animated-text");
  // Wait for hydration before triggering all comparison replays together.
  await page.getByRole("button", { name: "Change text", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Open photographs" }),
  ).toBeVisible();
  const durations = await page.evaluate(async (characterSelector) => {
    const groups = Array.from(
      document.querySelectorAll<HTMLElement>("[data-speed]"),
    );
    const previousCharacters = groups.map((group) =>
      group.querySelector(characterSelector)!,
    );
    const durations: Record<string, number> = {};
    const start = performance.now();
    const finished = new Promise<typeof durations>((resolve, reject) => {
      const sample = () => {
        const elapsed = performance.now() - start;
        groups.forEach((group, index) => {
          const speed = group.dataset.speed!;
          if (durations[speed] || previousCharacters[index].isConnected) return;
          const characters = Array.from(
            group.querySelectorAll(characterSelector),
          );
          if (
            characters.every(
              (character) => getComputedStyle(character).display === "inline",
            )
          ) {
            durations[speed] = elapsed;
          }
        });
        if (Object.keys(durations).length === groups.length) {
          resolve(durations);
        } else if (elapsed > 4_000) {
          reject(new Error("Speed comparison reveals did not finish"));
        } else {
          requestAnimationFrame(sample);
        }
      };
      requestAnimationFrame(sample);
    });
    document
      .querySelector<HTMLButtonElement>('[data-testid="replay"]')!
      .click();
    return finished;
  }, characterSelector);
  expect(durations["2"]).toBeLessThan(durations["1"] * 0.7);
  expect(durations["1.5"]).toBeLessThan(durations["1"] * 0.85);
  expect(durations["1"]).toBeLessThan(durations["0.5"] * 0.7);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("parent initial=false leaves raw text visible without JavaScript", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/test-fixtures/animated-text");
    const reveal = page.getByTestId("initial-visible");
    await expect(reveal).toContainText("Initially visible");
    expect(
      await reveal
        .locator(characterSelector)
        .evaluateAll((characters) =>
          characters.every(
            (character) => getComputedStyle(character).display === "inline",
          ),
        ),
    ).toBe(true);
  });
});
