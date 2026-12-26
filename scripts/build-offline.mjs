import { spawn } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

export function offlineLayout(source) {
  if (
    !source.includes(
      'import { Instrument_Serif, Newsreader } from "next/font/google";',
    ) ||
    !source.includes("const newsreader = Newsreader({") ||
    !source.includes("const instrumentSerif = Instrument_Serif({")
  )
    throw Error("Offline font fixture needs review after layout changes.");
  return source
    .replace(
      'import { Instrument_Serif, Newsreader } from "next/font/google";\n',
      "",
    )
    .replace(
      /const newsreader = Newsreader\(\{[\s\S]*?\n\}\);/,
      `const newsreader = localFont({
  src: "./fonts/RedHatText-VariableFont_wght.ttf",
  variable: "--font-newsreader",
  display: "swap",
});`,
    )
    .replace(
      /const instrumentSerif = Instrument_Serif\(\{[\s\S]*?\n\}\);/,
      `const instrumentSerif = localFont({
  src: "./fonts/RedHatText-Italic-VariableFont_wght.ttf",
  variable: "--font-instrument-serif",
  display: "swap",
});`,
    );
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {string} guard
 * @returns {NodeJS.ProcessEnv}
 */
export function offlineEnvironment(env, guard) {
  return {
    ...(env.PATH ? { PATH: env.PATH } : {}),
    ...(env.SystemRoot ? { SystemRoot: env.SystemRoot } : {}),
    ...(env.TMPDIR ? { TMPDIR: env.TMPDIR } : {}),
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    NODE_OPTIONS: `--import ${JSON.stringify(guard)}`,
  };
}

function run(cwd, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
}

async function build(performance) {
  const tempRoot = path.join(root, ".tmp");
  await mkdir(tempRoot, { recursive: true });
  const fixture = await mkdtemp(path.join(tempRoot, "offline-build-"));
  try {
    for (const name of [
      "app",
      "lib",
      "types",
      "mdx-components.tsx",
      "next.config.ts",
      "proxy.ts",
      "tsconfig.json",
      "postcss.config.mjs",
      "package.json",
      "package-lock.json",
    ]) {
      await cp(path.join(root, name), path.join(fixture, name), {
        recursive: true,
      });
    }
    for (const name of ["node_modules", "public"])
      await symlink(path.join(root, name), path.join(fixture, name), "dir");
    const layout = path.join(fixture, "app/layout.tsx");
    await writeFile(layout, offlineLayout(await readFile(layout, "utf8")));
    const guard = path.join(root, "scripts/offline-network-guard.mjs");
    console.log(
      "Offline fixture build: no app credentials; local substitute fonts; disposable output.",
    );
    process.exitCode = await run(
      fixture,
      [
        path.join(root, "node_modules/next/dist/bin/next"),
        "build",
        performance ? "--turbopack" : "--webpack",
      ],
      {
        ...offlineEnvironment(process.env, guard),
        ...(performance && { PORTFOLIO_TURBOPACK_IPC: "1" }),
      },
    );
    if (performance && process.exitCode === 0) {
      const { PATH, HOME, TMPDIR, SystemRoot, PLAYWRIGHT_BROWSERS_PATH } =
        process.env;
      process.exitCode = await run(
        fixture,
        [
          path.join(root, "node_modules/@playwright/test/cli.js"),
          "test",
          "--config",
          path.join(root, "tests/performance/playwright.config.mjs"),
        ],
        {
          PATH,
          HOME,
          TMPDIR,
          SystemRoot,
          PLAYWRIGHT_BROWSERS_PATH,
          PORTFOLIO_PERF_CYCLES: process.env.PORTFOLIO_PERF_CYCLES,
          NEXT_TELEMETRY_DISABLED: "1",
        },
      );
    }
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await build(process.argv.includes("--performance"));
