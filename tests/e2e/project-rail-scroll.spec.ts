import { expect, test, type Page } from "@playwright/test";
import {
  waitForProjectGallery,
  waitForProjectRail,
} from "./fixtures/project-rail";

test("mobile home gallery leaves wheel and pinch gestures alone", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Mobile gallery only");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/#projects");
  await waitForProjectGallery(page);
  const gallery = page.locator("#projects .project-list");
  const covers = gallery.locator("[data-project-trigger]");
  await expect(covers).toHaveCount(6);
  await expect(page.locator("#projects .project-rail")).toHaveCount(0);
  await expect(gallery).toBeVisible();
  const before = await covers.first().boundingBox();
  const canceled = await gallery.evaluate((el) =>
    [
      [110, 0, false],
      [0, 110, false],
      [110, 0, true],
    ].map(
      ([dx, dy, ctrl]) =>
        !el.dispatchEvent(
          new WheelEvent("wheel", {
            deltaX: Number(dx),
            deltaY: Number(dy),
            ctrlKey: Boolean(ctrl),
            bubbles: true,
            cancelable: true,
          }),
        ),
    ),
  );
  expect(canceled).toEqual([false, false, false]);
  expect(await covers.first().boundingBox()).toEqual(before);
  await expect(page.locator("#projects iframe")).toHaveCount(0);
});

test("a touch opens a cover immediately and the plus independently toggles details", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Touch only");
  await page.route("https://**/*", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>Preview</p>" }),
  );
  await page.goto("/#projects");
  await waitForProjectGallery(page);
  const toggle = page.getByRole("button", {
    name: "Elliot Mairet details",
    exact: true,
  });
  await toggle.tap();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#projects iframe")).toHaveCount(0);
  await toggle.tap();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page
    .getByRole("button", {
      name: "Show Elliot Mairet in focus view",
      exact: true,
    })
    .tap();
  await expect(page).toHaveURL(/#project-elliotmairet$/);
  await expect(page.locator(".project-focus-view")).toBeFocused();
});

async function openRail(page: Page) {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("https://**/*", (route) => route.abort());
  await page.goto("/#projects");
  await waitForProjectRail(page);
  await expect(page.locator(".project-rail")).toBeVisible();
  await page.locator(".project-rail").hover();
}

async function wheel(page: Page, deltaX: number, deltaY = 0, ctrlKey = false) {
  return page.locator(".project-rail").evaluate(
    (rail, options) => {
      const card = rail.querySelectorAll("article")[2];
      const before = card.getBoundingClientRect().left;
      const event = new WheelEvent("wheel", {
        ...options,
        bubbles: true,
        cancelable: true,
      });
      card.dispatchEvent(event);
      return {
        movement: card.getBoundingClientRect().left - before,
        prevented: event.defaultPrevented,
      };
    },
    { deltaX, deltaY, ctrlKey },
  );
}

async function trackX(page: Page) {
  return page.locator(".project-rail-track").evaluate((track) => {
    return new DOMMatrix(getComputedStyle(track).transform).m41;
  });
}

async function expectPopupsMatchInteraction(page: Page) {
  await expect
    .poll(() =>
      page.locator(".project-mini-view").evaluateAll((cards) => {
        const finePointer = matchMedia(
          "(hover: hover) and (pointer: fine)",
        ).matches;
        return cards
          .map((card) => {
            const info = card.querySelector<HTMLElement>(
              ".project-mini-view-info",
            )!;
            const open =
              info.classList.contains("project-mini-view-info--visible") ||
              (finePointer && card.matches(":hover, :focus-within"));
            return {
              id: card.getAttribute("data-project-id"),
              actual: new DOMMatrix(getComputedStyle(info).transform).m42,
              expected: open ? 0 : info.getBoundingClientRect().height - 48,
            };
          })
          .filter(({ actual, expected }) => Math.abs(actual - expected) > 1);
      }),
    )
    .toEqual([]);
}

