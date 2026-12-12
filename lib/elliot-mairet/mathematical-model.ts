import type { AnimationFrame, AnimationStage } from "@/lib/animation/timeline";

export type ColourVector = [number, number, number];
export type WeightedColour = {
  hex: string;
  oklab: number[];
  weight: number;
};
export type SamplePixel = {
  hex: string;
  rgb: number[];
  x: number;
  y: number;
  width: number;
  height: number;
};
export type ExamplePhoto = {
  filename: string;
  src: string;
  width: number;
  height: number;
  alt: string;
  palette: WeightedColour[];
  group: number;
};
export type PhotoPosition = {
  x: number;
  y: number;
  width: number;
  height: number;
};
export type ExtractionCandidate = {
  hex: string;
  oklab: number[];
  count: number;
};
export type ExtractionSelection = {
  hex: string;
  score: number;
  separation: number;
  coverage: number;
};
export type MathematicalExample = {
  snapshot: {
    date: string;
    sourceRevision: string;
    sourcesSha256: Record<string, string>;
    note: string;
  };
  extraction: {
    candidates: ExtractionCandidate[];
    selections: ExtractionSelection[];
    populations: number[];
    sampleCount: number;
    samples: { hex: string; oklab: number[]; group: number }[];
  };
  clustering: {
    photos: ExamplePhoto[];
    columns: number[][];
    positions: PhotoPosition[];
    groups: number[][];
    seed: number;
    accepted: number;
    rejected: number;
    comparisons: {
      candidate: number;
      distance: number;
      hueDistance: number;
      score: number;
      eligible: boolean;
    }[];
    area: number;
    areaCandidate: number;
    extendedArea: number;
    diagnostics: {
      disconnectedBlobs: number;
      columnSpread: number;
      blobCount: number;
    };
  };
};

export const VECTOR_STAGES: readonly AnimationStage[] = [
  { id: "sample", label: "Pixels", durationMs: 4500 },
  { id: "candidates", label: "MMCQ", durationMs: 4500 },
  { id: "space", label: "OKLab", durationMs: 4000 },
  { id: "select", label: "Select", durationMs: 7000 },
  { id: "assign", label: "Assign", durationMs: 5000 },
  { id: "palette", label: "Weight", durationMs: 4000 },
];
export const CLUSTER_STAGES: readonly AnimationStage[] = [
  { id: "palettes", label: "Palettes", durationMs: 5500 },
  { id: "compare", label: "Compare", durationMs: 6000 },
  { id: "group", label: "Group", durationMs: 5000 },
  { id: "area", label: "Area", durationMs: 4000 },
  { id: "place", label: "Place", durationMs: 5000 },
  { id: "finish", label: "Finish", durationMs: 4000 },
];
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const phaseProgress = (pose: number, phase: number) =>
  clamp(pose - phase);
export const phaseIndex = (pose: number, count: number) =>
  Math.max(0, Math.min(count - 1, Math.ceil(pose) - 1));

/** Settled stage selection and interrupted seeks use the shared player's clock. */
export function createWorkedRenderer(
  stages: readonly AnimationStage[],
  draw: (pose: number, time: number) => void,
) {
  let pose = stages.length;
  let from = pose;
  let transitionId: number | undefined;
  let selected: string | undefined;
  let previousTime: number | undefined;
  let cameraTime = 0;
  return (frame: AnimationFrame) => {
    if (frame.transition) {
      if (transitionId !== frame.transition.id) {
        transitionId = frame.transition.id;
        from = pose;
        selected =
          frame.transition.kind === "seek" ? frame.stage.id : undefined;
      }
      const destination = selected
        ? stages.findIndex((stage) => stage.id === selected) + 1
        : 0;
      pose = mix(from, destination, frame.transition.progress);
    } else {
      transitionId = undefined;
      if (selected !== frame.stage.id) selected = undefined;
      let elapsed = 0;
      pose = stages.length;
      if (selected) {
        pose = stages.findIndex((stage) => stage.id === selected) + 1;
      } else {
        for (let i = 0; i < stages.length; i++) {
          const stage = stages[i];
          if (frame.timeMs < elapsed + stage.durationMs) {
            const t = clamp(
              (frame.timeMs - elapsed) / (stage.durationMs * 0.8),
            );
            pose = i + t;
            break;
          }
          elapsed += stage.durationMs;
        }
      }
    }
    if (
      frame.playing &&
      !frame.reducedMotion &&
      !frame.transition &&
      previousTime !== undefined
    ) {
      cameraTime += Math.max(0, frame.timeMs - previousTime);
    }
    previousTime = frame.timeMs;
    draw(pose, cameraTime);
  };
}

/** The planner deliberately discounts lightness; extraction does not. */
export function swatchDistance(a: number[], b: number[], lightnessScale = 1) {
  return Math.hypot((a[0] - b[0]) * lightnessScale, a[1] - b[1], a[2] - b[2]);
}

export function paletteDistance(a: WeightedColour[], b: WeightedColour[]) {
  const nearest = (source: WeightedColour[], target: WeightedColour[]) =>
    source.reduce(
      (sum, colour) =>
        sum +
        colour.weight *
          Math.min(
            ...target.map((other) =>
              swatchDistance(colour.oklab, other.oklab, 0.45),
            ),
          ),
      0,
    );
  return (nearest(a, b) + nearest(b, a)) / 2;
}

export function contactSheetPosition(
  photo: ExamplePhoto,
  index: number,
): PhotoPosition {
  const width = Math.min(98, (76 * photo.width) / photo.height);
  return {
    x: 67 + (index % 3) * 133 - width / 2,
    y:
      50 +
      Math.floor(index / 3) * 112 -
      (width * photo.height) / photo.width / 2,
    width,
    height: (width * photo.height) / photo.width,
  };
}

export function interpolatePosition(
  a: PhotoPosition,
  b: PhotoPosition,
  t: number,
): PhotoPosition {
  return {
    x: mix(a.x, b.x, t),
    y: mix(a.y, b.y, t),
    width: mix(a.width, b.width, t),
    height: mix(a.height, b.height, t),
  };
}

/** Mathematical values move first; the newly calculated answer follows. */
export function equationTransfer(pose: number) {
  const step = Math.max(0, Math.ceil(pose) - 1);
  const progress = clamp(pose - step);
  return {
    step,
    carry: clamp(progress / 0.42),
    result: clamp((progress - 0.58) / 0.42),
  };
}
