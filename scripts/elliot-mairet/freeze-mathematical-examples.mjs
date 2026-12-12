import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import ts from "typescript";
import { format } from "prettier";

// Explicit offline fixture preparation. No environment, database or HTTP access.
const root = fileURLToPath(new URL("../../", import.meta.url));
const owner = path.resolve(root, process.argv[2] ?? "../elliotmairet");
const check = process.argv.includes("--check");
const revision = "aef9eb2cc1cde3b9c79e738fd27ed34ddc03c74a";
const destination = path.join(
  root,
  "public/projects/elliot-mairet/mathematical-examples/v1",
);
const sha = (data) => createHash("sha256").update(data).digest("hex");
const sourcesSha256 = {};
async function pinned(file) {
  const bytes = execFileSync("git", ["show", `${revision}:${file}`], {
    cwd: owner,
  });
  assert.deepEqual(
    await readFile(path.join(owner, file)),
    bytes,
    `Source pin differs: ${file}`,
  );
  sourcesSha256[file] = sha(bytes);
  return bytes.toString();
}
const url = (file) => pathToFileURL(path.join(owner, file)).href;
const moduleFrom = async (code) =>
  import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
function insertOnce(source, match, replacement) {
  assert.equal(
    source.split(match).length,
    2,
    `Instrumentation anchor changed: ${match}`,
  );
  return source.replace(match, replacement);
}
let extractor = await pinned("lib/palette/mmcq-vibrant.js");
await pinned("lib/palette/oklab-k-medoids.js");
await pinned("lib/palette/analyse-buffer.ts");
extractor = extractor.replace(
  '"./oklab-k-medoids.js"',
  JSON.stringify(url("lib/palette/oklab-k-medoids.js")),
);
extractor +=
  "\nexport const recordedTrace={candidates:[],selections:[],winner:null};\n";
extractor = insertOnce(
  extractor,
  "const all = candidates(observed);",
  `const all = candidates(observed);
  recordedTrace.candidates=all.map(c=>({hex:'#'+c.rgb.map(n=>n.toString(16).padStart(2,'0')).join(''),oklab:c.oklab,count:c.count}));`,
);
extractor = insertOnce(
  extractor,
  "if (score > best) { best = score; chosen = index; }",
  `if (score > best) {
  recordedTrace.winner={hex:'#'+colour.rgb.map(n=>n.toString(16).padStart(2,'0')).join(''),score,separation,coverage};
  best = score; chosen = index;
}`,
);
extractor = insertOnce(
  extractor,
  "selected.push(colour);",
  "selected.push(colour); recordedTrace.selections.push({...recordedTrace.winner});",
);
const instrumented = await moduleFrom(extractor);
const original = await readFile(
  path.join(root, ".tmp/elliot-palette/20261025-DSCF7395.jpg"),
);
assert.equal(
  sha(original),
  "5b97617812228c5504fca3004f675b84a9c51d652ea6753b484c0223fde37442",
);
const { data, info } = await sharp(original)
  .rotate()
  .resize({ width: 256, height: 256, fit: "inside", withoutEnlargement: true })
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const pixels = [];
for (let i = 0; i < data.length; i += info.channels)
  if (data[i + 3] > 200) pixels.push([...data.subarray(i, i + 3)]);
const palette = instrumented.extractMmcqVibrantPalette(pixels);
const production = await import(url("lib/palette/mmcq-vibrant.js"));
const colourMath = await import(url("lib/palette/oklab-k-medoids.js"));
assert.deepEqual(palette, production.extractMmcqVibrantPalette(pixels));
const existing = JSON.parse(
  await readFile(
    path.join(
      root,
      "public/projects/elliot-mairet/palette-extraction/mmcq-v1/recording.json",
    ),
    "utf8",
  ),
);
assert.deepEqual(
  palette.map((c) => ({
    hex: "#" + c.rgb.map((n) => n.toString(16).padStart(2, "0")).join(""),
    oklab: c.oklab,
    weight: c.weight,
  })),
  existing.palette.map(({ hex, oklab, weight }) => ({ hex, oklab, weight })),
);
// Locate the highlighted candidate in the verified analysis raster, not its WebP.
const focusRgb = palette[0].rgb;
let focusOffset = -1;
for (let offset = 0; offset < data.length; offset += info.channels) {
  if (
    focusRgb.every((channel, i) => channel === data[offset + i]) &&
    data[offset + 3] > 200
  ) {
    focusOffset = offset / info.channels;
    break;
  }
}
assert.ok(focusOffset >= 0, "The highlighted candidate must be a real pixel.");
const pixelFocus = {
  hex: existing.palette[0].hex,
  rgb: focusRgb,
  x: focusOffset % info.width,
  y: Math.floor(focusOffset / info.width),
  width: info.width,
  height: info.height,
  sampleSha256: sha(data),
  originalSha256: sha(original),
};

let planner = await pinned("lib/photographs/plan-colour-masonry.ts");
await pinned("lib/photographs/masonry-geometry.ts");
planner = planner
  .replace(
    '"../palette/oklab-k-medoids.js"',
    JSON.stringify(url("lib/palette/oklab-k-medoids.js")),
  )
  .replace(
    '"./masonry-geometry.ts"',
    JSON.stringify(url("lib/photographs/masonry-geometry.ts")),
  );
