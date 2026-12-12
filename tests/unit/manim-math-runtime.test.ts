import { describe, expect, it, vi } from "vitest";
const configure = vi.hoisted(() => vi.fn());
vi.mock("manim-web", () => ({ setMathJaxScriptUrl: configure }));
import { configureManimMath } from "@/app/write-ups/photo-graph/_components/manim-math-runtime";

describe("shared Manim mathematical runtime", () => {
  it("disables CDN fallback once before either scene starts, never reconfiguring the loading runtime", () => {
    configureManimMath();
    configureManimMath();
    expect(configure).toHaveBeenCalledExactlyOnceWith(null);
  });
});
