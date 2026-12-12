import { renderToString } from "katex";
import type {
  MathematicalExample,
  SamplePixel,
  WeightedColour,
} from "@/lib/elliot-mairet/mathematical-model";

export type Formula = { tex: string; html: string };
export type MathematicalStep = {
  title: string;
  description: string;
  formula: Formula[];
  input: Formula;
  output: Formula;
  carryFrom?: number;
};
export const renderFormula = (tex: string): Formula => ({
  tex,
  html: renderToString(tex, {
    throwOnError: true,
    strict: "error",
    trust: false,
    output: "htmlAndMathml",
  }),
});
const vector = (values: number[], digits = 4) =>
  String.raw`\left[${values.map((n) => n.toFixed(digits)).join(",\\,")}\right]`;
const step = (
  title: string,
  description: string,
  formula: string[],
  input: string,
  output: string,
  carryFrom?: number,
): MathematicalStep => ({
  title,
  description,
  formula: formula.map(renderFormula),
  input: renderFormula(input),
  output: renderFormula(output),
  carryFrom,
});

export function createVectorMath(
  example: MathematicalExample,
  palette: WeightedColour[],
  pixel: SamplePixel,
) {
  const { extraction } = example;
  const rgb = pixel.rgb;
  const final = extraction.selections.at(-1)!;
  return [
    step(
      "Start with the photograph’s pixels",
      "The analyser resizes the original to 256 × 171 pixels. Each pixel has red, green and blue values. The outline marks one real gold pixel, enlarged below so we can read its RGB values. One pixel is not a palette.",
      [
        String.raw`N=${extraction.sampleCount.toLocaleString("en-US").replaceAll(",", "\\,")}`,
        String.raw`p=(R,G,B)`,
      ],
      String.raw`\operatorname{RGB}(p)`,
      vector(rgb, 0),
    ),
    step(
      "Reduce the pixels to candidate colours",
      "Modified median cut (MMCQ) groups similar RGB values across all 43,776 pixels. It keeps 64 representative colours here—not the final five. The outlined gold pixel is one of those candidates; keep following that same colour.",
      [
        String.raw`N=${extraction.sampleCount.toLocaleString("en-US").replaceAll(",", "\\,")}`,
        String.raw`\lvert C\rvert=${extraction.candidates.length},\quad p\in C`,
      ],
      vector(rgb, 0),
      vector(rgb, 0),
      0,
    ),
    step(
      "Give every candidate three coordinates",
      "Convert the candidates from RGB to OKLab. The outlined gold colour keeps its identity; only its coordinates change. Lightness is vertical, with green–red and blue–yellow on the other axes, all at the same scale.",
      [
        String.raw`\mathbf v=\operatorname{OKLab}(p)`,
        String.raw`\mathbf v=[L,a,b]`,
      ],
      vector(rgb, 0),
      vector(palette[0].oklab),
      1,
    ),
    step(
      "Choose five distinct vectors",
      "Reveal the actual greedy selection order. Support, chroma, exposure and coverage determine the score; candidates too close to a selected colour cannot win.",
      [
        String.raw`d_{\min}(c)=\min_{j\in S}\|\mathbf v_c-\mathbf v_j\|_2`,
        String.raw`d_{\min}(c)\ge0.055`,
      ],
      vector(palette[0].oklab),
      String.raw`d_{\min}(c_5)=${final.separation.toFixed(4)}`,
      2,
    ),
    step(
      "Assign the full sample, not just the dots",
      "Each sampled pixel joins its nearest selected vector in OKLab. The small squares illustrate those assignments; the counts come from all 43,776 pixels.",
      [
        String.raw`g(p)=\arg\min_k\|\mathbf v_p-\mathbf v_k\|_2`,
        String.raw`n_k=\#\{p:g(p)=k\}`,
      ],
      String.raw`n_1=`,
      String(extraction.populations[0]),
    ),
    step(
      "Five vectors, each with a population weight",
      "Divide assigned populations by the full sample size. Swatches retain selection order: the second selected colour has a larger population than the first.",
      [
        String.raw`w_k=\frac{n_k}{N}`,
        String.raw`P=\{(\mathbf v_k,w_k)\}_{k=1}^{5}`,
      ],
      String(extraction.populations[0]),
      String.raw`w_1=${palette[0].weight.toFixed(6)}`,
      4,
    ),
  ];
}

