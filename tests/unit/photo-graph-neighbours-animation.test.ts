import { describe, expect, it } from "vitest";
import fixture from "@/public/projects/photo-graph/worked-example/fixture.json";
import type { ExampleDataset } from "@/app/write-ups/photo-graph/_components/example-data";
import { settleExampleLayout } from "@/app/write-ups/photo-graph/_components/layout-engine";
import { createNeighboursMath } from "@/app/write-ups/photo-graph/_components/neighbours-math";
import {
  NEIGHBOUR_DURATION,
  NEIGHBOUR_STAGES,
  createNeighboursExample,
  createNeighboursRenderer,
  neighbourPhotoPoint,
  neighboursPoseAt,
  neighboursState,
  neighboursTransfer,
  type NeighboursPose,
} from "@/app/write-ups/photo-graph/_components/neighbours-model";
import type { AnimationFrame } from "@/lib/animation/timeline";

const data = fixture as unknown as ExampleDataset;
const model = createNeighboursExample(
  data,
  settleExampleLayout(data.nodes, data.defaultGraph.edges),
);
const harbour = (edges: { source: string; target: string; weight: number }[]) =>
  edges.find((edge) => edge.source === "27" || edge.target === "27");
const frame = (
  index: number,
  transition: AnimationFrame["transition"] = null,
): AnimationFrame => ({
  timeMs: NEIGHBOUR_STAGES.slice(0, index).reduce(
    (sum, stage) => sum + stage.durationMs,
    0,
  ),
  durationMs: NEIGHBOUR_DURATION,
  stage: NEIGHBOUR_STAGES[index],
  stageProgress: 0,
  progress: 0,
  playing: false,
  seeking: !!transition,
  reducedMotion: false,
  cycle: 0,
  transition,
});

