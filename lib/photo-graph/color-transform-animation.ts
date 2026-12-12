import type { AnimationFrame, AnimationStage } from "@/lib/animation/timeline";
import { rgbToLab } from "./feature-extraction";
import { traceDeltaE2000 } from "./similarity-models";

type Triple = [number, number, number];
export const COLOR_TRANSFORM_STAGES: readonly AnimationStage[] = [
  { id: "average", label: "Average", durationMs: 3500 },
  { id: "rgb", label: "RGB", durationMs: 2200 },
  { id: "lab", label: "Lab", durationMs: 3200 },
  { id: "adjust", label: "Adjust", durationMs: 3600 },
  { id: "distance", label: "Difference", durationMs: 3500 },
];
export const COLOR_TRANSFORM_DURATION = 16000;

export function colorTransformExample(rgb: Triple, candidateLab: Triple) {
  const lab = rgbToLab(rgb);
  const trace = traceDeltaE2000(lab, candidateLab);
  return {
    rgb,
    lab,
    candidateLab,
    trace,
    rgbExtent: Math.max(25, Math.ceil(Math.max(...rgb) / 25) * 25),
    labExtent: Math.max(
      20,
      Math.ceil(
        Math.max(
          ...lab.map(Math.abs),
          ...candidateLab.map(Math.abs),
          Math.abs(trace.adjustedA1),
          Math.abs(trace.adjustedA2),
        ) / 20,
      ) * 20,
    ),
    adjusted: [lab[0], trace.adjustedChroma1, trace.hue1] as Triple,
  };
}
export type ColorTransformExample = ReturnType<typeof colorTransformExample>;
export type ColorTransformPose = {
  average: number;
  rgb: number;
  lab: number;
  adjust: number;
  distance: number;
};
export const mix = (a: number, b: number, t: number) =>
  t === 1 ? b : t === 0 ? a : a + (b - a) * t;
const ease = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;
export function colorTransformPoseAt(time: number): ColorTransformPose {
  return {
    average: ease(time / 2700),
    rgb: ease((time - 3500) / 1400),
    lab: ease((time - 5700) / 1900),
    adjust: ease((time - 8900) / 2100),
    distance: ease((time - 12500) / 1700),
  };
}
const anchors: Record<string, ColorTransformPose> = {
  average: { average: 1, rgb: 0, lab: 0, adjust: 0, distance: 0 },
  rgb: { average: 1, rgb: 1, lab: 0, adjust: 0, distance: 0 },
  lab: { average: 1, rgb: 1, lab: 1, adjust: 0, distance: 0 },
  adjust: { average: 1, rgb: 1, lab: 1, adjust: 1, distance: 0 },
  distance: { average: 1, rgb: 1, lab: 1, adjust: 1, distance: 1 },
};

/** A continuous path lets the same result travel forwards or backwards during
 * seeks. The last stage carries scaled differences into the scalar equation. */
export function colorEquationJourney(pose: ColorTransformPose) {
  const phase = Math.min(
    5,
    pose.average + pose.rgb + pose.lab + pose.adjust + pose.distance,
  );
  const step = Math.min(4, Math.floor(phase));
  const progress = phase - step;
  return step === 4 && progress >= 0.6
    ? { step: 5, progress: (progress - 0.6) / 0.4 }
    : { step, progress: step === 4 ? progress / 0.6 : progress };
}

/** Like Elliot's adapter, seek from the actual pose, then hold the settled stage.
 * The shared player remains the only clock, including interrupted seeks/reset. */
export function createColorTransformRenderer(
  draw: (pose: ColorTransformPose, rotation: number) => void,
) {
  let pose = colorTransformPoseAt(COLOR_TRANSFORM_DURATION);
  let from = pose;
  let transitionId: number | null = null;
  let selected: string | null = null;
  let rotation = 0;
  let fromRotation = 0;
  let resetCycleStart = 0;
  // One orbit per 96 seconds. The loop return advances rather than rewinds it.
  const rotationRate = (2 * Math.PI) / 96000;
  return (frame: AnimationFrame) => {
    const cycleStart = frame.cycle * (COLOR_TRANSFORM_DURATION + 450);
    const transition = frame.transition;
    if (transition) {
      if (transition.id !== transitionId) {
        transitionId = transition.id;
        from = { ...pose };
        fromRotation = rotation;
        resetCycleStart = cycleStart;
        selected = transition.kind === "seek" ? frame.stage.id : null;
      }
      const target = selected
        ? anchors[selected]
        : colorTransformPoseAt(transition.toTimeMs);
      pose = { ...from };
      for (const key of Object.keys(pose) as (keyof ColorTransformPose)[])
        pose[key] = mix(from[key], target[key], transition.progress);
      rotation =
        transition.kind === "reset"
          ? (resetCycleStart +
              COLOR_TRANSFORM_DURATION +
              transition.progress * 450) *
            rotationRate
          : mix(
              fromRotation,
              (cycleStart + transition.toTimeMs) * rotationRate,
              transition.progress,
            );
    } else {
      transitionId = null;
      if (selected !== frame.stage.id) selected = null;
      pose = selected
        ? { ...anchors[selected] }
        : colorTransformPoseAt(frame.timeMs);
      rotation = (cycleStart + frame.timeMs) * rotationRate;
    }
    draw(pose, frame.reducedMotion ? 0 : rotation);
  };
}

