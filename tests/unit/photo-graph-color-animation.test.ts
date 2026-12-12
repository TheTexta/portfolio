import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { AnimationFrame } from "@/lib/animation/timeline";
import { createAnimationTimeline } from "@/lib/animation/timeline";
import {
  COLOR_TRANSFORM_DURATION,
  COLOR_TRANSFORM_STAGES,
  colorTransformExample,
  colorEquationJourney,
  colorEquationTransfer,
  colorResultPose,
  colorTransformCoordinates,
  colorTransformPoseAt,
  createColorTransformRenderer,
  imageAveragingLevels,
  type ColorTransformPose,
} from "@/lib/photo-graph/color-transform-animation";
import { measureMeanRgb } from "@/lib/photo-graph/mean-rgb";
import { traceDeltaE2000 } from "@/lib/photo-graph/similarity-models";
import fixture from "@/public/projects/photo-graph/worked-example/fixture.json";
import { createColorTransformMath } from "@/app/write-ups/photo-graph/_components/color-transform-math";

type Triple = [number, number, number];
const photograph = fixture.nodes.find((photo) => photo.id === "112")!;
const candidate = fixture.nodes.find((photo) => photo.id === "27")!;
const model = colorTransformExample(
  photograph.rgb as Triple,
  candidate.lab as Triple,
);
const frame = (
  index: number,
  transition: AnimationFrame["transition"] = null,
): AnimationFrame => ({
  timeMs: COLOR_TRANSFORM_STAGES.slice(0, index).reduce(
    (sum, stage) => sum + stage.durationMs,
    0,
  ),
  durationMs: COLOR_TRANSFORM_DURATION,
  stage: COLOR_TRANSFORM_STAGES[index],
  stageProgress: 0,
  progress: 0,
  playing: false,
  seeking: !!transition,
  reducedMotion: false,
  cycle: 0,
  transition,
});