describe("fixed Manim neighbour-selection explanation", () => {
  it("uses the unchanged real ranking and frozen full graph without mutating source features", () => {
    expect(model.rows.map((row) => row.id)).toEqual([
      "75",
      "24",
      "27",
      "32",
      "105",
    ]);
    expect(model.rows[2].rank).toBe(3);
    expect(model.distance).toBeCloseTo(15.466751538016895, 12);
    expect(model.weight).toBeCloseTo(0.03332802887394404, 14);
    expect(model.nodes).toHaveLength(100);
    expect(model.edges).toEqual(data.defaultGraph.edges);
    expect(model.edges).toHaveLength(252);
    expect(model.scenarios[0].outgoing.map((row) => row.targetId)).toEqual([
      "75",
      "24",
      "27",
    ]);
    expect(model.query.id).toBe("112");
    expect(data.config.neighborsPerNode).toBe(4);
  });

  it("proves three links from two outgoing nominations through the real reverse nomination", () => {
    const reverse = model.scenarios[1];
    expect(reverse.outgoing.map((row) => row.targetId)).toEqual(["75", "24"]);
    expect(reverse.incoming.find((row) => row.sourceId === "27")).toMatchObject(
      { rank: 2, targetId: "112" },
    );
    expect(reverse.links).toHaveLength(3);
    expect(harbour(reverse.links)?.weight).toBeCloseTo(model.weight, 14);
    const state = neighboursState(model, neighboursPoseAt(17000));
    expect(state).toMatchObject({
      phase: 3,
      limit: 2,
      outgoing: 2,
      degree: 3,
      linked: true,
    });
  });

  it("keeps equality nomination separate from a zero-weight edge, then removes nomination below it", () => {
    const equality = model.scenarios[2];
    expect(
      equality.incoming.find((row) => row.sourceId === "27"),
    ).toMatchObject({ correlation: 0 });
    expect(harbour(equality.links)).toBeUndefined();
    expect(
      model.scenarios[3].incoming.some((row) => row.sourceId === "27"),
    ).toBe(false);
    expect(harbour(model.scenarios[3].links)).toBeUndefined();
    for (const boundary of [0.45, 0.55, 0.7]) {
      const state = neighboursState(model, {
        ...neighboursPoseAt(22000),
        boundary,
      });
      expect(state).toMatchObject({
        cutoff: model.distance,
        weight: 0,
        linked: false,
        nominated: true,
        degree: 2,
      });
    }
    expect(neighboursState(model, neighboursPoseAt(22000))).toMatchObject({
      cutoff: 15.4,
      weight: 0,
      nominated: false,
      linked: false,
    });
  });

  it("restores exact defaults before revealing the complete graph", () => {
    const state = neighboursState(model, {
      ...neighboursPoseAt(24000),
      graph: 0.01,
    });
    expect(state).toMatchObject({
      phase: 5,
      cutoff: 16,
      limit: 4,
      degree: 3,
      outgoing: 3,
    });
    expect(state.weight).toBe(model.weight);
    for (const [index, photo] of [-1, 0, 1, 2].map(
      (index) => [index, index < 0 ? model.query : model.rows[index]] as const,
    )) {
      expect(
        neighbourPhotoPoint(model, neighboursPoseAt(NEIGHBOUR_DURATION), index),
      ).toEqual([photo.x, photo.y]);
    }
  });

  it("carries only the previous distance into the input before fading the new weight", () => {
    const pose = neighboursPoseAt(9000);
    expect(neighboursTransfer({ ...pose, weight: 0.2 })).toEqual({
      carry: 0.5,
      result: 0,
    });
    expect(neighboursTransfer({ ...pose, weight: 0.5 })).toEqual({
      carry: 1,
      result: 0,
    });
    expect(neighboursTransfer({ ...pose, weight: 0.8 }).result).toBeCloseTo(
      5 / 9,
    );
    expect(neighboursTransfer({ ...pose, weight: 1 })).toEqual({
      carry: 1,
      result: 1,
    });
  });

  it("uses six bounded stages with an exact-equality reading hold", () => {
    expect(
      NEIGHBOUR_STAGES.reduce((sum, stage) => sum + stage.durationMs, 0),
    ).toBe(NEIGHBOUR_DURATION);
    for (let time = 0; time <= NEIGHBOUR_DURATION; time += 33) {
      const pose = neighboursPoseAt(time);
      expect(
        Object.values(pose).every(
          (value) => Number.isFinite(value) && value >= 0 && value <= 1,
        ),
      ).toBe(true);
      expect(neighboursState(model, pose).cutoff).toBeGreaterThanOrEqual(15.4);
      for (let i = -1; i < 5; i++)
        expect(neighbourPhotoPoint(model, pose, i).every(Number.isFinite)).toBe(
          true,
        );
    }
    expect(neighboursState(model, neighboursPoseAt(20000)).cutoff).toBe(
      model.distance,
    );
  });

  it("holds manually selected stages and seeks from the actual interrupted pose", () => {
    let pose!: NeighboursPose;
    const render = createNeighboursRenderer((next) => {
      pose = next;
    });
    render(frame(0));
    render(frame(3, { id: 1, kind: "seek", toTimeMs: 12000, progress: 0.4 }));
    const interrupted = { ...pose };
    render(frame(4, { id: 2, kind: "seek", toTimeMs: 18000, progress: 0 }));
    expect(pose).toEqual(interrupted);
    render(frame(4, { id: 2, kind: "seek", toTimeMs: 18000, progress: 1 }));
    expect(neighboursState(model, pose).cutoff).toBe(15.4);
    render(frame(4));
    expect(neighboursState(model, pose).cutoff).toBe(15.4);
    render(frame(0, { id: 3, kind: "reset", toTimeMs: 0, progress: 1 }));
    expect(pose).toEqual(neighboursPoseAt(0));
  });

  it("pre-renders strict LaTeX, mathematical subscripts and accessible MathML", () => {
    const math = createNeighboursMath(model);
    for (const value of [
      ...math.panels.flat(),
      math.distanceLabel,
      math.weightLabel,
      math.distance,
      math.weight,
      math.cutoff,
      math.limit,
      math.bracket,
    ]) {
      expect(value.html).toContain("<math");
      expect(value.html).not.toContain("katex-error");
      expect(value.tex).not.toMatch(/[√²′₀]/);
    }
    expect(math.panels[3][1].tex).toContain(String.raw`\lor`);
    expect(math.panels[3][2].tex).toContain("w_{ij}>0");
  });
});