type Cell = {
  x: number;
  y: number;
  width: number;
  height: number;
  sums: Triple;
  weight: number;
  rgb: Triple;
};
export type AveragingLevel = { columns: number; cells: Cell[] };

/** Aggregate sums, not the unweighted mean of block means: clipped edge blocks
 * and transparent pixels must contribute their actual population/opacity. */
export function imageAveragingLevels(
  data: ArrayLike<number>,
  width: number,
  height: number,
): AveragingLevel[] {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    data.length !== width * height * 4
  )
    throw new Error("Averaging requires a complete RGBA raster.");
  const levels: AveragingLevel[] = [];
  const stride = 16;
  let columns = Math.ceil(width / stride);
  let rows = Math.ceil(height / stride);
  let cells: Cell[] = [];
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const sums: Triple = [0, 0, 0];
      let weight = 0;
      const right = Math.min(width, x + stride);
      const bottom = Math.min(height, y + stride);
      for (let py = y; py < bottom; py++) {
        for (let px = x; px < right; px++) {
          const i = (py * width + px) * 4;
          const alpha = data[i + 3] / 255;
          weight += alpha;
          for (let channel = 0; channel < 3; channel++)
            sums[channel] += data[i + channel] * alpha;
        }
      }
      cells.push({
        x,
        y,
        width: right - x,
        height: bottom - y,
        sums,
        weight,
        rgb: sums.map((sum) => sum / (weight || 1)) as Triple,
      });
    }
  }
  levels.push({ columns, cells });
  while (columns > 1 || rows > 1) {
    const parents: Cell[] = [];
    for (let y = 0; y < rows; y += 2) {
      for (let x = 0; x < columns; x += 2) {
        const children = [cells[y * columns + x]];
        if (x + 1 < columns) children.push(cells[y * columns + x + 1]);
        if (y + 1 < rows) {
          children.push(cells[(y + 1) * columns + x]);
          if (x + 1 < columns) children.push(cells[(y + 1) * columns + x + 1]);
        }
        const first = children[0];
        const last = children.at(-1)!;
        const sums: Triple = [0, 0, 0];
        let weight = 0;
        for (const child of children) {
          weight += child.weight;
          for (let channel = 0; channel < 3; channel++)
            sums[channel] += child.sums[channel];
        }
        parents.push({
          x: first.x,
          y: first.y,
          width: last.x + last.width - first.x,
          height: last.y + last.height - first.y,
          sums,
          weight,
          rgb: sums.map((sum) => sum / (weight || 1)) as Triple,
        });
      }
    }
    columns = Math.ceil(columns / 2);
    rows = Math.ceil(rows / 2);
    cells = parents;
    levels.push({ columns, cells });
  }
  return levels;
}

/** Coordinates only: manim-web owns projection, camera, arrows and glyphs. */
export function colorTransformCoordinates(
  model: ColorTransformExample,
  pose: ColorTransformPose,
) {
  const { rgb, lab, trace, candidateLab } = model;
  const position: Triple = [
    mix(
      rgb[0] / model.rgbExtent,
      mix(lab[1], trace.adjustedA1, pose.adjust) / model.labExtent,
      pose.lab,
    ),
    mix(rgb[1] / model.rgbExtent, lab[2] / model.labExtent, pose.lab),
    mix(rgb[2] / model.rgbExtent, lab[0] / model.labExtent, pose.lab),
  ];
  const candidate: Triple = [
    trace.adjustedA2 / model.labExtent,
    candidateLab[2] / model.labExtent,
    candidateLab[0] / model.labExtent,
  ];
  return {
    position,
    candidatePosition: candidate,
    values: rgb.map((n, i) =>
      mix(
        mix(mix(n, lab[i], pose.lab), model.adjusted[i], pose.adjust),
        [trace.normalizedL, trace.normalizedChroma, trace.normalizedHue][i],
        pose.distance,
      ),
    ) as Triple,
  };
}

/** The carried item is always the PREVIOUS result, never the new output. */
export function colorEquationTransfer(pose: ColorTransformPose) {
  const journey = colorEquationJourney(pose);
  const carry = Math.min(1, journey.progress / 0.4);
  const result =
    journey.progress >= 1
      ? 1
      : journey.step === 1
        ? Number(carry === 1)
        : Math.max(0, Math.min(1, (journey.progress - 0.55) / 0.45));
  return { ...journey, carry, result };
}

export function colorResultPose(pose: ColorTransformPose): ColorTransformPose {
  const calculate = (progress: number) =>
    Math.max(0, Math.min(1, (progress - 0.4) / 0.6));
  return {
    average: pose.average,
    rgb: calculate(pose.rgb),
    lab: calculate(pose.lab),
    adjust: calculate(pose.adjust),
    distance: calculate(Math.min(1, pose.distance / 0.6)),
  };
}
