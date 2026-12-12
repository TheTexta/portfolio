import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import example from "@/public/projects/elliot-mairet/mathematical-examples/v1/fixture.json";
import recording from "@/public/projects/elliot-mairet/palette-extraction/mmcq-v1/recording.json";
import pixelFocus from "@/public/projects/elliot-mairet/mathematical-examples/v1/pixel-focus.json";
import {
  CLUSTER_STAGES,
  VECTOR_STAGES,
  contactSheetPosition,
  createWorkedRenderer,
  equationTransfer,
  interpolatePosition,
  paletteDistance,
  phaseIndex,
  swatchDistance,
} from "@/lib/elliot-mairet/mathematical-model";
import type { AnimationFrame } from "@/lib/animation/timeline";
import {
  createClusterMath,
  createVectorMath,
} from "@/app/write-ups/elliot-mairet/_components/demonstration-math";

describe("Elliot's frozen mathematical examples", () => {
  it("preserves the original animation and historical recording bytes", () => {
    const hash = (file: string) =>
      createHash("sha256").update(readFileSync(file)).digest("hex");
    expect(
      hash("public/projects/elliot-mairet/palette-extraction/recording.json"),
    ).toBe("bf93b1ae8ab14ffe2ef8aa0577cf78744fb6a87b4a135f20d08b2239a5c6fe52");
    const article = readFileSync(
      "app/write-ups/elliot-mairet/write-up.mdx",
      "utf8",
    );
    expect(article).toContain("<PaletteExtraction />");
    expect(article).toContain("<PaletteVectors />");
    expect(article).toContain("<ColourClustering />");
  });
  it("records 64 actual candidate colours and the same five winners", () => {
    expect(example.extraction.candidates).toHaveLength(64);
    expect(example.extraction.selections.map((c) => c.hex)).toEqual(
      recording.palette.map((c) => c.hex),
    );
    for (const selection of example.extraction.selections)
      expect(
        example.extraction.candidates.some((c) => c.hex === selection.hex),
      ).toBe(true);
    for (let i = 1; i < recording.palette.length; i++) {
      const separation = Math.min(
        ...recording.palette
          .slice(0, i)
          .map((c) => swatchDistance(c.oklab, recording.palette[i].oklab)),
      );
      expect(separation).toBeCloseTo(
        example.extraction.selections[i].separation,
        12,
      );
      expect(separation).toBeGreaterThanOrEqual(0.055);
    }
  });
  it("introduces a verified source pixel before MMCQ and follows the same colour into OKLab", () => {
    expect(pixelFocus.originalSha256).toBe(recording.photograph.originalSha256);
    expect(pixelFocus.sampleSha256).toBe(recording.analysis.sampleSha256);
    expect([pixelFocus.width, pixelFocus.height]).toEqual([
      recording.analysis.sampleWidth,
      recording.analysis.sampleHeight,
    ]);
    expect(pixelFocus.x).toBeGreaterThanOrEqual(0);
    expect(pixelFocus.x).toBeLessThan(pixelFocus.width);
    expect(pixelFocus.y).toBeGreaterThanOrEqual(0);
    expect(pixelFocus.y).toBeLessThan(pixelFocus.height);
    expect(pixelFocus.hex).toBe(recording.palette[0].hex);
    expect(pixelFocus.rgb).toEqual([206, 160, 30]);
    expect(
      example.extraction.candidates.some((c) => c.hex === pixelFocus.hex),
    ).toBe(true);
    expect(VECTOR_STAGES.map((s) => s.id)).toEqual([
      "sample",
      "candidates",
      "space",
      "select",
      "assign",
      "palette",
    ]);
    const math = createVectorMath(example, recording.palette, pixelFocus);
    expect(math[0].description).toContain("not a palette");
    expect(math[1].description).toContain("not the final five");
    expect(math[0].output.tex).toBe(math[1].input.tex);
    expect(math[1].output.tex).toBe(math[2].input.tex);
    expect(math[2].output.tex).toBe(math[3].input.tex);
    expect(math[2].carryFrom).toBe(1);
    expect(math[3].carryFrom).toBe(2);
  });
  it("uses all pixels for populations, rather than the illustrated dots", () => {
    expect(example.extraction.sampleCount).toBe(43776);
    expect(example.extraction.samples.length).toBeLessThan(
      example.extraction.sampleCount,
    );
    expect(example.extraction.populations.reduce((a, b) => a + b, 0)).toBe(
      example.extraction.sampleCount,
    );
    recording.palette.forEach((c, i) =>
      expect(
        example.extraction.populations[i] / example.extraction.sampleCount,
      ).toBe(c.weight),
    );
    expect(recording.palette[1].weight).toBeGreaterThan(
      recording.palette[0].weight,
    );
  });
  it("illustrated sample assignments agree with nearest unscaled OKLab swatches", () => {
    for (const sample of example.extraction.samples) {
      const distances = recording.palette.map((c) =>
        swatchDistance(c.oklab, sample.oklab),
      );
      expect(sample.group).toBe(distances.indexOf(Math.min(...distances)));
    }
  });
  it("matches the production planner's weighted bidirectional comparison", () => {
    const { photos, seed, comparisons } = example.clustering;
    for (const comparison of comparisons) {
      const distance = paletteDistance(
        photos[seed].palette,
        photos[comparison.candidate].palette,
      );
      expect(distance).toBeCloseTo(comparison.distance, 10);
      expect(comparison.score).toBeCloseTo(
        comparison.distance + 0.12 * comparison.hueDistance,
        12,
      );
    }
  });
  it("includes genuine colour-gate and area-gate examples", () => {
    const data = example.clustering;
    expect(data.comparisons[data.accepted].eligible).toBe(true);
    expect(data.comparisons[data.rejected].eligible).toBe(false);
    expect(data.comparisons[data.areaCandidate].eligible).toBe(true);
    expect(data.area).toBeLessThanOrEqual(3.5);
    expect(data.extendedArea).toBeGreaterThan(3.5);
    expect(data.groups[0]).not.toContain(data.areaCandidate);
    expect(data.extendedArea).toBeCloseTo(
      data.area +
        data.photos[data.areaCandidate].height /
          data.photos[data.areaCandidate].width,
      12,
    );
  });
  it("contains all nine photographs once with uncropped, nonoverlapping final geometry", () => {
    const { photos, columns, positions } = example.clustering;
    expect(new Set(columns.flat()).size).toBe(9);
    expect(columns.flat()).toHaveLength(9);
    expect(example.clustering.diagnostics.disconnectedBlobs).toBe(0);
    photos.forEach((photo, i) => {
      expect(positions[i].height / positions[i].width).toBeCloseTo(
        photo.height / photo.width,
        12,
      );
      expect(positions[i].x).toBeGreaterThanOrEqual(0);
      expect(positions[i].y + positions[i].height).toBeLessThanOrEqual(370);
      expect(
        contactSheetPosition(photo, i).height /
          contactSheetPosition(photo, i).width,
      ).toBeCloseTo(photo.height / photo.width, 12);
    });
    for (const column of columns)
      for (let row = 1; row < column.length; row++)
        expect(positions[column[row]].y).toBeGreaterThan(
          positions[column[row - 1]].y + positions[column[row - 1]].height,
        );
    expect(interpolatePosition(positions[0], positions[1], 0)).toEqual(
      positions[0],
    );
    expect(interpolatePosition(positions[0], positions[1], 1)).toEqual(
      positions[1],
    );
  });
  it("strictly typesets every calculation and ties displayed numbers to the fixture", () => {
    const vectors = createVectorMath(example, recording.palette, pixelFocus);
    const cluster = createClusterMath(example);
    expect(vectors).toHaveLength(VECTOR_STAGES.length);
    expect(cluster).toHaveLength(CLUSTER_STAGES.length);
    for (const step of [...vectors, ...cluster]) {
      for (const value of [...step.formula, step.input, step.output]) {
        expect(value.html).toContain("math");
        expect(value.html).not.toContain("katex-error");
      }
    }
    expect(cluster[3].output.tex).toContain(
      example.clustering.extendedArea.toFixed(3),
    );
    expect(vectors[5].output.tex).toContain(
      recording.palette[0].weight.toFixed(6),
    );
  });
});

