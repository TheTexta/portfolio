import { clamp, getPhotoGraphLinkValue } from "@/lib/photo-graph/force-graph";
import type { PhotoGraphLink, PhotoGraphNode } from "./types";

// Keep the boundary between full ink and the tail within one short segment.
export const LINK_STOPS = 33;
// Keep ordinary pulses and releases smooth. A jump of more than half the
// link's normal opacity marks the moving cut, including on interrupted pulls.
export const LINK_CUT = 0.5;
export const fullLink = new Float32Array(LINK_STOPS).fill(1);
export const PULL_MS = 280;
export const RELEASE_MS = 200;
const STAGGER_MS = 96;
const CROSSING_MS = 132;
const SWEEP_END = STAGGER_MS + CROSSING_MS;
const RETURN_TRAVEL_MS = 152;
const TAIL = 0.03;
const DIM = 0.12;

type LinkTiming = {
  selected: boolean;
  delays: Float32Array;
  arrivals?: Float32Array;
};

function id(node: string | PhotoGraphNode) {
  return typeof node === "string" ? node : node.id;
}

// Measure hops through visible links, independent of stored direction or
// camera position. Every branch participates, even when paths join or split.
export function linkWave(
  links: PhotoGraphLink[],
  focus: string,
  read?: (link: PhotoGraphLink) => Float32Array,
) {
  const neighbours = new Map<string, string[]>();
  const visible = links.filter((link) => getPhotoGraphLinkValue(link) > 0);
  for (const link of visible) {
    const a = id(link.source);
    const b = id(link.target);
    if (!neighbours.has(a)) neighbours.set(a, []);
    if (!neighbours.has(b)) neighbours.set(b, []);
    neighbours.get(a)!.push(b);
    neighbours.get(b)!.push(a);
  }
  const hops = new Map([[focus, 0]]);
  let outerDepth = 1;
  for (const [node, distance] of hops) {
    for (const next of neighbours.get(node) ?? []) {
      if (!hops.has(next)) hops.set(next, distance + 1);
      outerDepth = Math.max(outerDepth, Math.min(distance, hops.get(next)!));
    }
  }

  const wave = new Map<PhotoGraphLink, LinkTiming>();
  for (const link of visible) {
    const a = hops.get(id(link.source));
    const b = hops.get(id(link.target));
    const selected = a === 0 || b === 0;
    const delays = new Float32Array(LINK_STOPS);
    // Disconnected links recede with the outermost links. On a tie the
    // midpoint is furthest away, so the wave splits towards both ends.
    if (a !== undefined && b !== undefined) {
      // Stagger the hops, not the individual pixels. Even on a deep graph
      // each line gets enough time for the cut to visibly cross its length.
      const depth = Math.min(a, b);
      const start =
        (STAGGER_MS * (outerDepth - depth)) / Math.max(1, outerDepth - 1);
      for (let i = 0; i < LINK_STOPS; i++) {
        const u = i / (LINK_STOPS - 1);
        const inward = a === b ? Math.abs(2 * u - 1) : a > b ? u : 1 - u;
        delays[i] = selected ? 120 + inward * 52 : start + CROSSING_MS * inward;
      }
    }
    wave.set(link, { selected, delays });
  }
  if (read) redirect(wave, hops, focus, read);
  return wave;
}

