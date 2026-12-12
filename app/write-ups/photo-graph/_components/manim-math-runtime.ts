import { setMathJaxScriptUrl } from "manim-web";

let configured = false;

/** manim-web refuses configuration changes once either illustration starts math. */
export function configureManimMath() {
  if (configured) return;
  setMathJaxScriptUrl(null);
  configured = true;
}
