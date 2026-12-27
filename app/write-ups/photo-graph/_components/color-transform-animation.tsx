import "server-only";
import fixture from "@/public/projects/photo-graph/worked-example/fixture.json";
import { colorTransformExample } from "@/lib/photo-graph/color-transform-animation";
import ColorTransformAnimationClient from "./color-transform-animation-client";
import { createColorTransformMath } from "./color-transform-math";

const photograph = fixture.nodes.find((photo) => photo.id === "112")!;
const candidate = fixture.nodes.find((photo) => photo.id === "27")!;
const model = colorTransformExample(
  photograph.rgb as [number, number, number],
  candidate.lab as [number, number, number],
);
const math = createColorTransformMath(
  model,
  photograph.analysis.sums,
  photograph.analysis.weightSum,
);

export default function ColorTransformAnimation() {
  const { src, width, height } = photograph.analysis;
  return (
    <ColorTransformAnimationClient
      math={math}
      model={model}
      photograph={src ? { src, width, height } : null}
      candidate={{
        src: candidate.src,
        width: candidate.width,
        height: candidate.height,
      }}
    />
  );
}
