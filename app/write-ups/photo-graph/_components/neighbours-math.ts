import { renderToString } from "katex";
import type { NeighboursExample } from "./neighbours-model";

export function createNeighboursMath(model: NeighboursExample) {
  const render = (tex: string) => ({
    tex,
    html: renderToString(tex, {
      throwOnError: true,
      strict: "error",
      trust: false,
      output: "htmlAndMathml",
    }),
  });
  return {
    panels: [
      [
        String.raw`d_{ij}=\Delta E_{00}(i,j)`,
        String.raw`d_{P,75}<d_{P,24}<d_{P,H}<\cdots`,
      ],
      [
        String.raw`C_P=\{j\ne P:d_{Pj}\le\tau\}`,
        String.raw`k=4,\quad\tau=16`,
        String.raw`\lvert N_P\rvert=3\le k`,
      ],
      [
        String.raw`w_{PH}=`,
        String.raw`\max\!\left(0,\min\!\left(1,1-\frac{d_{PH}}{16}\right)\right)`,
      ],
      [
        String.raw`\{i,j\}\in E\iff`,
        String.raw`(j\in N_i\lor i\in N_j)`,
        String.raw`\land\ w_{ij}>0`,
        String.raw`\lvert N_P\rvert\le k`,
      ],
      [
        String.raw`\tau=d_{PH}\ \Longrightarrow\ w_{PH}=0`,
        String.raw`w_{PH}=0\ \Longrightarrow\ \{P,H\}\notin E`,
      ],
      [
        String.raw`k=4,\quad\tau=16`,
        String.raw`\lvert V\rvert=${model.nodes.length},\quad\lvert E\rvert=${model.edges.length}`,
      ],
    ].map((row) => row.map(render)),
    distanceLabel: render(String.raw`d_{PH}\approx`),
    weightLabel: render(String.raw`w_{PH}\approx`),
    distance: render(model.distance.toFixed(3)),
    weight: render(model.weight.toFixed(4)),
    cutoff: render(String.raw`\tau`),
    limit: render("k"),
    bracket: render("k=4"),
    nominations: render(String.raw`\lvert N_P\rvert=`),
    degree: render(String.raw`\deg(P)=`),
  };
}
export type NeighboursMath = ReturnType<typeof createNeighboursMath>;