export function createClusterMath(example: MathematicalExample) {
  const data = example.clustering;
  const accepted = data.comparisons.find(
    (row) => row.candidate === data.accepted,
  )!;
  const rejected = data.comparisons.find(
    (row) => row.candidate === data.rejected,
  )!;
  const seedLabel = String.fromCharCode(65 + data.seed);
  const acceptedLabel = String.fromCharCode(65 + data.accepted);
  return [
    step(
      "Start with nine complete photographs",
      "Each photograph carries its whole weighted palette. The initial 3 × 3 contact sheet is only a starting arrangement; nothing is cropped.",
      [
        String.raw`P_i=\{(\mathbf v_{ik},w_{ik})\}`,
        String.raw`\sum_k w_{ik}=1`,
      ],
      String.raw`\lvert I\rvert=`,
      "9",
    ),
    step(
      "Compare palettes in both directions",
      `Compare ${seedLabel} with ${acceptedLabel}: match every swatch to its nearest neighbour, weight the distances, then average both directions. Layout discounts lightness.`,
      [
        String.raw`\delta=\sqrt{(0.45\Delta L)^2+\Delta a^2+\Delta b^2}`,
        String.raw`D(A\to B)=\sum_i w_i\min_j\delta(\mathbf v_i,\mathbf u_j)`,
        String.raw`D(A,B)=\tfrac12[D(A\to B)+D(B\to A)]`,
      ],
      String.raw`D(${seedLabel},${acceptedLabel})=`,
      accepted.distance.toFixed(4),
    ),
    step(
      "Grow a patch around its seed",
      `${acceptedLabel} is close to seed ${seedLabel} in palette and dominant hue. ${String.fromCharCode(65 + data.rejected)} fails the hue gate. Candidates compare with the seed, not a moving centroid.`,
      [String.raw`s=D+0.12H`, String.raw`H<0.28,\qquad s<0.15`],
      accepted.distance.toFixed(4),
      String.raw`s=${accepted.score.toFixed(4)}<0.15`,
      1,
    ),
    step(
      "Budget the patch by occupied area",
      "A portrait uses more area than a landscape at equal column width. Even a colour-compatible candidate stays out if adding it exceeds this patch’s area budget.",
      [
        String.raw`A=\sum_{i\in B}\frac{h_i}{w_i}`,
        String.raw`A_{\mathrm{target}}=3.5`,
      ],
      String.raw`A=${data.area.toFixed(3)}`,
      String.raw`A+\frac{h_c}{w_c}=${data.extendedArea.toFixed(3)}>3.5`,
    ),
    step(
      "Place connected, compact patches",
      "Grow each patch through neighbouring photographs, initially across at most two columns. Placement scores contact, empty bounding-box area and column balance.",
      [
        String.raw`A_{\mathrm{empty}}=W_BH_B-A_B`,
        String.raw`C_{\mathrm{same}}=-0.8+D`,
      ],
      String.raw`A_B=${data.area.toFixed(3)}`,
      String.raw`\text{columns}=3`,
    ),
    step(
      "Distribute neutrals, then repair",
      "Low-chroma photographs are distributed by occupied area. Two bounded repair sweeps can improve the composition, but cannot disconnect an existing colour patch.",
      [
        String.raw`C_{\mathrm{RMS}}\le0.012\ \Rightarrow\ \text{neutral}`,
        String.raw`\text{disconnected patches}=${data.diagnostics.disconnectedBlobs}`,
      ],
      String.raw`\text{photos}=9`,
      String.raw`\text{patches}=${data.diagnostics.blobCount}`,
    ),
  ].map((value, index) =>
    index === 2
      ? {
          ...value,
          description: `${value.description} Rejected comparison: H = ${rejected.hueDistance.toFixed(3)}, s = ${rejected.score.toFixed(3)}.`,
        }
      : value,
  );
}
