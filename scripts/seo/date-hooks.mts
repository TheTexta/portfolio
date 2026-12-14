import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { scan } from "./date-history.mjs";

const manifest = "lib/sitemap-dates.json";
const state = "scripts/seo/published.json";
const git = (...args: string[]) =>
  execFileSync("git", args, {
    encoding: "utf8",
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
    stdio: ["ignore", "pipe", "inherit"],
  });

function stage(merge: boolean) {
  const tree = git("write-tree").trim();
  const published = JSON.parse(git("show", `${tree}:${state}`));
  // Git supplies the committer clock (including GIT_COMMITTER_DATE).
  // Push validates against the final commit, including UTC midnight crossings.
  const time = git("var", "GIT_COMMITTER_IDENT").trim().split(" ").at(-2);
  assert(time && /^\d+$/.test(time), "No Git committer time");
  const { json, rows } = scan(process.cwd(), published, {
    pending: { tree, time },
  });
  for (const row of rows)
    for (const note of row.notes) console.log(`${row.page}: ${note}`);
  if (git("show", `${tree}:${manifest}`) === json) return;

  // Never sweep unstaged changes into a commit or overwrite a local edit.
  assert.equal(
    git("diff", "--name-only", "--", manifest),
    "",
    `Resolve unstaged changes to ${manifest} first`,
  );
  writeFileSync(manifest, json);
  git("add", "--", manifest);
  console.log(`Staged ${manifest}`);
  // `git merge` may already have frozen the tree before running its hook.
  // Leave MERGE_HEAD intact so ordinary git commit uses the corrected index.
  if (merge)
    throw Error("Merge needs updated dates. Finish with git commit --no-edit.");
}

function checkPush() {
  // Git supplies one line per ref: local name / SHA / remote name / SHA.
  // HEAD and the working tree need not be what is being pushed.
  const checked = new Set<string>();
  for (const line of readFileSync(0, "utf8").trim().split("\n")) {
    const [, head, remote] = line.split(" ");
    if (
      !remote?.startsWith("refs/heads/") ||
      /^0+$/.test(head) ||
      checked.has(head)
    )
      continue;
    assert(/^[0-9a-f]{40}$/.test(head));
    const published = JSON.parse(git("show", `${head}:${state}`));
    const { json } = scan(process.cwd(), published, { head });
    assert(
      git("show", `${head}:${manifest}`) === json,
      `Stale sitemap dates on ${remote} (${head.slice(0, 12)}). Check out that tip, review npm run seo:dates and make a correction commit with hooks enabled.`,
    );
    checked.add(head);
  }
}

try {
  if (process.argv[2] === "stage" || process.argv[2] === "merge")
    stage(process.argv[2] === "merge");
  else if (process.argv[2] === "push") checkPush();
  else throw Error("Unknown sitemap hook");
} catch (error) {
  console.error(
    "Sitemap hook:",
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
}