planner += "\nexport {context,colourProfile,paletteDistance,hueDistance};\n";
const plannerModule = await moduleFrom(
  ts.transpileModule(planner, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText,
);
const cacheRoot = path.join(owner, ".next/cache/fetch-cache");
const cacheNames = [
  "8cadbc623bed4e2eafeffb8de0cb94451618cd85f36d36da600e291e38f26f52",
  "40d57676fdc5822bd9f7100652a0c2b5f980a688f42387f389d07e624e4074ea",
];
const cache = await Promise.all(
  cacheNames.map((file) => readFile(path.join(cacheRoot, file))),
);
const [catalogue, colours] = cache.map((bytes) =>
  JSON.parse(JSON.parse(bytes.toString()).data.body),
);
const previews = path.join(
  owner,
  ".local/photograph-labeling/2026-10-30-catalogue-gpt-6.1-sol-v2/previews",
);
const photoByName = new Map(catalogue.map((photo) => [photo.filename, photo]));
const makePhoto = (filename) => {
  const photo = photoByName.get(filename);
  assert.ok(photo, `Missing public photograph: ${filename}`);
  const palette = colours
    .filter((colour) => colour.photographId === photo.id)
    .sort((a, b) => a.rank - b.rank);
  assert.ok(
    palette.length > 0 && palette.every((c) => c.featureSpace === "oklab"),
  );
  const total = palette.reduce((sum, c) => sum + c.weight, 0);
  return {
    filename,
    src: `/projects/elliot-mairet/mathematical-examples/v1/${photo.id}.webp`,
    width: photo.width,
    height: photo.height,
    alt: photo.altText || photo.title || filename,
    palette: palette.map((c) => ({
      hex: c.hex,
      oklab: c.lightness === undefined ? [] : [c.lightness, c.axisA, c.axisB],
      weight: c.weight / total,
    })),
    group: -1,
  };
};
let names = [
  "20261025-DSCF7395.jpg",
  "20260920-DSCF3019.jpg",
  "20261008-DSCF4195.jpg",
  "20261013-DSCF5954.jpg",
  "20261008-DSCF4259.jpg",
  "R1-03615-0024.JPG",
  "20261011-DSCF5813.jpg",
  "20261010-DSCF5714.jpg",
  "20261010-DSCF5721.jpg",
];
// A real fourth warm image lets the same gate succeed while the area gate fails.
const firstState = plannerModule.context(names.map(makePhoto));
const warm = firstState.groups.find((group) =>
  group.some((entry) => entry.item.filename === names[4]),
);
assert.ok(warm && warm.length > 1);
const seedProfile = warm[0].profile;
const warmArea = warm.reduce(
  (sum, entry) => sum + entry.item.height / entry.item.width,
  0,
);
let extra;
let areaCandidateName;
for (const photo of catalogue) {
  if (names.includes(photo.filename)) continue;
  try {
    await access(path.join(previews, `${photo.id}.jpg`));
  } catch {
    continue;
  }
  const item = makePhoto(photo.filename);
  const profile = plannerModule.colourProfile(item.palette);
  const hue = plannerModule.hueDistance(seedProfile, profile);
  const score =
    plannerModule.paletteDistance(seedProfile, profile) + hue * 0.12;
  if (hue < 0.28 && score < 0.15 && warmArea + item.height / item.width > 3.5) {
    const trial = [...names.slice(0, 3), photo.filename, ...names.slice(4)].map(
      makePhoto,
    );
    const state = plannerModule.context(trial);
    const group = state.groups.find((g) =>
      g.some((entry) => entry.item.filename === names[4]),
    );
    if (group?.length > 1) {
      const groupArea = group.reduce(
        (sum, entry) => sum + entry.item.height / entry.item.width,
        0,
      );
      const excluded = state.entries.find((entry) => {
        const h = plannerModule.hueDistance(group[0].profile, entry.profile);
        const d =
          plannerModule.paletteDistance(group[0].profile, entry.profile) +
          h * 0.12;
        return (
          entry.group > group[0].group &&
          entry.index > group[0].index &&
          h < 0.28 &&
          d < 0.15 &&
          groupArea + entry.item.height / entry.item.width > 3.5
        );
      });
      if (excluded) {
        extra = photo.filename;
        areaCandidateName = excluded.item.filename;
        break;
      }
    }
  }
}
assert.ok(extra, "No genuine area-budget rejection found");
names[3] = extra;
const photos = names.map(makePhoto);
const state = plannerModule.context(photos);
const groups = state.groups.map((group) =>
  group.map((entry) => names.indexOf(entry.item.filename)),
);
groups.forEach((group, i) =>
  group.forEach((index) => {
    photos[index].group = i;
  }),
);
const warmGroup = groups.find((group) => group.includes(4));
const seed = warmGroup[0];
const seedEntry = state.entries.find((e) => e.item.filename === names[seed]);
const comparisons = photos.map((photo, candidate) => {
  const profile = plannerModule.colourProfile(photo.palette);
  const distance = plannerModule.paletteDistance(seedEntry.profile, profile);
  const hueDistance = plannerModule.hueDistance(seedEntry.profile, profile);
  const score = distance + hueDistance * 0.12;
  return {
    candidate,
    distance,
    hueDistance,
    score,
    eligible: profile.chroma > 0.012 && hueDistance < 0.28 && score < 0.15,
  };
});
const accepted = warmGroup.find((index) => index !== seed);
const rejected = comparisons.find(
  (row) => !row.eligible && photos[row.candidate].group >= 0,
).candidate;
const areaCandidate = names.indexOf(areaCandidateName);
const area = warmGroup.reduce(
  (sum, i) => sum + photos[i].height / photos[i].width,
  0,
);
assert.ok(
  comparisons[areaCandidate].eligible && !warmGroup.includes(areaCandidate),
);
const columns = plannerModule.planColourMasonry(photos, 3);
assert.deepEqual(
  plannerModule.planColourMasonry([...photos].reverse(), 3),
  columns,
);
const geometryModule = await import(url("lib/photographs/masonry-geometry.ts"));
const indexed = columns.map((column) =>
  column.map((photo) => names.indexOf(photo.filename)),
);
const geometry = geometryModule.masonryGeometry(photos, indexed);
const scale = Math.min(118, 316 / Math.max(...geometry.heights));
const startX = (400 - (3 + 2 * geometryModule.masonryGap) * scale) / 2;
const positions = photos.map((photo, index) => {
  const position = geometry.positions.get(index);
  return {
    x: startX + position.column * (1 + geometryModule.masonryGap) * scale,
    y: 12 + position.top * scale,
    width: scale,
    height: (photo.height / photo.width) * scale,
  };
});
const diagnostics = plannerModule.inspectColourMasonry(columns);
assert.equal(diagnostics.disconnectedBlobs, 0);
const fixture = {
  snapshot: {
    date: "2026-11-26",
    sourceRevision: revision,
    sourcesSha256,
    note: "Offline reproduction from pinned source; cached public catalogue metadata and local display previews. Original-analysis palettes are not recomputed from previews. Initial contact sheet and animated transitions are explanatory; final three-column positions come from running the actual planner on these nine inputs.",
    originalSha256: sha(original),
    cacheSha256: cache.map(sha),
    previewSources: photos.map((photo) => ({
      filename: photo.filename,
      previewSha256: null,
      pageUrl: `https://elliotmairet.com/gallery/${encodeURIComponent(photo.filename)}`,
    })),
  },
  extraction: {
    candidates: instrumented.recordedTrace.candidates,
    selections: instrumented.recordedTrace.selections,
    populations: palette.map((c) => Math.round(c.weight * pixels.length)),
    sampleCount: pixels.length,
    samples: existing.tiles
      .filter((_, i) => i % 3 === 0)
      .map((tile) => ({
        hex: tile.hex,
        oklab: colourMath.rgbToOklab(
          [1, 3, 5].map((offset) =>
            parseInt(tile.hex.slice(offset, offset + 2), 16),
          ),
        ),
        group: tile.group,
      })),
  },
  clustering: {
    photos,
    columns: indexed,
    positions,
    groups,
    seed,
    accepted,
    rejected,
    comparisons,
    area,
    areaCandidate,
    extendedArea:
      area + photos[areaCandidate].height / photos[areaCandidate].width,
    diagnostics: {
      disconnectedBlobs: diagnostics.disconnectedBlobs,
      columnSpread: diagnostics.columnSpread,
      blobCount: diagnostics.blobCount,
    },
  },
};
if (!check) await mkdir(destination, { recursive: true });
for (let i = 0; i < photos.length; i++) {
  const photo = photoByName.get(photos[i].filename);
  const bytes = await readFile(path.join(previews, `${photo.id}.jpg`));
  fixture.snapshot.previewSources[i].previewSha256 = sha(bytes);
  const output = await sharp(bytes)
    .resize({ width: 480, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
  const target = path.join(destination, `${photo.id}.webp`);
  if (check) assert.deepEqual(await readFile(target), output);
  else await writeFile(target, output);
}
const json = await format(JSON.stringify(fixture), { parser: "json" });
if (check)
  assert.equal(
    await readFile(path.join(destination, "fixture.json"), "utf8"),
    json,
  );
else await writeFile(path.join(destination, "fixture.json"), json);
const focusJson = await format(JSON.stringify(pixelFocus), { parser: "json" });
const focusPath = path.join(destination, "pixel-focus.json");
if (check) assert.equal(await readFile(focusPath, "utf8"), focusJson);
else await writeFile(focusPath, focusJson);
console.log(
  `${check ? "Verified" : "Recorded"} ${pixels.length} pixels, ${fixture.extraction.candidates.length} candidates, ${photos.length} photographs, ${groups.length} connected patches. Area ${area.toFixed(6)} + candidate = ${fixture.clustering.extendedArea.toFixed(6)}.`,
);
