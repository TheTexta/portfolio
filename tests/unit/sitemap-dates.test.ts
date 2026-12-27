import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it, onTestFinished } from "vitest";
import { PUBLIC_PAGES } from "@/lib/seo";
import { scan, type Publication } from "@/scripts/seo/date-history.mjs";
import { article, articleLinks, pages } from "@/scripts/seo/page-content.mjs";

const earlierDates = {
  nepobabies: "2026-12-12",
  portfolio: "2026-12-12",
  photoGraph: "2026-12-13",
  elliotMairet: "2026-12-12",
  bur1alrites: "2026-12-12",
  portfolioDesign: "2026-12-12",
  grailedPlusEngineering: "2026-11-23",
  tvmDiscordBot: "2026-11-23",
  botOrNot: "2026-11-23",
  grailedPlus: "2026-11-23",
};
const dates = { ...earlierDates, anyaKasuri: "2026-12-13" };
const anyaEntry = "app/(portfolio)/write-ups/anya-kasuri/page.tsx";
const anyaArticle = "app/write-ups/anya-kasuri/write-up.mdx";
const earlierRegistry = () =>
  text("lib/seo.ts").replace(/  anyaKasuri: \{[\s\S]*?\n  \},/, "");
const elliot = "app/write-ups/elliot-mairet/write-up.mdx";
const catalog = "app/components/projects/project-catalog.ts";
const install =
  "app/components/projects/grailed-plus/grailed-plus-install-page.tsx";
const demo =
  "app/write-ups/elliot-mairet/_components/colour-demonstrations.tsx";
const home = "app/components/home-page-content.tsx";
const text = (file: string) => readFileSync(file, "utf8");

function fixture(beforeAnya = false) {
  const root = mkdtempSync(join(tmpdir(), "sitemap-"));
  onTestFinished(() => rmSync(root, { force: true, recursive: true }));
  const cwd = join(root, "source");
  mkdirSync(cwd);
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_AUTHOR_NAME: "Fixture",
        GIT_AUTHOR_EMAIL: "test@example.invalid",
        GIT_COMMITTER_NAME: "Fixture",
        GIT_COMMITTER_EMAIL: "test@example.invalid",
        GIT_AUTHOR_DATE: "2025-01-01T00:00:00Z",
        GIT_COMMITTER_DATE: when,
      },
    }).trim();
  let when = "2026-12-13T22:00:00Z";
  function commit(time: string, merge?: string) {
    when = time;
    git("add", ".");
    if (merge) git("merge", "--no-ff", merge, "-m", "merge");
    else git("commit", "-qm", "fixture");
    return git("rev-parse", "HEAD");
  }
  function write(file: string, value: string) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), value);
  }
  git("init", "-q", "-b", "main");
  for (const file of [
    catalog,
    "app/components/projects/project-routes.ts",
    "lib/seo.ts",
    "lib/site-config.ts",
    install,
    home,
  ])
    write(file, text(file));
  for (const page of pages) {
    if (page === "nepobabies") {
      write("vendor/nepobabies", "first pin");
      continue;
    }
    if (beforeAnya && page === "anyaKasuri") continue;
    const { path } = PUBLIC_PAGES[page];
    const entry = join(
      page === "grailedPlus" ? "app" : "app/(portfolio)",
      path,
      "page.tsx",
    );
    write(entry, text(entry));
    if (path.startsWith("/write-ups/")) {
      const mdx = `app${path}/write-up.mdx`;
      write(mdx, text(mdx));
    }
  }
  write(demo, "export const Demo = () => <p>Three colours</p>;");
  if (beforeAnya) write("lib/seo.ts", earlierRegistry());
  const state: Publication = {
    sha: commit(when),
    dates: beforeAnya ? earlierDates : dates,
    overrides: [],
  };
  const report = () => scan(cwd, state);
  const proposed = () => JSON.parse(report().json);
  return {
    cwd,
    git,
    commit,
    write,
    state,
    report,
    proposed,
    setTime: (time: string) => {
      when = time;
    },
  };
}

