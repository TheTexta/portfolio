import "server-only";
import fixture from "@/public/projects/photo-graph/worked-example/fixture.json";
import { colorTransformExample } from "@/lib/photo-graph/color-transform-animation";
import ColorTransformAnimationClient from "./color-transform-animation-client";
import { createColorTransformMath } from "./color-transform-math";

const photograph = fixture.nodes.find((photo) => photo.id === "112")!;
const candidate = fixture.nodes.find((photo) => photo.id === "27")!;
const math = createColorTransformMath(
  colorTransformExample(
    photograph.rgb as [number, number, number],
    candidate.lab as [number, number, number],
  ),
  photograph.analysis.sums,
  photograph.analysis.weightSum,
);

/** Typeset static LaTeX on the server, never in the animation's frame loop. */
export default function ColorTransformAnimation() {
  return <ColorTransformAnimationClient math={math} />;
}
