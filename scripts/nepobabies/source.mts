import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const source = "vendor/nepobabies";
const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8" }).trim();

export const inputs = [
  "index.html",
  "me.html",
  "portfolio.html",
  "journal.json",
  "portfolioTable.json",
  "media.json",
  "assets/css/styles.css",
  "assets/js/blog.js",
  "assets/js/preview-navigation.js",
  "assets/js/tvstatic.js",
  "assets/shaders/tvstatic.frag",
  "assets/shaders/tvstatic.vert",
  ...[
    "apple-touch-icon.png",
    "favicon-96x96.png",
    "favicon.ico",
    "site.webmanifest",
    "web-app-manifest-192x192.png",
    "web-app-manifest-512x512.png",
  ].map((file) => `assets/images/favicons/${file}`),
];

// A normal recursive checkout includes hundreds of MB of originals.
export function checkout(offline = false) {
  const pin = git("rev-parse", `:${source}`);
  if (!existsSync(`${source}/.git`)) {
    assert(
      !offline,
      "Run npm run nepobabies:stage once before working offline",
    );
    const url = git(
      "config",
      "-f",
      ".gitmodules",
      "--get",
      `submodule.${source}.url`,
    );
    assert.equal(
      url,
      "https://github.com/TheTexta/nepobabiesruntheunderground.git",
    );
    git(
      "clone",
      "--filter=blob:none",
      "--depth=1",
      "--no-checkout",
      url,
      source,
    );
    git(
      "-C",
      source,
      "sparse-checkout",
      "set",
      "--no-cone",
      ...inputs.map((f) => `/${f}`),
    );
    git("-C", source, "fetch", "--depth=1", "origin", pin);
    git("-C", source, "checkout", "--detach", pin);
    git("submodule", "absorbgitdirs", source);
    git("submodule", "init", "--", source);
  }
  assert.equal(
    git("-C", source, "rev-parse", "HEAD"),
    pin,
    `Wrong Nepobabies revision. Run git submodule update --init -- ${source}`,
  );
  assert.equal(
    git("-C", source, "status", "--porcelain", "--", ...inputs),
    "",
    "Commit or restore modified Nepobabies inputs before building",
  );
}

export function exportSite(head: string, directory: string) {
  const pin = git("rev-parse", `${head}:${source}`);
  // Git archive prefetches unrelated blobs from partial clones even with pathspecs.
  for (const file of inputs) {
    const target = join(directory, source, file);
    const data = execFileSync(
      "git",
      ["-C", source, "cat-file", "blob", `${pin}:${file}`],
      {
        env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
      },
    );
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
  }
}
