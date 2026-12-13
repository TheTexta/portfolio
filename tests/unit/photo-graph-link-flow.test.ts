import { describe, expect, it } from "vitest";
import {
  fullLink,
  linkWave,
  PULL_MS,
  RELEASE_MS,
  sampleLink,
} from "@/app/components/projects/photo-graph/link-flow";

// Two branches, opposite edge order, a cross-link and a disconnected pair.
const edges = ["ab", "bc", "cd", "ea", "fe", "gf", "be", "xy"].map(
  ([source, target]) => ({ source, target, value: 0.8, baseValue: 0.8 }),
);
const wave = linkWave(edges, "a");
const [selected, inner, outer, , , opposite, bridge, isolated] = edges;

function frame(
  edge: (typeof edges)[number],
  ms: number,
  from = fullLink,
  releaseAt: number | null = null,
  timings = wave,
) {
  const result = from.slice();
  sampleLink(timings.get(edge)!, from, result, ms, releaseAt);
  return result;
}

describe("Photo Graph link flow", () => {
  it("pulls both branches inward before the selected link gains opacity", () => {
    const early = frame(outer, 48);
    expect(early[0]).toBe(1);
    expect(early.at(-1)!).toBeCloseTo(0.03);
    expect(new Set(early).size).toBe(2);
    expect(frame(outer, 96).filter((v) => v === 1).length).toBeLessThan(
      early.filter((v) => v === 1).length,
    );
    expect(frame(opposite, 48)).toEqual(early.reverse());
    expect(frame(inner, 48)[0]).toBe(1);
    expect(frame(selected, 48)).toEqual(fullLink);
    expect(frame(selected, 174).at(-1)!).toBeGreaterThan(1);
    expect(frame(selected, 226)[0]).toBeGreaterThan(1);
    expect(frame(selected, PULL_MS)).toEqual(fullLink);
    expect(frame(outer, PULL_MS)).toEqual(fullLink.slice().fill(0.12));
  });

  it("splits a tied link towards both ends and dims disconnected links evenly", () => {
    const tied = frame(bridge, 120);
    expect(tied[0]).toEqual(tied.at(-1));
    expect(tied[Math.floor(tied.length / 2)]).toBeLessThan(tied[0]);
    expect(frame(isolated, PULL_MS)).toEqual(fullLink.slice().fill(0.12));
  });

  it("reverses outwards on release and redirects a partial sweep without a jump", () => {
    const dim = frame(outer, PULL_MS);
    const returning = frame(inner, 48, dim, PULL_MS);
    expect(returning[0]).toBeGreaterThan(returning.at(-1)!);
    expect(frame(outer, 48, dim, PULL_MS)).toEqual(dim);
    expect(frame(outer, RELEASE_MS, dim, PULL_MS)).toEqual(fullLink);
    const midway = frame(outer, 48);
    const retargeted = linkWave(edges, "d");
    expect(frame(outer, 0, midway, null, retargeted)).toEqual(midway);
    expect(frame(outer, PULL_MS, midway, null, retargeted)).toEqual(fullLink);
  });

  it("carries opacity from the lit links through dim bridges before lighting the destination", () => {
    const dim = fullLink.slice().fill(0.12);
    const next = linkWave(edges, "d", (link) =>
      link === selected ? fullLink : dim,
    );
    const crossing = frame(inner, 32, dim, null, next);
    expect(crossing[0]).toBe(1);
    expect(crossing.at(-1)).toBeCloseTo(0.12);
    expect(frame(outer, 32, dim, null, next)).toEqual(dim);
    expect(frame(bridge, 64, dim, null, next)).toEqual(dim);
    expect(frame(selected, 48, fullLink, null, next)[0]).toBeCloseTo(0.03);
    const arrival = frame(outer, 90, dim, null, next);
    expect(arrival[0]).toBeGreaterThan(1);
    expect(arrival.at(-1)).toBeCloseTo(0.12);
    expect(frame(outer, PULL_MS, dim, null, next)).toEqual(fullLink);
    expect(frame(inner, PULL_MS, dim, null, next)).toEqual(dim);
  });

  it("redirects from a moving front inside a link, in either direction", () => {
    const dim = fullLink.slice().fill(0.12);
    const partial = dim.slice();
    partial.fill(1, 13, 20);
    for (const focus of ["a", "d"]) {
      const next = linkWave(edges, focus, (link) =>
        link === inner ? partial : dim,
      );
      expect(frame(inner, 0, partial, null, next)).toEqual(partial);
      const early = frame(inner, 30, partial, null, next);
      if (focus === "a") early.reverse();
      expect(early[11]).toBeCloseTo(0.12);
      expect(early[20]).toBeGreaterThan(0.6);
      expect(early.at(-1)).toBeCloseTo(0.12);
    }
  });
});
