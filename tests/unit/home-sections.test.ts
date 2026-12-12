import { describe, expect, it } from "vitest";
import { getPredominantHomeSection, HOME_SECTIONS } from "@/lib/home-sections";

describe("predominant homepage section", () => {
  it("compares visible pixels rather than section intersection ratios", () => {
    expect(
      getPredominantHomeSection(
        [
          { id: "landing-page", top: -100, bottom: 600 },
          { id: "projects", top: 600, bottom: 800 },
        ],
        { top: 32, bottom: 800 },
        "projects",
      ),
    ).toBe("landing-page");
  });

  it("excludes the part hidden underneath the sticky header", () => {
    expect(
      getPredominantHomeSection(
        [
          { id: "projects", top: -500, bottom: 420 },
          { id: "about", top: 420, bottom: 1000 },
        ],
        { top: 64, bottom: 800 },
        "projects",
      ),
    ).toBe("about");
  });

  it.each(["projects", "about"] as const)(
    "retains %s when the two visible areas are equal",
    (previous) => {
      expect(
        getPredominantHomeSection(
          [
            { id: "projects", top: -100, bottom: 416 },
            { id: "about", top: 416, bottom: 1200 },
          ],
          { top: 32, bottom: 800 },
          previous,
        ),
      ).toBe(previous);
    },
  );

  it("switches as soon as another section has more visible space", () => {
    expect(
      getPredominantHomeSection(
        [
          { id: "projects", top: -100, bottom: 415 },
          { id: "about", top: 415, bottom: 1200 },
        ],
        { top: 32, bottom: 800 },
        "projects",
      ),
    ).toBe("about");
  });

  it("handles large scroll jumps without visiting intermediate sections", () => {
    expect(
      getPredominantHomeSection(
        [
          { id: "landing-page", top: -2000, bottom: -1000 },
          { id: "projects", top: -1000, bottom: -100 },
          { id: "about", top: -100, bottom: 200 },
          { id: "contact", top: 200, bottom: 900 },
        ],
        { top: 32, bottom: 800 },
        "landing-page",
      ),
    ).toBe("contact");
  });

  it("keeps the last section when no section has visible area", () => {
    expect(
      getPredominantHomeSection(
        [{ id: "projects", top: 1000, bottom: 2000 }],
        { top: 32, bottom: 800 },
        "about",
      ),
    ).toBe("about");
  });

  it("remeasures the winner after a viewport resize", () => {
    const sections = [
      { id: "projects" as const, top: -100, bottom: 400 },
      { id: "about" as const, top: 400, bottom: 1200 },
    ];
    expect(
      getPredominantHomeSection(sections, { top: 32, bottom: 600 }, "projects"),
    ).toBe("projects");
    expect(
      getPredominantHomeSection(
        sections,
        { top: 32, bottom: 1000 },
        "projects",
      ),
    ).toBe("about");
  });

  it("uses real homepage destinations rather than inventing section routes", () => {
    expect(HOME_SECTIONS.map(({ href }) => href)).toEqual([
      "/",
      "/#projects",
      "/#about",
      "/#contact",
    ]);
  });
});
