import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { PROJECT_ROUTES } from "../../app/components/projects/project-routes";
import { SITE_ORIGIN } from "../../lib/site-config";
import { checkout, inputs, source } from "./source.mjs";

// Vercel checks out submodules before applying .vercelignore. Its build can
// retain a .git path without a usable index, just like a Git-free CLI export.
if (process.env.VERCEL !== "1" && existsSync(".git")) {
  checkout(process.argv.includes("--offline"));
}
const route = PROJECT_ROUTES.nepobabies;
const output = join("public", route);
const files = new Map<string, Buffer>();
for (const name of inputs) {
  const path = join(source, name);
  assert.equal(
    realpathSync(path),
    resolve(path),
    `Unexpected symlink: ${path}`,
  );
  files.set(name, readFileSync(path));
}
const text = (name: string) => files.get(name)!.toString("utf8");
const { revision, files: hashes } = JSON.parse(text("media.json"));
assert.match(revision, /^[0-9a-f]{40}$/);
const media = `https://media.dextery.dev/nepobabies/${revision}/`;
const references = new Set<string>();
for (const { id } of JSON.parse(text("portfolioTable.json"))) {
  assert.match(id, /^[1-9]\d*$/);
  references.add(`portfolio/${id}.png`);
}
files.delete("media.json");
for (const name of [
  "index.html",
  "portfolio.html",
  "me.html",
  "assets/css/styles.css",
  "journal.json",
]) {
  let content = text(name).replace(
    /(?:assets|\.\.)\/images\/(?!favicons\/)([^"\\`]+?\.(?:jpe?g|png|webp|gif))/g,
    (_, key: string) => {
      if (key !== "portfolio/${id}.png") references.add(key);
      return media + key;
    },
  );
  if (name.endsWith(".html")) {
    content = content.replaceAll(
      /(["'])(?:\.\/)?index\.html\1/g,
      `$1${route}$1`,
    );
    assert(
      !content.includes("serviceWorker"),
      "Do not register a worker on the portfolio origin",
    );
  }
  if (name === "index.html") {
    content = content.replace(
      /<link rel="canonical" href="[^"]+" \/>/,
      `<base href="${route}/" />\n  <link rel="canonical" href="${SITE_ORIGIN}${route}" />`,
    );
    assert(content.includes(`<base href="${route}/"`));
  }
  if (name === "portfolio.html") {
    const d3 = readFileSync("node_modules/d3/dist/d3.min.js");
    const integrity = createHash("sha384").update(d3).digest("base64");
    assert(
      content.includes(`integrity="sha384-${integrity}"`),
      "Review the pinned D3 version",
    );
    content = content.replace(
      "https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js",
      "assets/js/d3.min.js",
    );
    files.set("assets/js/d3.min.js", d3);
    files.set(
      "assets/js/d3.LICENSE.txt",
      readFileSync("node_modules/d3/LICENSE"),
    );
  }
  files.set(name, Buffer.from(content));
}
assert.deepEqual(
  [...references].sort(),
  Object.keys(hashes).sort(),
  "Review media.json against the published pages",
);
rmSync(output, { recursive: true, force: true });
for (const [name, data] of files) {
  const path = join(output, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}
console.log(
  `Nepobabies: ${files.size} local files, ${references.size} images at ${media}`,
);
