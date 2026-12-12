import type { AnimationFrame, AnimationStage } from "@/lib/animation/timeline";
import {
  buildExampleGraph,
  rankExampleCandidates,
  type ExampleDataset,
} from "./example-data";
import type { ExamplePosition } from "./example-types";

export const NEIGHBOUR_STAGES: readonly AnimationStage[] = [
  { id: "rank", label: "Rank", durationMs: 4000 },
  { id: "select", label: "Keep", durationMs: 4000 },
  { id: "weight", label: "Weight", durationMs: 4000 },
  { id: "merge", label: "Link", durationMs: 6000 },
  { id: "cutoff", label: "Cutoff", durationMs: 5000 },
  { id: "graph", label: "Graph", durationMs: 4000 },
];
export const NEIGHBOUR_DURATION = 27000;
export const interpolate = (a: number, b: number, t: number) =>
  t === 0 ? a : t === 1 ? b : a + (b - a) * t;
const ease = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;

export function createNeighboursExample(
  data: ExampleDataset,
  positions: ExamplePosition[],
) {
  const ranking = rankExampleCandidates(data.nodes, "112");
  const distance = ranking.find((row) => row.id === "27")!.distance;
  const config = { ...data.config, neighborsPerNode: 4, maxDistance: 16 };
  const scenarios = [
    config,
    { ...config, neighborsPerNode: 2 },
    { ...config, neighborsPerNode: 2, maxDistance: distance },
    { ...config, neighborsPerNode: 2, maxDistance: 15.4 },
  ].map((settings) => {
    const graph = buildExampleGraph(data.nodes, settings);
    const outgoing = graph.nominations.filter((row) => row.sourceId === "112");
    const incoming = graph.nominations.filter((row) => row.targetId === "112");
    const links = graph.edges.filter(
      (edge) => edge.source === "112" || edge.target === "112",
    );
    return { outgoing, incoming, links };
  });
  const points = new Map(positions.map((point) => [point.id, point]));
  const xs = positions.map((point) => point.x);
  const ys = positions.map((point) => point.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const scale = Math.min(
    350 / (Math.max(...xs) - Math.min(...xs)),
    290 / (Math.max(...ys) - Math.min(...ys)),
  );
  const photo = (id: string) => {
    const { label, src, width, height, alt } = data.nodes.find(
      (node) => node.id === id,
    )!;
    const point = points.get(id)!;
    return {
      id,
      label,
      src,
      width,
      height,
      alt,
      x: 200 + (point.x - cx) * scale,
      y: 180 + (point.y - cy) * scale,
    };
  };
  return {
    query: photo("112"),
    rows: ranking.slice(0, 5).map((row) => ({
      ...photo(row.id),
      rank: row.rank,
      distance: row.distance,
    })),
    distance,
    weight: scenarios[0].outgoing.find((row) => row.targetId === "27")!
      .correlation,
    scenarios,
    nodes: data.nodes.map((node) => {
      const point = points.get(node.id)!;
      return {
        id: node.id,
        x: 200 + (point.x - cx) * scale,
        y: 180 + (point.y - cy) * scale,
      };
    }),
    edges: data.defaultGraph.edges,
  };
}
export type NeighboursExample = ReturnType<typeof createNeighboursExample>;
export type NeighboursPose = {
  rank: number;
  select: number;
  weight: number;
  merge: number;
  reverse: number;
  boundary: number;
  graph: number;
};
export function neighboursPoseAt(time: number): NeighboursPose {
  return {
    rank: ease(time / 1800),
    select: ease((time - 4000) / 1400),
    weight: ease((time - 8000) / 2200),
    merge: ease((time - 12000) / 1800),
    reverse: ease((time - 14500) / 1700),
    // Linear so the exact-equality hold occupies real reading time.
    boundary: Math.max(0, Math.min(1, (time - 18000) / 3600)),
    graph: ease((time - 23000) / 2100),
  };
}
export function neighboursTransfer(pose: NeighboursPose) {
  return {
    carry: Math.min(1, pose.weight / 0.4),
    result:
      pose.weight >= 1
        ? 1
        : Math.max(0, Math.min(1, (pose.weight - 0.55) / 0.45)),
  };
}
const anchors: Record<string, NeighboursPose> = {
  rank: {
    rank: 1,
    select: 0,
    weight: 0,
    merge: 0,
    reverse: 0,
    boundary: 0,
    graph: 0,
  },
  select: {
    rank: 1,
    select: 1,
    weight: 0,
    merge: 0,
    reverse: 0,
    boundary: 0,
    graph: 0,
  },
  weight: {
    rank: 1,
    select: 1,
    weight: 1,
    merge: 0,
    reverse: 0,
    boundary: 0,
    graph: 0,
  },
  merge: {
    rank: 1,
    select: 1,
    weight: 1,
    merge: 1,
    reverse: 1,
    boundary: 0,
    graph: 0,
  },
  cutoff: {
    rank: 1,
    select: 1,
    weight: 1,
    merge: 1,
    reverse: 1,
    boundary: 1,
    graph: 0,
  },
  graph: {
    rank: 1,
    select: 1,
    weight: 1,
    merge: 1,
    reverse: 1,
    boundary: 1,
    graph: 1,
  },
};
export function createNeighboursRenderer(draw: (pose: NeighboursPose) => void) {
  let pose = neighboursPoseAt(NEIGHBOUR_DURATION);
  let from = pose;
  let id: number | undefined;
  let selected: string | undefined;
  return (frame: AnimationFrame) => {
    if (frame.transition) {
      if (frame.transition.id !== id) {
        id = frame.transition.id;
        from = { ...pose };
        selected =
          frame.transition.kind === "seek" ? frame.stage.id : undefined;
      }
      const target = selected ? anchors[selected] : neighboursPoseAt(0);
      pose = { ...from };
      for (const key of Object.keys(pose) as (keyof NeighboursPose)[])
        pose[key] = interpolate(
          from[key],
          target[key],
          frame.transition.progress,
        );
    } else {
      id = undefined;
      if (selected !== frame.stage.id) selected = undefined;
      pose = selected
        ? { ...anchors[selected] }
        : neighboursPoseAt(frame.timeMs);
    }
    draw(pose);
  };
}
export function neighboursState(
  model: NeighboursExample,
  pose: NeighboursPose,
) {
  const cutoff =
    pose.graph > 0
      ? 16
      : pose.boundary <= 0.45
        ? interpolate(16, model.distance, pose.boundary / 0.45)
        : pose.boundary <= 0.7
          ? model.distance
          : interpolate(model.distance, 15.4, (pose.boundary - 0.7) / 0.3);
  const limit = pose.graph > 0 || pose.reverse < 0.5 ? 4 : 2;
  const weight = Math.max(0, Math.min(1, 1 - model.distance / cutoff));
  const trace = model.scenarios[limit === 4 ? 0 : 1];
  const nominations = [...trace.outgoing, ...trace.incoming];
  const nominated = nominations.some(
    (row) =>
      (row.sourceId === "27" || row.targetId === "27") &&
      row.distance <= cutoff,
  );
  const degree = new Set(
    nominations
      .filter((row) => row.distance < cutoff)
      .map((row) => (row.sourceId === "112" ? row.targetId : row.sourceId)),
  ).size;
  const phase =
    pose.graph > 0
      ? 5
      : pose.boundary > 0
        ? 4
        : pose.merge > 0
          ? 3
          : pose.weight > 0
            ? 2
            : pose.select > 0
              ? 1
              : 0;
  return {
    phase,
    cutoff,
    limit,
    weight,
    linked: nominated && weight > 0,
    nominated,
    outgoing: trace.outgoing.filter((row) => row.distance <= cutoff).length,
    degree,
  };
}
/** Logical 400 × 360 diagram coordinates, shared by native lines and HTML photos. */
export function neighbourPhotoPoint(
  model: NeighboursExample,
  pose: NeighboursPose,
  index: number,
) {
  if (index < 0)
    return [
      interpolate(52, model.query.x, pose.graph),
      interpolate(180, model.query.y, pose.graph),
    ];
  const row = model.rows[index];
  const order = [2, 0, 4, 1, 3];
  const y = interpolate(55 + order[index] * 61, 55 + index * 61, pose.rank);
  return [
    interpolate(interpolate(168, 285, pose.merge), row.x, pose.graph),
    interpolate(
      interpolate(y, 65 + index * 110, pose.merge),
      row.y,
      pose.graph,
    ),
  ];
}
