import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { contentReader, pages, type Page } from "./page-content.mjs";

export type Publication = {
  sha: string;
  dates: Record<Exclude<Page, "anyaKasuri">, string> & { anyaKasuri?: string };
  overrides: {
    page: Page;
    sha: string;
    action: "include" | "exclude" | "published";
    date?: string;
    reason: string;
  }[];
};

function checkDate(date?: string) {
  assert(
    date &&
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      new Date(date).toISOString().slice(0, 10) === date,
    `Invalid UTC date: ${date}`,
  );
}

export function scan(
  cwd: string,
  published: Publication,
  candidate: { head?: string; pending?: { tree: string; time: string } } = {},
) {
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd,
      env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 16 * 1024 * 1024,
    });
  const { sha, dates, overrides } = published;
  assert(/^[0-9a-f]{40}$/.test(sha));
  assert.equal(
    git("rev-parse", "--show-prefix").trim(),
    "",
    "Run at the Git checkout root",
  );
  assert.equal(
    git("rev-parse", "--is-shallow-repository").trim(),
    "false",
    "Shallow checkout: full history required",
  );
  const head = candidate.head ?? git("rev-parse", "HEAD").trim();
  assert(/^[0-9a-f]{40}$/.test(head), "Expected a commit SHA");
  const history = git(
    "log",
    "--first-parent",
    "--reverse",
    "--format=%H %ct %P",
    `${sha}..${head}`,
  )
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split(" "));
  assert.equal(
    history[0]?.[2] ?? head,
    sha,
    "Published SHA is not on the first-parent chain",
  );
  const commits = new Set([sha, ...history.map(([id]) => id)]);
  const decisions = new Map<string, Publication["overrides"][number]>();
  for (const item of overrides) {
    const id = `${item.page}:${item.sha}`;
    assert(
      pages.includes(item.page) && commits.has(item.sha) && !decisions.has(id),
      `Unknown or duplicate decision: ${id}`,
    );
    assert(
      item.reason.trim() &&
        ["include", "exclude", "published"].includes(item.action),
      `Review override: ${id}`,
    );
    if (item.action === "published") checkDate(item.date);
    else
      assert(
        !item.date && item.sha !== sha,
        "Use a verified publication date for baseline corrections",
      );
    decisions.set(id, item);
  }

  const blobs = new Map<string, string>();
  const read = contentReader((oid) => {
    if (!blobs.has(oid)) blobs.set(oid, git("cat-file", "blob", oid));
    return blobs.get(oid)!;
  });
  function snapshot(commit: string) {
    const files = new Map<string, string>();
    for (const line of git(
      "ls-tree",
      "-rz",
      commit,
      "--",
      "app/(portfolio)",
      "app/grailed-plus",
      "app/components",
      "app/write-ups",
      "lib/seo.ts",
      "lib/site-config.ts",
      "lib/elliot-mairet",
      "lib/photo-graph",
      "lib/discord-shoot-manager",
      "public/projects",
    ).split("\0")) {
      if (!line) continue;
      const [info, file] = line.split("\t");
      files.set(file, info.split(" ")[2]);
    }
    return read(files);
  }
  const original = snapshot(sha);
  assert.deepEqual(
    Object.keys(dates).sort(),
    pages.filter((_, i) => original[i] !== null).sort(),
    "Review published pages",
  );
  Object.values(dates).forEach(checkDate);
  let previous = original;
  const candidates = pages.map((page) => ({
    page,
    previous: dates[page],
    proposed: dates[page],
    commit: sha,
    reason: "published",
    notes: [] as string[],
  }));
  const sections = ["body", "catalogue", "metadata", "media"] as const;
  // A hook can compare the index tree to HEAD without creating a commit.
  // Only real commits above are eligible for publication overrides.
  if (candidate.pending)
    history.push([candidate.pending.tree, candidate.pending.time]);
  for (const [id, time] of [[sha, "0"], ...history]) {
    const current = id === sha ? original : snapshot(id);
    candidates.forEach((row, i) => {
      const item = decisions.get(`${row.page}:${id}`);
      const page = current[i];
      const prior = previous[i];
      const baseline = original[i];
      if (!page) {
        assert(!prior && !item, `Missing page: ${row.page} at ${id}`);
        return;
      }
      assert(
        prior || item?.action !== "exclude",
        `Cannot exclude introduction of ${row.page}`,
      );
      const changed = sections.filter((k) => page[k] !== prior?.[k]);
      const ambiguous = page.review !== prior?.review;
      if (item)
        row.notes.push(
          `${id.slice(0, 8)} ${item.action} ${item.date ?? ""} ${item.reason}`,
        );
      if (item?.action === "exclude") return;
      if (!item && !changed.length) {
        if (ambiguous)
          row.notes.push(`${id.slice(0, 8)} review component logic`);
        return;
      }
      const reverted =
        baseline && sections.every((k) => page[k] === baseline[k]);
      if (!item && reverted) {
        row.proposed = dates[row.page];
        row.commit = sha;
        row.reason = "matches published content";
      } else {
        row.proposed =
          item?.date ??
          new Date(Number(time) * 1000).toISOString().slice(0, 10);
        row.commit = id;
        row.reason =
          item?.reason ?? (prior ? changed.join(", ") : "first appearance");
      }
    });
    previous = current;
  }
  const rows = candidates.filter((_, i) => previous[i] !== null);
  for (const row of rows) checkDate(row.proposed);
  const manifest = Object.fromEntries(
    rows.map((row) => [row.page, row.proposed]),
  );
  return { head, rows, json: JSON.stringify(manifest, null, 2) + "\n" };
}
