import "server-only";
import fixture from "@/public/projects/photo-graph/worked-example/fixture.json";
import type { ExampleDataset } from "./example-data";
import { settleExampleLayout } from "./layout-engine";
import { createNeighboursExample } from "./neighbours-model";
import { createNeighboursMath } from "./neighbours-math";
import NeighboursAnimation from "./neighbours-animation";

const data = fixture as unknown as ExampleDataset;
const model = createNeighboursExample(
  data,
  settleExampleLayout(data.nodes, data.defaultGraph.edges),
);
const math = createNeighboursMath(model);

export default function NeighboursDemo() {
  return <NeighboursAnimation model={model} math={math} />;
}
