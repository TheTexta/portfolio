import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { parseArgs } from "node:util";
import { PUBLIC_PAGES } from "@/lib/seo";
import { scan } from "./date-history.mjs";
import { checkout, exportSite, inputs, source } from "../nepobabies/source.mjs";

const manifest = "lib/sitemap-dates.json";
const state = "scripts/seo/published.json";

function bundle(head: string, json: string) {
  checkout();
  mkdirSync(".tmp", { recursive: true });
  const directory = mkdtempSync(".tmp/release-");
  const archive = `${directory}.tar`;
  try {
    execFileSync("git", ["archive", "-o", archive, head]);
    execFileSync("tar", ["-xf", archive, "-C", directory]);
    exportSite(head, directory);
  } finally {
    rmSync(archive, { force: true });
  }
  const target = `${directory}/${manifest}`;
  assert(
    readFileSync(`${directory}/lib/seo.ts`, "utf8").includes(`@/${manifest}`),
    "Release SHA must consume the manifest",
  );
  writeFileSync(target, json);
  console.log(`Prepared ${head} in ${directory}`);
  const dryRun = execFileSync(
    "vercel",
    [
      "deploy",
      "--dry",
      "--json",
      "--project",
      "portfolio",
      "--scope",
      "thetextas-projects",
    ],
    {
      cwd: directory,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  writeFileSync(`${directory}.upload.json`, dryRun);
  const upload: { path: string }[] = JSON.parse(dryRun).files;
  assert.deepEqual(
    upload
      .map(({ path }) => path)
      .filter((path) => path.startsWith(`${source}/`))
      .sort(),
    inputs.map((file) => `${source}/${file}`).sort(),
    "Upload must contain exactly the pinned Nepobabies inputs",
  );
  assert(
    upload.some(({ path }) => path === manifest),
    `Upload missing ${manifest}`,
  );
  assert.equal(readFileSync(target, "utf8"), json);
  console.log(
    `Verified ${manifest}. Review ${directory}.upload.json before approval.`,
  );
}

function main() {
  const { values } = parseArgs({
    options: {
      check: { type: "boolean" },
      prepare: { type: "boolean" },
      bundle: { type: "boolean" },
    },
  });
  assert(Object.keys(values).length <= 1, "Choose one date mode");
  const result = scan(process.cwd(), JSON.parse(readFileSync(state, "utf8")));
  console.log(`Candidate ${result.head} (committed source only)`);
  console.table(
    result.rows.map(({ page, previous, proposed, commit, reason }) => ({
      route: PUBLIC_PAGES[page].path,
      previous,
      proposed,
      commit: commit.slice(0, 12),
      reason,
    })),
  );
  for (const row of result.rows)
    for (const note of row.notes) console.log(`${row.page}: ${note}`);
  if (values.check) {
    assert.equal(
      readFileSync(manifest, "utf8"),
      result.json,
      "Stale sitemap dates: review npm run seo:dates -- --prepare",
    );
    for (const { page, proposed } of result.rows)
      assert.equal(
        PUBLIC_PAGES[page].lastModified,
        proposed,
        `Review date binding: ${page}`,
      );
  }
  if (values.prepare) writeFileSync(manifest, result.json);
  if (values.bundle) {
    execFileSync("git", [
      "diff",
      "--quiet",
      "HEAD",
      "--",
      state,
      "scripts/seo",
      "lib/seo.ts",
    ]);
    bundle(result.head, result.json);
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.table(
    Object.values(PUBLIC_PAGES).map(({ path, lastModified }) => ({
      path,
      prepared: lastModified,
    })),
  );
  console.error(
    "Candidate not verified. Keep prepared dates; check full first-parent history and release inputs.",
  );
  process.exitCode = 1;
}