it(
  "dates only registered pages, from first appearance in a pending or committed tree",
  { timeout: 30000 },
  () => {
    const { cwd, git, commit, write, state, proposed } = fixture(true);
    write("docs/plan.md", "planning");
    const old = commit("2026-12-14T12:00:00Z");
    write("lib/seo.ts", text("lib/seo.ts"));
    write(anyaEntry, text(anyaEntry));
    write(anyaArticle, text(anyaArticle));
    expect(proposed()).toEqual(earlierDates);
    expect(() => scan(cwd, { ...state, dates })).toThrow(/published pages/);
    const pending = () =>
      scan(cwd, state, {
        pending: {
          tree: git("write-tree"),
          time: String(Date.parse("2026-12-15T00:00:00Z") / 1000),
        },
      });
    git("add", "lib/seo.ts");
    expect(pending).toThrow(/missing page/);
    git("add", anyaEntry);
    expect(pending).toThrow(/article import/);
    git("add", anyaArticle);
    expect(JSON.parse(pending().json)).toEqual({
      ...earlierDates,
      anyaKasuri: "2026-12-15",
    });
    commit("2026-12-15T23:30:00-05:00");
    expect(proposed()).toEqual({ ...earlierDates, anyaKasuri: "2026-12-16" });
    expect(JSON.parse(scan(cwd, state, { head: old }).json)).toEqual(
      earlierDates,
    );
    const media = "public/projects/anya-kasuri/write-up/";
    write(media + "folded-stripes.frag", "shader");
    commit("2026-12-17T00:00:00Z");
    expect(proposed()).toEqual({ ...earlierDates, anyaKasuri: "2026-12-17" });
    write(media + "portfolio-wordmark.svg", "mask");
    commit("2026-12-18T00:00:00Z");
    write(elliot, text(elliot) + "\nAn unrelated change.\n");
    write("docs/plan.md", "revision");
    commit("2026-12-19T00:00:00Z");
    expect(proposed()).toEqual({
      ...earlierDates,
      anyaKasuri: "2026-12-18",
      elliotMairet: "2026-12-19",
    });
    write("lib/seo.ts", earlierRegistry());
    commit("2026-12-20T00:00:00Z");
    expect(proposed).toThrow(/Missing page: anyaKasuri/);
  },
);

it("requires a matching published registry and restores the verified date on reversion", () => {
  const { cwd, state, write, commit, proposed } = fixture();
  expect(() => scan(cwd, { ...state, dates: earlierDates })).toThrow(
    /published pages/,
  );
  write(anyaArticle, text(anyaArticle) + "\nNew evidence\n");
  commit("2026-12-14T00:00:00Z");
  expect(proposed()).toEqual({ ...dates, anyaKasuri: "2026-12-14" });
  write(anyaArticle, text(anyaArticle));
  commit("2026-12-15T00:00:00Z");
  expect(proposed()).toEqual(dates);
  write(
    "lib/seo.ts",
    text("lib/seo.ts").replace("anyaKasuri: {", "unknown: {"),
  );
  commit("2026-12-16T00:00:00Z");
  expect(proposed).toThrow(/page mapping/);
});

it("dates only the embedded site when its Git pointer changes", () => {
  const { write, commit, proposed } = fixture();
  write("vendor/nepobabies", "new pin");
  commit("2026-12-14T00:00:00Z");
  expect(proposed()).toEqual({ ...dates, nepobabies: "2026-12-14" });
});

it("dates the homepage alone when the carousel artwork changes", () => {
  const { write, commit, proposed } = fixture();
  write("public/projects/posters/anya-kasuri.webp", "new print");
  commit("2026-12-16T00:00:00Z");
  expect(proposed()).toEqual({
    ...dates,
    portfolio: "2026-12-16",
  });
});

