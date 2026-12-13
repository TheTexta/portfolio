import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(
  await readFile(path.join(root, "package.json"), "utf8"),
);
const lock = JSON.parse(
  await readFile(path.join(root, "package-lock.json"), "utf8"),
);
const [major, minor] = process.versions.node.split(".").map(Number);
let failures = 0;
function check(ok, label) {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) failures++;
}
check(
  (major === 22 && minor >= 12) || major === 23 || major === 24,
  `Node ${process.versions.node} (requires ${manifest.engines.node})`,
);
const dependencies = {
  ...manifest.dependencies,
  ...manifest.devDependencies,
};
let present = 0;
for (const name of Object.keys(dependencies)) {
  try {
    const installed = JSON.parse(
      await readFile(
        path.join(root, "node_modules", name, "package.json"),
        "utf8",
      ),
    );
    const expected = lock.packages[`node_modules/${name}`]?.version;
    if (expected && installed.version === expected) present++;
    else
      check(false, `${name}: installed version differs from package-lock.json`);
  } catch {
    check(false, `${name}: local dependency missing or unreadable`);
  }
}
check(
  present === Object.keys(dependencies).length,
  `${present}/${Object.keys(dependencies).length} direct dependencies match the lockfile`,
);
console.log(
  "Local files only; no environment files, services, installs or repairs.",
);
process.exitCode = failures ? 1 : 0;