describe("shared-clock demonstration poses", () => {
  const frame = (extra: Partial<AnimationFrame> = {}): AnimationFrame => ({
    timeMs: 0,
    durationMs: VECTOR_STAGES.reduce(
      (total, stage) => total + stage.durationMs,
      0,
    ),
    progress: 0,
    stage: VECTOR_STAGES[0],
    stageProgress: 0,
    cycle: 0,
    playing: true,
    reducedMotion: false,
    seeking: false,
    transition: null,
    ...extra,
  });
  it("holds settled selected stages and continues from the actual interrupted pose", () => {
    let pose = -1;
    const draw = createWorkedRenderer(VECTOR_STAGES, (next) => {
      pose = next;
    });
    draw(frame());
    expect(pose).toBe(0);
    draw(
      frame({
        timeMs: 500,
        stage: VECTOR_STAGES[3],
        transition: { id: 1, kind: "seek", toTimeMs: 13000, progress: 0.5 },
      }),
    );
    expect(pose).toBe(2);
    draw(
      frame({
        stage: VECTOR_STAGES[5],
        transition: { id: 2, kind: "seek", toTimeMs: 25000, progress: 0.5 },
      }),
    );
    expect(pose).toBe(4);
    draw(
      frame({
        stage: VECTOR_STAGES[5],
        transition: { id: 2, kind: "seek", toTimeMs: 25000, progress: 1 },
      }),
    );
    expect(pose).toBe(6);
    draw(frame({ timeMs: 25001, stage: VECTOR_STAGES[5] }));
    expect(pose).toBe(6);
    draw(
      frame({
        stage: VECTOR_STAGES[0],
        transition: { id: 3, kind: "reset", toTimeMs: 0, progress: 1 },
      }),
    );
    expect(pose).toBe(0);
  });
  it("finishes reduced-motion playback and carries inputs before revealing results", () => {
    let pose = -1;
    createWorkedRenderer(VECTOR_STAGES, (next) => {
      pose = next;
    })(frame({ timeMs: 29000, stage: VECTOR_STAGES[5], reducedMotion: true }));
    expect(pose).toBe(6);
    expect(phaseIndex(6, 6)).toBe(5);
    expect(equationTransfer(1.2).carry).toBeLessThan(1);
    expect(equationTransfer(1.2).result).toBe(0);
    expect(equationTransfer(1.8).carry).toBe(1);
    expect(equationTransfer(1.8).result).toBeGreaterThan(0);
  });
  it("keeps the camera continuous through loop returns and manual seeks", () => {
    let cameraTime = -1;
    const render = createWorkedRenderer(VECTOR_STAGES, (_, time) => {
      cameraTime = time;
    });
    render(frame());
    render(frame({ timeMs: 1000 }));
    expect(cameraTime).toBe(1000);
    render(
      frame({
        timeMs: 500,
        transition: { id: 1, kind: "reset", toTimeMs: 0, progress: 0.5 },
      }),
    );
    render(
      frame({
        timeMs: 0,
        transition: { id: 1, kind: "reset", toTimeMs: 0, progress: 1 },
      }),
    );
    expect(cameraTime).toBe(1000);
    render(frame({ timeMs: 100 }));
    expect(cameraTime).toBe(1100);
    render(
      frame({
        timeMs: 25000,
        stage: VECTOR_STAGES[5],
        transition: { id: 2, kind: "seek", toTimeMs: 25000, progress: 1 },
      }),
    );
    expect(cameraTime).toBe(1100);
  });
});
