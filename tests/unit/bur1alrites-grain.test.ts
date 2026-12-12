import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  followReveal,
  idleReveal,
  PULSE_DURATION_SECONDS,
  PULSE_EXPAND_SECONDS,
  PULSE_RETURN_SECONDS,
  PULSE_WOBBLE_SECONDS,
  pulseHardness,
  revealGeometry,
  revealPulse,
} from "../../app/write-ups/bur1alrites/_components/grain-model";

describe("grain reveal geometry", () => {
  it("keeps a wandering idle clearing inside the image", () => {
    for (let seconds = 0; seconds < 600; seconds += 0.25) {
      const point = idleReveal(seconds);
      expect(point.x).toBeGreaterThanOrEqual(0.18);
      expect(point.x).toBeLessThanOrEqual(0.82);
      expect(point.y).toBeGreaterThanOrEqual(0.22);
      expect(point.y).toBeLessThanOrEqual(0.78);
    }
    expect(idleReveal(0)).not.toEqual(idleReveal(5));
  });

  it("uses CSS-pixel geometry so the reveal stays circular at every aspect ratio", () => {
    expect(revealGeometry(672, 378, { x: 0.25, y: 0.5 })).toEqual({
      x: 168,
      y: 189,
      radius: 64,
    });
    const mobile = revealGeometry(288, 162, { x: 0.5, y: 0.5 });
    expect(mobile.x).toBe(144);
    expect(mobile.y).toBe(81);
    expect(mobile.radius).toBeCloseTo(38.88);
  });

  it("hands control back without snapping or frame-rate-dependent easing", () => {
    const start = { x: 0.1, y: 0.2 };
    const target = { x: 0.8, y: 0.7 };
    expect(followReveal(start, target, 0)).toEqual(start);
    const first = followReveal(start, target, 1 / 60);
    expect(first.x).toBeGreaterThan(start.x);
    expect(first.x).toBeLessThan(target.x);
    const twice = followReveal(first, target, 1 / 60);
    const once = followReveal(start, target, 1 / 30);
    expect(twice.x).toBeCloseTo(once.x, 10);
    expect(twice.y).toBeCloseTo(once.y, 10);
  });

  it("expands with a bounded overshoot and settling wobble", () => {
    expect(revealPulse(Infinity)).toBe(1);
    expect(revealPulse(0)).toBe(1);
    const scales = Array.from({ length: 66 }, (_, i) =>
      revealPulse(PULSE_EXPAND_SECONDS + (i / 65) * PULSE_WOBBLE_SECONDS),
    );
    expect(Math.max(...scales)).toBeGreaterThan(2.5);
    expect(Math.max(...scales)).toBeLessThan(2.7);
    expect(
      revealPulse(PULSE_EXPAND_SECONDS + PULSE_WOBBLE_SECONDS * 0.75),
    ).toBeLessThan(2.4);
    expect(PULSE_EXPAND_SECONDS).toBe(0.2);
    expect(PULSE_WOBBLE_SECONDS).toBe(0.04);
    expect(revealPulse(PULSE_EXPAND_SECONDS)).toBe(2.4);
    expect(revealPulse(0, 1.8)).toBe(1.8);
  });

  it("eases in monotonically back to normal over exactly 1.7 seconds", () => {
    expect(PULSE_RETURN_SECONDS).toBe(1.7);
    const start = PULSE_EXPAND_SECONDS + PULSE_WOBBLE_SECONDS;
    const step = PULSE_RETURN_SECONDS / 6;
    expect(revealPulse(start + step)).toBeGreaterThan(
      revealPulse(start + step * 2),
    );
    const earlyChange = revealPulse(start) - revealPulse(start + step);
    const lateChange =
      revealPulse(start + step * 5) - revealPulse(PULSE_DURATION_SECONDS);
    expect(lateChange).toBeGreaterThan(earlyChange);
    expect(revealPulse(PULSE_DURATION_SECONDS)).toBe(1);
    expect(revealPulse(PULSE_DURATION_SECONDS + 10)).toBe(1);
  });

  it("replaces bouncing with a temporary, static enlargement for reduced motion", () => {
    expect(revealPulse(0, 1, true)).toBe(2.4);
    expect(revealPulse(1.5, 1, true)).toBe(2.4);
    expect(revealPulse(PULSE_RETURN_SECONDS, 1, true)).toBe(1);
  });

  it("hardens the soft brush with an ease-out and a bounded settling ripple", () => {
    expect(pulseHardness(Infinity)).toBe(0);
    expect(pulseHardness(0)).toBe(0);
    expect(pulseHardness(PULSE_EXPAND_SECONDS / 4)).toBeGreaterThan(0.5);
    expect(pulseHardness(PULSE_EXPAND_SECONDS)).toBe(1);
    expect(
      pulseHardness(PULSE_EXPAND_SECONDS + PULSE_WOBBLE_SECONDS / 2),
    ).toBeLessThan(1);
    expect(pulseHardness(PULSE_EXPAND_SECONDS + PULSE_WOBBLE_SECONDS)).toBe(1);
    for (let t = 0; t < PULSE_DURATION_SECONDS; t += 0.01) {
      expect(pulseHardness(t)).toBeGreaterThanOrEqual(0);
      expect(pulseHardness(t)).toBeLessThanOrEqual(1);
    }
    expect(pulseHardness(0, 0.6)).toBe(0.6);
    expect(pulseHardness(PULSE_DURATION_SECONDS)).toBe(0);
    expect(pulseHardness(0, 0, true)).toBe(1);
    expect(pulseHardness(PULSE_RETURN_SECONDS, 0, true)).toBe(0);
  });

  it("places only the new demo beneath the grain explanation", async () => {
    const article = await readFile(
      new URL("../../app/write-ups/bur1alrites/write-up.mdx", import.meta.url),
      "utf8",
    );
    expect(article.match(/<GrainDemo \/>/g)).toHaveLength(1);
    expect(article.indexOf("<GrainDemo />")).toBeGreaterThan(
      article.indexOf("The supplied footage was heavily compressed."),
    );
    expect(article.indexOf("<GrainDemo />")).toBeLessThan(
      article.indexOf('src="/projects/bur1alrites/write-up/projector.webp"'),
    );
  });
});
