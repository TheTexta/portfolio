import { renderToString } from "katex";
import type { ColorTransformExample } from "@/lib/photo-graph/color-transform-animation";

export type RenderedMath = { tex: string; html: string };
const render = (tex: string): RenderedMath => ({
  tex,
  html: renderToString(tex, {
    throwOnError: true,
    strict: "error",
    trust: false,
    output: "htmlAndMathml",
  }),
});
const fixed = (value: number, digits = 2) =>
  (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value).toFixed(digits);
const vector = (values: number[]) =>
  String.raw`\left[${values.map((value) => fixed(value)).join(String.raw`,\,`)}\right]`;
const integer = (value: number) =>
  value.toLocaleString("en-GB").replaceAll(",", String.raw`\,`);

export function createColorTransformMath(
  model: ColorTransformExample,
  sums: number[],
  weight: number,
) {
  const { trace } = model;
  const results = [
    vector(model.rgb),
    vector(model.rgb),
    vector(model.lab),
    String.raw`\left[${fixed(model.adjusted[0])},\,${fixed(model.adjusted[1])},\,${fixed(model.adjusted[2])}^{\circ}\right]`,
    vector([trace.normalizedL, trace.normalizedChroma, trace.normalizedHue]),
    trace.distance.toFixed(3),
  ].map(render);
  const symbols = {
    rgb: ["R", "G", "B"].map(render),
    lab: ["L^*", "a^*", "b^*"].map(render),
    adjusted: ["L^*", "C'", "h'"].map(render),
    difference: ["x_L", "x_C", "x_H"].map(render),
  };
  return {
    results,
    symbols,
    prefixes: [
      String.raw`\operatorname{meanRGB}(I)\approx`,
      String.raw`\mathbf{v}_{\mathrm{RGB}}=`,
      String.raw`\operatorname{Lab}(`,
      String.raw`\operatorname{Adjust}(`,
      String.raw`\operatorname{Scale}\Delta(`,
      String.raw`\Delta E_{00}(`,
    ].map(render),
    suffixes: [
      "",
      "",
      String.raw`)\approx`,
      String.raw`,\,\mathrm{Harbour})\approx`,
      String.raw`,\,\mathrm{Harbour})\approx`,
      String.raw`)\approx`,
    ].map(render),
    substitutions: [
      ["R", "G", "B"].map(
        (channel, i) =>
          String.raw`\frac{\sum ${channel}}{N}=\frac{${integer(sums[i])}}{${integer(weight)}}`,
      ),
      [],
      [
        String.raw`\mathrm{sRGB}\to\mathrm{XYZ}\to\mathrm{CIELAB},\quad\mathrm{D65}`,
      ],
      [
        String.raw`a'=(1+${trace.g.toFixed(6)})\times ${fixed(model.lab[1])}\approx ${fixed(trace.adjustedA1)}`,
        String.raw`C'=\sqrt{(a')^2+(b^*)^2}`,
        String.raw`h'=\operatorname{atan2}(b^*,a')\bmod 360^{\circ}`,
      ],
      [
        String.raw`x_L=\frac{\Delta L'}{S_L}\approx\frac{${fixed(trace.deltaL)}}{${fixed(trace.lightnessScale)}}`,
        String.raw`x_C=\frac{\Delta C'}{S_C}\approx\frac{${fixed(trace.deltaChroma)}}{${fixed(trace.chromaScale)}}`,
        String.raw`x_H=\frac{\Delta H'}{S_H}\approx\frac{${fixed(trace.deltaHue)}}{${fixed(trace.hueScale)}}`,
      ],
      [
        String.raw`\sqrt{x_L^2+x_C^2+x_H^2+R_T x_C x_H}\approx`,
        String.raw`\sqrt{${fixed(trace.lightnessSquared, 3)}+${fixed(trace.chromaSquared, 3)}+${fixed(trace.hueSquared, 3)}-${fixed(-trace.interaction, 3)}}`,
      ],
    ].map((row) => row.map(render)),
    conversion: render(
      String.raw`\mathrm{sRGB}\to\mathrm{XYZ}\to\mathrm{Lab},\ \mathrm{D65}`,
    ),
    g: render(`G=${trace.g.toFixed(6)}`),
    chroma: render("C'"),
    hue: render("h'"),
    interaction: [
      render("R_T x_C x_H"),
      render(`=${fixed(trace.interaction, 3)}`),
    ],
    score: render(String.raw`\Delta E_{00}=${trace.distance.toFixed(3)}`),
  };
}

export type ColorTransformMath = ReturnType<typeof createColorTransformMath>;
