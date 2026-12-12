import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnimatePresence } from "framer-motion";
import { describe, expect, it } from "vitest";

import { AnimatedText } from "@/app/components/ui/animated-text";

describe("AnimatedText", () => {
  it("splits raw text into characters and keeps a complete screen-reader copy", () => {
    const markup = renderToStaticMarkup(
      createElement(AnimatedText, null, "Open 🌍"),
    );
    expect(markup).toMatch(/^<span>/);
    expect(markup).toContain('<span class="sr-only">Open 🌍</span>');
    expect(markup.match(/data-animated-text-character/g)).toHaveLength(6);
    expect(markup.match(/aria-hidden="true"/g)).toHaveLength(6);
    expect(markup.match(/display:none/g)).toHaveLength(6);
    expect(markup).not.toContain("opacity:");
  });

  it("accepts numeric text", () => {
    const markup = renderToStaticMarkup(createElement(AnimatedText, null, 42));
    expect(markup).toContain('<span class="sr-only">42</span>');
    expect(markup.match(/data-animated-text-character/g)).toHaveLength(2);
  });

  it("respects the parent's initial=false for visible server-rendered text", () => {
    const markup = renderToStaticMarkup(
      createElement(
        AnimatePresence,
        { initial: false },
        createElement(AnimatedText, null, "Visible"),
      ),
    );
    expect(markup).not.toContain("display:none");
    expect(markup.match(/display:inline/g)).toHaveLength(7);
  });
});
