import "server-only";
import recording from "@/public/projects/elliot-mairet/palette-extraction/mmcq-v1/recording.json";
import example from "@/public/projects/elliot-mairet/mathematical-examples/v1/fixture.json";
import pixelFocus from "@/public/projects/elliot-mairet/mathematical-examples/v1/pixel-focus.json";
import MathematicalDemo from "./mathematical-demo";
import {
  createClusterMath,
  createVectorMath,
  renderFormula,
} from "./demonstration-math";

const arrow = renderFormula(String.raw`\longrightarrow`);

/** Static LaTeX/MathML and frozen data; no runtime catalogue or sibling imports. */
export function PaletteVectors() {
  return (
    <MathematicalDemo
      kind="vectors"
      example={example}
      recording={recording}
      pixelFocus={pixelFocus}
      math={createVectorMath(example, recording.palette, pixelFocus)}
      arrow={arrow}
    />
  );
}

export function ColourClustering() {
  return (
    <MathematicalDemo
      kind="clustering"
      example={example}
      recording={recording}
      math={createClusterMath(example)}
      arrow={arrow}
    />
  );
}
