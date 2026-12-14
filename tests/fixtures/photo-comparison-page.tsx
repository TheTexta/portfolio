import ComparisonDemo from "@/app/write-ups/photo-graph/_components/comparison-demo";
import { ExampleProvider } from "@/app/write-ups/photo-graph/_components/example-context";
import type { ExampleDataset } from "@/app/write-ups/photo-graph/_components/example-data";
import { settleExampleLayout } from "@/app/write-ups/photo-graph/_components/layout-engine";
import NeighboursDemo from "@/app/write-ups/photo-graph/_components/neighbours-demo";
import fixture from "@/public/projects/photo-graph/worked-example/fixture.json";

const data = fixture as unknown as ExampleDataset;

export default function ComparisonFixture() {
  return (
    <ExampleProvider
      data={data}
      positions={settleExampleLayout(data.nodes, data.defaultGraph.edges)}
    >
      <ComparisonDemo />
      <NeighboursDemo />
    </ExampleProvider>
  );
}