test.describe("desktop project rail scrolling", () => {
  test.beforeEach(({}, info) => {
    test.skip(
      info.project.name !== "desktop",
      "Fine-pointer project rail only",
    );
  });

  test("resizing across 768px swaps between the mobile list and a single desktop rail", async ({
    page,
  }) => {
    await page.goto("/#projects");
    const rail = page.locator("#projects .project-rail");
    for (const width of [1280, 767, 768, 390, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await waitForProjectGallery(page);
      const cards = page.locator("#projects [data-project-trigger]");
      await expect(cards).toHaveCount(6);
      if (width < 768) {
        await expect(rail).toBeHidden();
        const boxes = await cards.evaluateAll((items) =>
          items.map((item) => item.getBoundingClientRect().toJSON()),
        );
        expect(new Set(boxes.map((box) => box.x)).size).toBe(1);
        expect(new Set(boxes.map((box) => box.y)).size).toBe(boxes.length);
      } else {
        await expect(rail).toBeVisible();
        await expect(rail.locator(".project-mini-view")).toHaveCount(6);
        const heading = (await page
          .locator("#projects .project-heading")
          .boundingBox())!;
        const bounds = (await rail.boundingBox())!;
        expect(bounds.y - heading.y - heading.height).toBeCloseTo(40, 0);
        expect(bounds.width).toBe(width);
      }
    }
  });

  test("horizontal gestures move cards directly in both directions, not as a speed boost", async ({
    page,
  }) => {
    await openRail(page);
    const scrollY = await page.evaluate(() => window.scrollY);
    for (const delta of [120, -120]) {
      const result = await wheel(page, delta);
      expect(result.prevented).toBe(true);
      expect(result.movement).toBeCloseTo(-delta, 2);
    }
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);

    const before = await trackX(page);
    await page.mouse.wheel(120, 0);
    await expect.poll(() => trackX(page)).toBeLessThan(before - 119);
  });

  test("wraps large swipes in either direction without gaps or duplicate cards", async ({
    page,
  }) => {
    await openRail(page);
    const results = await page.locator(".project-rail").evaluate((rail) => {
      const group = rail.querySelector(".project-rail-group")!;
      const width = group.getBoundingClientRect().width;
      const ids = Array.from(group.children, (card) =>
        card.getAttribute("data-project-id"),
      ).sort();
      return [width * 4 + 100, -width * 7 - 200, width * 3 + 100].map(
        (deltaX) => {
          rail.dispatchEvent(
            new WheelEvent("wheel", {
              deltaX,
              bubbles: true,
              cancelable: true,
            }),
          );
          const bounds = rail.getBoundingClientRect();
          const cards = Array.from(group.children);
          return {
            sameCards:
              JSON.stringify(
                cards
                  .map((card) => card.getAttribute("data-project-id"))
                  .sort(),
              ) === JSON.stringify(ids),
            coversLeft: cards[0].getBoundingClientRect().left <= bounds.left,
            coversRight:
              cards.at(-1)!.getBoundingClientRect().right >= bounds.right,
          };
        },
      );
    });
    for (const result of results) {
      expect(result).toEqual({
        sameCards: true,
        coversLeft: true,
        coversRight: true,
      });
    }
  });

  test("fast scrolling never leaves recycled card popups stuck open", async ({
    page,
  }) => {
    await openRail(page);
    await expectPopupsMatchInteraction(page);

    for (const deltaX of [900, -1100]) {
      for (let sample = 0; sample < 30; sample++) {
        await page.mouse.wheel(deltaX, 0);
      }
      await expectPopupsMatchInteraction(page);
    }
    for (const deltaX of [6000, -9000, 11000, -5000, 7000, -4000]) {
      await page.mouse.wheel(deltaX, 0);
    }
    await expectPopupsMatchInteraction(page);

    await page.mouse.move(0, 0);
    await expectPopupsMatchInteraction(page);
  });

  test("blends back to autoplay at the velocity threshold without adding momentum", async ({
    page,
  }) => {
    await page.clock.install();
    await openRail(page);
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    await page.clock.runFor(3000);
    const animationSpeed = await page
      .locator(".project-rail-group")
      .evaluate((group) =>
        Math.min(
          8,
          Math.max(5, (group.getBoundingClientRect().width / 34) * 0.12),
        ),
      );

    for (const direction of [1, -1]) {
      await wheel(page, direction * 120);
      const manualPosition = await trackX(page);
      await page.clock.runFor(16);
      expect(await trackX(page)).toBeCloseTo(manualPosition, 3);

      let previousContribution = 0;
      for (const ratio of [1.125, 1.02, 0.98, 1.18, 0.9, 1.24, 0.7, 0.2]) {
        const delta = direction * animationSpeed * ratio * 0.016;
        const result = await wheel(page, delta);
        expect(Math.abs(result.movement)).toBeLessThanOrEqual(
          Math.abs(delta) + 0.001,
        );
        const beforeFrame = await trackX(page);
        await page.clock.runFor(16);
        const contribution =
          (beforeFrame - (await trackX(page))) / (animationSpeed * 0.016);
        expect(contribution).toBeGreaterThanOrEqual(
          previousContribution - 0.01,
        );
        expect(contribution - previousContribution).toBeLessThan(0.15);
        previousContribution = contribution;
      }
      expect(previousContribution).toBeGreaterThan(0.5);

      await page.clock.runFor(900);
      const automaticPosition = await trackX(page);
      await page.clock.runFor(16);
      expect(automaticPosition - (await trackX(page))).toBeCloseTo(
        animationSpeed * 0.016,
        2,
      );
    }

    await wheel(page, -120);
    const stoppedPosition = await trackX(page);
    await page.clock.runFor(48);
    expect(await trackX(page)).toBeLessThan(stoppedPosition);
    await page.clock.runFor(1500);
    const resumedPosition = await trackX(page);
    expect(resumedPosition).toBeLessThan(stoppedPosition);
    expect(stoppedPosition - resumedPosition).toBeLessThan(
      animationSpeed * 1.5,
    );
  });

  test("leaves vertical scrolling and pinch zoom alone", async ({ page }) => {
    await openRail(page);
    for (const result of [
      await wheel(page, 0, 120),
      await wheel(page, 2, 120),
      await wheel(page, 120, 0, true),
    ]) {
      expect(result).toEqual({ movement: 0, prevented: false });
    }
    const before = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 160);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(before);
  });

  test("a delayed sample does not surrender a continuing sideways gesture", async ({
    page,
  }) => {
    await page.clock.install();
    await openRail(page);
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    await page.clock.runFor(3000);
    const animationSpeed = await page
      .locator(".project-rail-group")
      .evaluate((group) =>
        Math.min(
          8,
          Math.max(5, (group.getBoundingClientRect().width / 34) * 0.12),
        ),
      );
    await wheel(page, 120);
    for (const interval of [16, 16, 32, 16, 16, 16, 16]) {
      await page.clock.runFor(interval);
      const delta = animationSpeed * 1.5 * (interval / 1000);
      expect((await wheel(page, delta)).movement).toBeCloseTo(-delta, 2);
    }
  });

  test("uses the moving autoplay speed when scrolling starts before hover slowdown finishes", async ({
    page,
  }) => {
    await page.clock.install();
    await openRail(page);
    await page.mouse.move(0, 0);
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    await page.clock.runFor(3000);
    const animationSpeed = await page
      .locator(".project-rail-group")
      .evaluate((group) => group.getBoundingClientRect().width / 34);

    await page.locator(".project-rail").hover();
    const delta = (animationSpeed * 1.125) / 60;
    expect((await wheel(page, delta)).movement).toBeCloseTo(-delta, 2);
    const beforeFrame = await trackX(page);
    await page.clock.runFor(16);
    const contribution = beforeFrame - (await trackX(page));
    expect(contribution).toBeGreaterThan(0);
    expect(contribution).toBeLessThan(animationSpeed * 0.5 * 0.016);
  });

  for (const exit of ["Escape", "Back", "Close", "Back during opening"]) {
    test(`autoplay resumes after opening with the mouse and leaving via ${exit}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.route("https://**/*", (route) => route.abort());
      await page.route("**/api/photo-graph/graph", (route) =>
        route.fulfill({ json: { nodes: [], links: [] } }),
      );
      await page.goto("/");
      await waitForProjectRail(page);
      const rail = page.locator(".project-rail");
      await rail.hover();
      const trigger = page.getByRole("button", {
        name: "Show Elliot Mairet in focus view",
      });
      if (exit === "Back during opening") {
        await page.evaluate(() => {
          document.addEventListener("click", () => history.back(), {
            once: true,
          });
        });
      }
      const box = (await trigger.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + 30);
      const root = page.locator("html");
      if (exit !== "Back during opening") {
        await expect(page).toHaveURL(/#project-elliotmairet$/);
        await expect(page.locator(".project-focus-view")).toBeFocused();
        await expect(root).not.toHaveAttribute("data-project-motion");
        if (exit === "Escape") await page.keyboard.press("Escape");
        else if (exit === "Back") await page.goBack();
        else
          await page
            .getByRole("button", { name: "Close project focus" })
            .click();
      }
      await expect(page).toHaveURL("/");
      await page.mouse.move(5, 5);
      await expect(rail).toBeInViewport();
      await expect(root).not.toHaveAttribute("data-project-motion");
      const position = await trackX(page);
      await expect.poll(() => trackX(page)).not.toBe(position);
      await expect(rail.locator(".project-mini-view:focus-within")).toHaveCount(
        0,
      );
      await expectPopupsMatchInteraction(page);
    });
  }

  test("preserves keyboard pause and the live reduced-motion fallback", async ({
    page,
  }) => {
    await openRail(page);
    await page.locator(".project-rail [data-project-trigger]").first().focus();
    await expectPopupsMatchInteraction(page);
    const position = await trackX(page);
    expect(await wheel(page, 120)).toEqual({ movement: 0, prevented: false });
    await page.waitForTimeout(150);
    expect(await trackX(page)).toBe(position);

    await page.locator(".project-rail [data-project-trigger]").first().blur();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".project-rail-track")).toHaveCSS(
      "transform",
      "none",
    );
    await expect(page.locator(".project-mini-view-info").first()).toHaveCSS(
      "transition-duration",
      "0s",
    );
    await expectPopupsMatchInteraction(page);
    expect(await wheel(page, 120)).toEqual({ movement: 0, prevented: false });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(page.locator(".project-rail-track")).not.toHaveCSS(
      "transform",
      "none",
    );
    await expect(page.locator(".project-mini-view-info").first()).toHaveCSS(
      "transition-duration",
      "0.28s",
    );
    expect((await wheel(page, -120)).movement).toBeCloseTo(120, 2);
  });

  test("does not capture gestures in the article's embedded browser example", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.route("https://**/*", (route) => route.abort());
    await page.goto("/write-ups/portfolio-design");
    await expect(page.locator(".project-rail")).toBeVisible();
    expect(await wheel(page, 120)).toEqual({ movement: 0, prevented: false });
  });
});

test("the portfolio design article preserves the embedded mobile accordion", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Mobile accordion only");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/write-ups/portfolio-design");
  await waitForProjectRail(page);
  await expect(page.locator(".project-rail")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Grailed Plus", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".project-rail-track")).toHaveCSS(
    "transform",
    "none",
  );
});

test("touch rail popups only open after a tap and dismiss outside the browser", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Touch presentation only");
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("https://**/*", (route) => route.abort());
  await page.goto("/#projects");
  await waitForProjectRail(page);
  await expect(page.locator(".project-rail")).toBeVisible();
  await expectPopupsMatchInteraction(page);

  const card = page.locator(".project-mini-view").first();
  const popup = card.locator(".project-mini-view-info");
  await card.locator("[data-project-trigger]").tap();
  await expect(popup).toHaveClass(/project-mini-view-info--visible/);
  await expect(page.locator(".project-focus-view")).toHaveCount(0);
  await expectPopupsMatchInteraction(page);

  await page.getByRole("heading", { name: "Dexter Young", exact: true }).tap();
  await expect(popup).not.toHaveClass(/project-mini-view-info--visible/);
  await expectPopupsMatchInteraction(page);

  await card.locator("[data-project-trigger]").tap();
  await popup.tap();
  await expect(page.locator(".project-focus-view")).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-project-motion");
  await page.goBack();
  await expect(page.locator(".project-rail")).toBeInViewport();
  await expect(page.locator("html")).not.toHaveAttribute("data-project-motion");
  await expect(popup).not.toHaveClass(/project-mini-view-info--visible/);
  await expectPopupsMatchInteraction(page);
  await expect(page.locator(".project-rail-track")).toHaveCSS(
    "transform",
    "none",
  );
});

test("rail pauses below the fold and resumes on entry", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop rail only");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1366, height: 540 });
  await page.goto("/");
  await waitForProjectGallery(page);
  const track = page.locator(".project-rail-track");
  await expect(track).not.toBeInViewport();
  const moved = () =>
    track.evaluate(async (element: HTMLElement) => {
      const start = element.style.transform;
      for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
      return start !== element.style.transform;
    });
  await expect.poll(moved).toBe(false);
  await track.scrollIntoViewIfNeeded();
  await expect.poll(moved).toBe(true);
});