describe("Photo Graph colour transformation illustration", () => {
  it("typesets every equation, substitution and symbol as strict LaTeX with MathML", () => {
    const math = createColorTransformMath(
      model,
      photograph.analysis.sums,
      photograph.analysis.weightSum,
    );
    const formulas = [
      ...math.results,
      ...math.prefixes,
      ...math.suffixes,
      ...math.substitutions.flat(),
      ...Object.values(math.symbols).flat(),
      math.conversion,
      math.g,
      math.chroma,
      math.hue,
      ...math.interaction,
      math.score,
    ];
    for (const formula of formulas) {
      expect(formula.html).toContain("<math");
      expect(formula.html).toContain('encoding="application/x-tex"');
      expect(formula.html).not.toContain("katex-error");
      expect(formula.tex).not.toMatch(/[√²′₀]/);
    }
    expect(math.substitutions[3][1].tex).toBe(
      String.raw`C'=\sqrt{(a')^2+(b^*)^2}`,
    );
    expect(math.substitutions[3][2].tex).toContain(
      String.raw`\operatorname{atan2}`,
    );
    expect(math.substitutions[3][2].tex).toContain(
      String.raw`\bmod 360^{\circ}`,
    );
    expect(
      math.substitutions[4].every((formula) =>
        formula.tex.includes(String.raw`\frac`),
      ),
    ).toBe(true);
    expect(math.score.tex).toBe(String.raw`\Delta E_{00}=15.467`);
  });

  it("uses the frozen RGB → D65 Lab conversion and unchanged production pair score", () => {
    expect(model.lab).toEqual(photograph.lab);
    expect(model.trace.distance).toBeCloseTo(15.466751538016895, 12);
    expect(model.trace.distance).toBe(
      traceDeltaE2000(photograph.lab as Triple, candidate.lab as Triple)
        .distance,
    );
    expect(model.trace.adjustedA1).toBe((1 + model.trace.g) * model.lab[1]);
    expect(model.adjusted).toEqual([
      model.lab[0],
      Math.hypot(model.trace.adjustedA1, model.lab[2]),
      model.trace.hue1,
    ]);
  });

  it("retains the actual small pair adjustment rather than exaggerating it", () => {
    expect(model.trace.g).toBeCloseTo(0.0020870374300200334, 15);
    const other = colorTransformExample(photograph.rgb as Triple, [50, 0, 0]);
    expect(other.trace.g).not.toBe(model.trace.g);
    expect(other.adjusted).not.toEqual(model.adjusted);
    expect(other.lab).toEqual(model.lab);
  });

  it("reduces the complete lossless raster to the exact recorded mean", async () => {
    const png = await readFile(
      new URL(`../../public${photograph.analysis.src}`, import.meta.url),
    );
    expect(createHash("sha256").update(png).digest("hex")).toBe(
      photograph.analysis.pngSha256,
    );
    const { data, info } = await sharp(png)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(createHash("sha256").update(data).digest("hex")).toBe(
      photograph.analysis.rgbaSha256,
    );
    const levels = imageAveragingLevels(data, info.width, info.height);
    const [mean] = levels.at(-1)!.cells;
    expect(levels.at(-1)!.cells).toHaveLength(1);
    expect(mean.rgb).toEqual(photograph.rgb);
    expect(mean.weight).toBe(photograph.analysis.weightSum);
    for (const level of levels) {
      expect(
        level.cells.reduce((sum, cell) => sum + cell.width * cell.height, 0),
      ).toBe(info.width * info.height);
      expect(level.cells.reduce((sum, cell) => sum + cell.weight, 0)).toBe(
        mean.weight,
      );
    }
  });

  it("weights clipped edge blocks and opacity rather than averaging block means", () => {
    const width = 35;
    const height = 19;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba.set([i % 251, i % 137, i % 73, i % 3 ? 255 : 0], i);
    }
    const mean = imageAveragingLevels(rgba, width, height).at(-1)!.cells[0];
    expect(mean.rgb).toEqual(measureMeanRgb({ data: rgba }).rgb);
    expect([mean.width, mean.height]).toEqual([width, height]);
    expect(
      imageAveragingLevels(new Uint8Array(4), 1, 1)[0].cells[0].rgb,
    ).toEqual([0, 0, 0]);
    expect(() => imageAveragingLevels(rgba, 0, height)).toThrow();
  });

  it("plots adjusted Cartesian coordinates, with cylindrical radius/hue separately", () => {
    const pose = colorTransformPoseAt(12500);
    const geometry = colorTransformCoordinates(model, pose);
    expect(geometry.position).toEqual([
      model.trace.adjustedA1 / model.labExtent,
      model.lab[2] / model.labExtent,
      model.lab[0] / model.labExtent,
    ]);
    expect(geometry.values).toEqual(model.adjusted);
    expect(
      colorTransformCoordinates(
        model,
        colorTransformPoseAt(COLOR_TRANSFORM_DURATION),
      ).values,
    ).toEqual([
      model.trace.normalizedL,
      model.trace.normalizedChroma,
      model.trace.normalizedHue,
    ]);
  });

  it("has five bounded stages whose duration matches the shared player", () => {
    expect(
      COLOR_TRANSFORM_STAGES.reduce((sum, stage) => sum + stage.durationMs, 0),
    ).toBe(COLOR_TRANSFORM_DURATION);
    for (const time of [-1, 0, 5000, COLOR_TRANSFORM_DURATION, 999999])
      expect(
        Object.values(colorTransformPoseAt(time)).every(
          (value) => value >= 0 && value <= 1,
        ),
      ).toBe(true);
  });

  it("fits the pair to labelled scales and carries results along a continuous calculation", () => {
    expect(model.rgbExtent).toBe(150);
    expect(model.labExtent).toBe(60);
    expect(Math.max(...model.rgb)).toBeLessThan(model.rgbExtent);
    expect(
      Math.max(...model.lab.map(Math.abs), ...model.candidateLab.map(Math.abs)),
    ).toBeLessThan(model.labExtent);
    expect(model.lab).toEqual(photograph.lab);
    expect(colorEquationJourney(colorTransformPoseAt(0))).toEqual({
      step: 0,
      progress: 0,
    });
    expect(
      colorEquationJourney(colorTransformPoseAt(COLOR_TRANSFORM_DURATION)),
    ).toEqual({ step: 5, progress: 1 });
    for (let time = 0; time < COLOR_TRANSFORM_DURATION; time += 50) {
      const journey = colorEquationJourney(colorTransformPoseAt(time));
      expect(journey.step).toBeGreaterThanOrEqual(0);
      expect(journey.step).toBeLessThanOrEqual(5);
      expect(journey.progress).toBeGreaterThanOrEqual(0);
      expect(journey.progress).toBeLessThanOrEqual(1);
    }
  });

  it("carries the previous output only into the next input, then fades in the new result", () => {
    const pose = { average: 1, rgb: 1, lab: 0.25, adjust: 0, distance: 0 };
    expect(colorEquationTransfer(pose)).toMatchObject({
      step: 2,
      carry: 0.625,
      result: 0,
    });
    expect(colorResultPose(pose).lab).toBe(0);
    expect(colorEquationTransfer({ ...pose, lab: 0.5 })).toMatchObject({
      carry: 1,
      result: 0,
    });
    const calculated = colorEquationTransfer({ ...pose, lab: 0.8 });
    expect(calculated.carry).toBe(1);
    expect(calculated.result).toBeGreaterThan(0);
    expect(calculated.result).toBeLessThan(1);
  });

  it("orbits through holds and loop returns, but not under reduced motion", () => {
    let rotation = 0;
    const render = createColorTransformRenderer((_, angle) => {
      rotation = angle;
    });
    render({ ...frame(3), timeMs: 11500 });
    const first = rotation;
    render({ ...frame(3), timeMs: 12000 });
    expect(rotation - first).toBeCloseTo((500 * 2 * Math.PI) / 96000, 12);
    render(frame(0, { id: 1, kind: "reset", toTimeMs: 0, progress: 0 }));
    render({
      ...frame(0, { id: 1, kind: "reset", toTimeMs: 0, progress: 1 }),
      cycle: 1,
    });
    const end = rotation;
    render({ ...frame(0), cycle: 1 });
    expect(rotation).toBe(end);
    render({ ...frame(3), reducedMotion: true });
    expect(rotation).toBe(0);
  });

  it("keeps the camera continuous through the real clock's cycle-increment frame", () => {
    let now = 0;
    let callback: ((time: number) => void) | null = null;
    const angles: number[] = [];
    const render = createColorTransformRenderer((_, rotation) =>
      angles.push(rotation),
    );
    const clock = createAnimationTimeline(COLOR_TRANSFORM_STAGES, render, {
      now: () => now,
      request: (next) => {
        callback = next;
        return 1;
      },
      cancel: () => {
        callback = null;
      },
    });
    clock.setActive(true);
    for (let i = 0; i < 1100; i++) {
      now += 16;
      const next = callback;
      callback = null;
      (next as ((time: number) => void) | null)?.(now);
    }
    expect(clock.getFrame().cycle).toBe(1);
    for (let i = 1; i < angles.length; i++) {
      expect(angles[i] - angles[i - 1]).toBeGreaterThanOrEqual(0);
      expect(angles[i] - angles[i - 1]).toBeLessThan(0.004);
    }
    clock.destroy();
  });

  it("seeks to settled poses and preserves continuity when a selection is interrupted", () => {
    let pose!: ColorTransformPose;
    const render = createColorTransformRenderer((next) => {
      pose = next;
    });
    render(frame(0));
    render(frame(2, { id: 1, kind: "seek", toTimeMs: 5700, progress: 0.4 }));
    expect(pose.lab).toBe(0.4);
    const interrupted = { ...pose };
    render(frame(3, { id: 2, kind: "seek", toTimeMs: 8900, progress: 0 }));
    expect(pose).toEqual(interrupted);
    render(frame(3, { id: 2, kind: "seek", toTimeMs: 8900, progress: 1 }));
    expect(pose.adjust).toBe(1);
    render(frame(3));
    expect(pose.adjust).toBe(1);
    render(frame(0, { id: 3, kind: "reset", toTimeMs: 0, progress: 1 }));
    expect(pose).toEqual(colorTransformPoseAt(0));
  });
});