// Carry the existing bright regions down the shortest paths to the new photo.
// Distances include fractions of a link: turning around halfway through a
// crossing must pick up at the moving edge, not at the previous photo.
function redirect(
  wave: Map<PhotoGraphLink, LinkTiming>,
  hops: Map<string, number>,
  focus: string,
  read: (link: PhotoGraphLink) => Float32Array,
) {
  const fronts = new Map<string, number>();
  const distance = (node: string) => fronts.get(node) ?? Infinity;
  const last = LINK_STOPS - 1;
  let furthest = 0;
  let hasDim = false;
  const paths = [];
  for (const [link, timing] of wave) {
    const a = id(link.source);
    const b = id(link.target);
    const da = hops.get(a);
    const db = hops.get(b);
    if (da === undefined || db === undefined) continue;
    const stops = read(link);
    for (let i = 0; i <= last; i++) {
      if (stops[i] < LINK_CUT) {
        hasDim = true;
        continue;
      }
      const u = i / last;
      if (da <= db) fronts.set(a, Math.min(distance(a), u));
      if (db <= da) fronts.set(b, Math.min(distance(b), 1 - u));
      furthest = Math.max(furthest, Math.min(da + u, db + 1 - u));
    }
    paths.push({ timing, a, b, da, db, stops });
  }
  if (!hasDim || !furthest) return;

  // A single far-to-near pass propagates arrivals through dim bridges.
  // Never light a side branch just because it shares the same hop count.
  paths.sort((x, y) => Math.max(y.da, y.db) - Math.max(x.da, x.db));
  for (const { a, b, da, db } of paths) {
    if (da < db) fronts.set(a, Math.min(distance(a), distance(b) + 1));
    if (db < da) fronts.set(b, Math.min(distance(b), distance(a) + 1));
  }
  const step = 168 / Math.max(1, furthest);
  for (const { timing, a, b, da, db, stops } of paths) {
    const arrivals = new Float32Array(LINK_STOPS).fill(Infinity);
    timing.arrivals = arrivals;
    const reversed = da < db;
    let travel = da === db ? Infinity : distance(reversed ? b : a);
    for (let j = 0; j <= last; j++) {
      const i = reversed ? last - j : j;
      const u = i / last;
      const depth = Math.min(da + u, db + 1 - u);
      if (stops[i] >= LINK_CUT) travel = 0;
      if (timing.selected) {
        // Remaining spokes fan out only once the front reaches the new photo.
        arrivals[i] = Math.min(
          travel * step,
          distance(focus) * step + depth * 52,
        );
      } else if (da !== db && Number.isFinite(travel)) {
        arrivals[i] = travel * step;
      }
      timing.delays[i] = SWEEP_END * Math.max(0, 1 - depth / furthest);
      travel += 1 / last;
    }
  }
}

function smooth(value: number) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function pulse(value: number) {
  return value > 0 && value < 1 ? Math.sin(Math.PI * value) ** 2 : 0;
}

// Sample from the interrupted frame, never from an assumed resting opacity.
// The edge travels, but the opacity ahead of it holds until it passes.
export function sampleLink(
  { selected, delays, arrivals }: LinkTiming,
  from: Float32Array,
  stops: Float32Array,
  ms: number,
  releaseAt: number | null,
) {
  const tail =
    TAIL + (DIM - TAIL) * smooth((ms - SWEEP_END) / (PULL_MS - SWEEP_END));
  for (let i = 0; i < stops.length; i++) {
    const start = from[i];
    const time = ms - delays[i];
    if (releaseAt !== null) {
      // Reverse only the part of the wave that has already travelled.
      const delay = selected
        ? 0
        : (Math.max(0, Math.min(SWEEP_END, releaseAt) - delays[i]) *
            RETURN_TRAVEL_MS) /
          SWEEP_END;
      stops[i] =
        start +
        (1 - start) * smooth((ms - delay) / (RELEASE_MS - RETURN_TRAVEL_MS));
    } else if (arrivals) {
      const elapsed = ms - arrivals[i];
      const carried = start + (1 - start) * smooth(elapsed / 32);
      if (selected) {
        stops[i] = carried + 0.35 * pulse(elapsed / 60);
      } else if (start < LINK_CUT && !Number.isFinite(arrivals[i])) {
        stops[i] = start + (DIM - start) * smooth(ms / PULL_MS);
      } else {
        stops[i] = time > 0 ? tail : carried;
      }
    } else if (selected) {
      stops[i] =
        start + (1 - start) * smooth(ms / 90) + 0.35 * pulse(time / 108);
    } else {
      stops[i] = time > 0 ? tail : start;
    }
  }
}
