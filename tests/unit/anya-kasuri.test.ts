import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { expect, it } from "vitest";
import {
  browserProjects,
  getProject,
  getProjectReturnHref,
  projectCatalog,
} from "@/app/components/projects/project-catalog";
import {
  advance,
  drawingSize,
  filmLayout,
  printGeometry,
  treatments,
} from "@/app/write-ups/anya-kasuri/_components/demo-model";
import sources from "@/public/projects/anya-kasuri/write-up/sources.json";

it("places Anya after bur1alrites in both the carousel and article list", () => {
  const ids = projectCatalog.filter((p) => p.writeUpHref).map((p) => p.id);
  expect(ids).toHaveLength(8);
  expect(new Set(ids).size).toBe(8);
  const i = ids.indexOf("anya-kasuri");
  expect(ids.slice(i - 1, i + 2)).toEqual([
    "bur1alrites",
    "anya-kasuri",
    "bot-or-not",
  ]);
  expect(browserProjects.map((p) => p.id)).toEqual([
    "grailed-plus",
    "photo-graph",
    "elliotmairet",
    "bur1alrites",
    "anya-kasuri",
    "nepobabiesruntheunderground",
  ]);
  const project = getProject("anya-kasuri");
  expect(project).toMatchObject({
    number: "09",
    liveHref: "https://anya-portfolio-liard.vercel.app/",
    sourceHref: "https://github.com/TheTexta/anya-portfolio",
    writeUpHref: "/write-ups/anya-kasuri",
  });
  expect(getProjectReturnHref(project)).toBe("/#project-anya-kasuri");
});

it("retains the authored header, evidence and demonstration placement", () => {
  const mdx = readFileSync("app/write-ups/anya-kasuri/write-up.mdx", "utf8");
  expect(mdx.match(/^# .+$/gm)).toEqual(["# {props.project.title}"]);
  expect(mdx.match(/<header data-write-up-header>/g)).toHaveLength(1);
  expect(mdx).toContain("<a href={props.project.liveHref}>Visit site</a>");
  expect(mdx).toContain("<a href={props.project.sourceHref}>View source</a>");
  expect(
    mdx.match(/^(?:## .+|<(?:FilmPairDemo|PrintDemo|ProjectPreview).*\/>)$/gm),
  ).toEqual([
    '<ProjectPreview projectId="anya-kasuri" />',
    "## Starting with a paragraph",
    "## Two ways to organise the same work",
    "## Fitting three films on a page",
    "<FilmPairDemo />",
    "## Choosing between stripes and marbling",
    "<PrintDemo />",
    "## How her name catches the light",
    "## One broadcast, two episodes",
  ]);
  expect(mdx).toContain("**3.06 GB**");
  expect(mdx).toContain(`/commit/${sources.speedRevision}`);
  for (const path of [
    "src/components/WorksEdition.astro#L137-L149",
    "src/assets/portfolio-wordmark.svg",
    "src/components/folded-stripes.frag#L112-L136",
    "docs/work-publishing.md#film-release--2026-12-08-utc",
  ])
    expect(mdx).toContain(`/blob/${sources.revision}/${path}`);
  expect(mdx).not.toMatch(
    /<script|<iframe|TODO|MediaPlaceholder|handoff|editorial notes/i,
  );
});

it("stacks portraits and strictly more than double-width pairs", () => {
  expect(filmLayout(2.35, 16 / 9)).toBe("row");
  expect(filmLayout(2.35, 9 / 16)).toBe("stack");
  expect(filmLayout(0.9, 1)).toBe("stack");
  expect(filmLayout(1, 2)).toBe("row");
  expect(filmLayout(3.001, 1.5)).toBe("stack");
});

it("advances a shared clock at 1:2 rates, clamping each active step", () => {
  expect(advance(2.8, "fast", 0)).toBe(2.8);
  expect(advance(2.8, "stripes", 100)).toBeCloseTo(2.85);
  expect(advance(2.8, "fast", 5000)).toBeCloseTo(2.9);
  expect(advance(advance(2.8, "slow", 80), "fast", 80)).toBeCloseTo(2.92);
  expect(treatments.fast.seed).toEqual([-0.62, 0.23, 0.63, -0.2]);
  expect(treatments.slow.seed).toEqual(treatments.fast.seed);
  expect(treatments.stripes.seed).toEqual([0, 0, 0, 0]);
});

it("maps the centred mask to a bounded drawing buffer", () => {
  expect(drawingSize(0, 10, 1)).toBeNull();
  expect(drawingSize(350, 175, 3)).toEqual({ width: 700, height: 350 });
  expect(drawingSize(1000, 500, 2)).toEqual({ width: 1344, height: 672 });
  const { visible, heading, bufferHeight } = printGeometry(1344, 672, true);
  expect(visible).toBeCloseTo(682 / 2400);
  expect(bufferHeight * visible).toBeCloseTo(672);
  expect(heading[0] + heading[2] / 2).toBeCloseTo(0.5);
  expect(heading[1] + heading[3] / 2).toBeCloseTo(0.5);
  expect(heading[3]).toBeCloseTo(0.29747, 4);
  expect(printGeometry(1344, 672, false).heading[0]).toBe(2);
});

it("matches all four local assets to their provenance", async () => {
  expect(Object.keys(sources.files).sort()).toEqual([
    "cover.webp",
    "folded-stripes.frag",
    "marbling.webp",
    "portfolio-wordmark.svg",
  ]);
  for (const [name, file] of Object.entries(sources.files)) {
    const bytes = readFileSync(`public/projects/anya-kasuri/write-up/${name}`);
    expect(bytes.length).toBe(file.bytes);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(file.sha256);
    if (name.endsWith(".webp"))
      expect(await sharp(bytes).metadata()).toMatchObject({
        format: "webp",
        width: 1344,
        height: name === "cover.webp" ? 600 : 672,
      });
  }
});