it("covers exactly the registry and actual MDX project destinations", () => {
  expect(Object.keys(articleLinks).sort()).toEqual(
    Object.keys(PUBLIC_PAGES).sort(),
  );
  for (const key of pages) {
    const { path } = PUBLIC_PAGES[key];
    if (!path.startsWith("/write-ups/")) continue;
    const links = [
      ...text(`app${path}/write-up.mdx`).matchAll(/props\.project\.(\w+Href)/g),
    ].map((m) => m[1]);
    expect(articleLinks[key].toSorted()).toEqual([...new Set(links)].sort());
  }
});

it(
  "prepares only staged content and verifies the actual outgoing branch with ordinary Git",
  { timeout: 60_000 },
  () => {
    const { cwd, git, commit, write, state, setTime } = fixture();
    const manifest = "lib/sitemap-dates.json";
    const remote = join(cwd, "../remote.git");
    const read = (ref = "HEAD") =>
      JSON.parse(git("show", `${ref}:${manifest}`));
    cpSync(".githooks", join(cwd, ".githooks"), { recursive: true });
    cpSync("scripts/seo", join(cwd, "scripts/seo"), { recursive: true });
    symlinkSync(
      join(process.cwd(), "node_modules"),
      join(cwd, "node_modules"),
      "dir",
    );
    write(".gitignore", "/node_modules\n");
    write("scripts/seo/published.json", JSON.stringify(state));
    write(
      manifest,
      JSON.stringify(
        Object.fromEntries(pages.map((key) => [key, dates[key]])),
        null,
        2,
      ) + "\n",
    );
    const start = commit("2026-12-14T00:00:00Z");
    git("init", "-q", "--bare", "-b", "main", remote);
    git("remote", "add", "origin", remote);
    git("config", "--local", "core.hooksPath", ".githooks");
    setTime("2026-12-14T19:01:00-05:00");
    write(elliot, text(elliot) + "\nA new worked example.\n");
    git("add", elliot);
    write(home, text(home).replace("About</", "Unstaged</"));
    git("commit", "-qm", "article");
    const articleTip = git("rev-parse", "HEAD");
    const changed = { ...dates, elliotMairet: "2026-12-15" };
    expect(read()).toEqual(changed);
    expect(git("diff", "--name-only")).toBe(home);
    expect(git("diff", "--name-only", start, "HEAD").split("\n")).toEqual([
      elliot,
      manifest,
    ]);
    write(home, text(home));
    write("app/globals.css", "p { color: blue; }");
    commit("2026-12-16T00:00:00Z");
    expect(read()).toEqual(changed);
    git("push", "-u", "origin", "main");
    expect(read("origin/main")).toEqual(changed);
    setTime("2026-12-17T00:00:00Z");
    git("revert", "--no-edit", articleTip);
    git("push");
    expect(read("origin/main")).toEqual(dates);
    expect(git("rev-list", "--count", `${start}..origin/main`)).toBe("3");
    expect(git("status", "--porcelain")).toBe("");

    git("switch", "-qc", "stale");
    git("config", "--unset", "core.hooksPath");
    write(elliot, text(elliot) + "\nUnprepared content\n");
    commit("2026-12-18T00:00:00Z");
    git("switch", "-q", "main");
    git("config", "--local", "core.hooksPath", ".githooks");
    expect(() => git("push", "origin", "stale")).toThrow(/Stale sitemap dates/);
    expect(git("ls-remote", "origin", "refs/heads/stale")).toBe("");

    setTime("2026-12-19T00:00:00Z");
    expect(() => git("merge", "--no-ff", "--no-edit", "stale")).toThrow(
      /Finish with git commit --no-edit/,
    );
    git("commit", "--no-edit");
    git("push");
    expect(read("origin/main")).toEqual({
      ...dates,
      elliotMairet: "2026-12-19",
    });
    expect(git("status", "--porcelain")).toBe("");
  },
);

it("normalizes prose and JSX but retains code, headings, destinations and examples", () => {
  const content = (s: string) => article(s).content;
  const body =
    "## A heading\n\n[Open link](/one)\n\n```js\nx = 42\n```\n\n<Example count={2} />";
  expect(content("A {/* inline comment */} sentence")).toBe(
    content("A sentence"),
  );
  expect(
    content(
      `import X from "./new"\n\n{/* note */}\n\n${body.replace("Open link", "Open\nlink").replace("{2}", "{ 2 }")}`,
    ),
  ).toBe(content(body));
  for (const change of [
    ["##", "#"],
    ["42", "43"],
    ["/one", "/two"],
    ["{2}", "{3}"],
    ["x =", "x  ="],
  ])
    expect(content(body.replace(change[0], change[1]))).not.toBe(content(body));
});

it("ignores internal metadata names and unused config, but follows root JSON-LD", () => {
  const { write, commit, proposed } = fixture();
  const config = "lib/site-config.ts";
  write(config, text(config).replace("role:", 'privateNote: "test", role:'));
  write("lib/seo.ts", text("lib/seo.ts").replaceAll("imageId", "previewId"));
  commit("2026-12-16T00:00:00Z");
  expect(proposed()).toEqual(dates);
  write(
    config,
    text(config).replace(
      "https://github.com/TheTexta",
      "https://example.org/profile",
    ),
  );
  commit("2026-12-17T00:00:00Z");
  expect(new Set(Object.values(proposed()))).toEqual(new Set(["2026-12-17"]));
});

it("isolates Elliot, uses UTC committer time and topology, and preserves a fully reverted publication", () => {
  const { write, commit, proposed, report } = fixture();
  expect(proposed()).toEqual(dates);
  write(elliot, text(elliot) + "\nFirst change\n");
  commit("2026-12-14T19:00:00-05:00");
  expect(proposed()).toEqual({ ...dates, elliotMairet: "2026-12-15" });
  write(elliot, text(elliot) + "\nSecond change\n");
  const latest = commit("2026-12-15T00:05:00Z");
  const result = report();
  expect(result.rows.find((r) => r.page === "elliotMairet")?.commit).toBe(
    latest,
  );
  expect(report().json).toBe(result.json);
  write(elliot, text(elliot));
  commit("2026-12-16T00:00:00Z");
  expect(proposed()).toEqual(dates);
});

it("scopes shared fields, product copy, home links, poster bytes and metadata", () => {
  const { write, commit, proposed } = fixture();
  const summary = text(catalog).replace(
    "A photography archive",
    "A public photography archive",
  );
  write(catalog, summary);
  commit("2026-12-15T04:00:00Z");
  const pair = {
    ...dates,
    portfolio: "2026-12-15",
    elliotMairet: "2026-12-15",
  };
  expect(proposed()).toEqual(pair);
  write(
    catalog,
    summary
      .replace("Live client archive", "Client gallery")
      .replace("previewScale: 0.85", "previewScale: 0.9"),
  );
  commit("2026-12-16T00:00:00Z");
  expect(proposed()).toEqual({ ...pair, elliotMairet: "2026-12-16" });
  write(
    install,
    text(install).replace("Search beyond Grailed", "Search other markets"),
  );
  commit("2026-12-17T00:00:00Z");
  expect(proposed()).toEqual({
    ...pair,
    elliotMairet: "2026-12-16",
    grailedPlus: "2026-12-17",
  });
  write(
    home,
    text(home).replace("https://github.com/TheTexta", "https://example.org"),
  );
  write(
    "lib/seo.ts",
    text("lib/seo.ts").replace("Engineering case study", "Engineering report"),
  );
  commit("2026-12-18T00:00:00Z");
  expect(proposed()).toEqual({
    ...pair,
    portfolio: "2026-12-18",
    elliotMairet: "2026-12-16",
    grailedPlus: "2026-12-17",
    grailedPlusEngineering: "2026-12-18",
  });
  write("public/projects/posters/elliot-mairet.png", "new image");
  commit("2026-12-19T00:00:00Z");
  expect(proposed()).toEqual({
    ...dates,
    portfolio: "2026-12-19",
    elliotMairet: "2026-12-19",
    grailedPlus: "2026-12-17",
    grailedPlusEngineering: "2026-12-18",
  });
});

it("ignores styles, admin, output, comments and renames but follows the moved demo and its data", () => {
  const { write, git, commit, proposed } = fixture();
  write(home, text(home).replace("space-y-12", "space-y-20"));
  write("app/globals.css", "p {color: red}");
  commit("2026-12-14T03:00:00Z");
  write("app/admin/page.tsx", "export default 1");
  commit("2026-12-15T01:00:00Z");
  write(
    "lib/seo.ts",
    text("lib/seo.ts").replace("dates.portfolio,", '"2026-12-16",'),
  );
  write("lib/sitemap-dates.json", "{}");
  commit("2026-12-16T01:00:00Z");
  const moved = demo.replace("colour-demonstrations", "moved");
  git("mv", demo, moved);
  write(
    elliot,
    text(elliot).replace("colour-demonstrations", "moved") +
      "\n{/* internal */}\n",
  );
  commit("2026-12-17T01:00:00Z");
  expect(proposed()).toEqual(dates);
  write(
    moved,
    'import data from "./data.json";\nexport const Demo = () => <p>Three colours: {data.count}</p>;',
  );
  const data = join(dirname(moved), "data.json");
  write(data, '{"count":1}');
  commit("2026-12-18T01:00:00Z");
  write(data, '{ "count": 2 }');
  commit("2026-12-19T01:00:00Z");
  expect(proposed()).toEqual({ ...dates, elliotMairet: "2026-12-19" });
});

it("dates merges against their first parent and refuses shallow history", () => {
  const { cwd, git, write, commit, proposed, state } = fixture();
  git("switch", "-qc", "topic");
  write(elliot, text(elliot) + "\nNew paragraph\n");
  commit("2026-12-29T00:00:00Z");
  git("switch", "-q", "main");
  commit("2026-12-20T00:00:00Z", "topic");
  expect(proposed()).toEqual({ ...dates, elliotMairet: "2026-12-20" });
  const shallow = join(cwd, "../shallow");
  git("clone", "-q", "--depth=1", pathToFileURL(cwd).href, shallow);
  expect(() => scan(shallow, state)).toThrow(/Shallow/);
});

it("scopes decisions to one change, flags ambiguous logic and resumes after verified external updates", () => {
  const { report, write, commit, proposed, state } = fixture();
  state.overrides.push({
    page: "photoGraph",
    sha: state.sha,
    action: "published",
    date: "2026-12-15",
    reason: "Verified public example",
  });
  write(
    demo,
    "const scale = 2; export const Demo = () => <p>Three colours</p>;",
  );
  const sha = commit("2026-12-16T00:00:00Z");
  expect(
    report().rows.find((r) => r.page === "elliotMairet")?.notes[0],
  ).toMatch(/review/);
  state.overrides.push({
    page: "elliotMairet",
    sha,
    action: "include",
    reason: "Example behavior",
  });
  expect(proposed()).toEqual({
    ...dates,
    photoGraph: "2026-12-15",
    elliotMairet: "2026-12-16",
  });
  write(elliot, text(elliot) + "\nTypo\n");
  state.overrides.push({
    page: "elliotMairet",
    sha: commit("2026-12-17T00:00:00Z"),
    action: "exclude",
    reason: "Minor typo",
  });
  expect(proposed().elliotMairet).toBe("2026-12-16");
  write(elliot, text(elliot) + "\nNew lead\n");
  state.overrides.push({
    page: "elliotMairet",
    sha: commit("2026-12-18T00:00:00Z"),
    action: "published",
    date: "2026-12-20",
    reason: "Held for publication",
  });
  expect(proposed().elliotMairet).toBe("2026-12-20");
  write(elliot, text(elliot) + "\nNew example\n");
  commit("2026-12-21T00:00:00Z");
  expect(proposed()).toEqual({
    ...dates,
    photoGraph: "2026-12-15",
    elliotMairet: "2026-12-21",
  });
});
