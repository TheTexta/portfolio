import { spawn } from "node:child_process";
import {
  lstat,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { validateTrace } from "./trace.mjs";

const cases = ["2d", "3d"].flatMap((mode) => [
  {
    project: "desktop",
    file: "photo-graph-keyboard-layout.spec.ts",
    title: `${mode}: short both-open settings and browsing retain real pointer and keyboard access`,
    screenshots: [`both-open-${mode}-844.png`],
  },
  {
    project: "desktop",
    file: "photo-graph-3d.spec.ts",
    title: `${mode}: hover warms the preview and wheel inspection waits for release before centring`,
    screenshots: [],
  },
  {
    project: "mobile",
    file: "photo-graph-3d.spec.ts",
    title: `${mode}: touch pinch holds the photo until lift, reverses and supports a fresh tap`,
    screenshots: [`touch-${mode}.png`],
  },
]);

export function inspectionTestList() {
  return (
    cases
      .map(({ project, file, title }) => `[${project}] › ${file} › ${title}`)
      .join("\n") + "\n"
  );
}

function reportCases(suites) {
  return suites.flatMap((suite) => [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests.map((test) => ({
        file: spec.file,
        title: spec.title,
        ...test,
      })),
    ),
    ...reportCases(suite.suites ?? []),
  ]);
}

const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");

async function evidencePath(evidenceDir, path, extension) {
  const resultsDir = join(evidenceDir, "results");
  if (
    !isAbsolute(path) ||
    !path.endsWith(extension) ||
    !resolve(path).startsWith(`${resultsDir}${sep}`)
  )
    throw new Error(
      "Playwright artifact must be inside the run's results directory",
    );
  const info = await lstat(path);
  if (!info.isFile() || (await realpath(path)) !== resolve(path))
    throw new Error(
      "Playwright artifact must be a regular file without symlinks",
    );
  if (extension === ".zip") {
    try {
      validateTrace(await readFile(path));
    } catch (cause) {
      throw new Error(
        `Invalid .zip evidence: ${relative(resultsDir, path)}: ${cause.message}`,
        { cause },
      );
    }
  } else {
    const bytes = Buffer.alloc(pngSignature.length);
    const file = await open(path);
    try {
      await file.read(bytes, 0, bytes.length, 0);
    } finally {
      await file.close();
    }
    if (info.size <= pngSignature.length || !pngSignature.equals(bytes))
      throw new Error(`Invalid .png evidence: ${relative(resultsDir, path)}`);
  }
  return relative(evidenceDir, path).split(sep).join("/");
}

export async function publishInspectionSummary(evidenceDir, exitCode) {
  if (exitCode !== 0)
    throw new Error(`Playwright inspection failed (${exitCode})`);
  const report = JSON.parse(
    await readFile(join(evidenceDir, "playwright.json"), "utf8"),
  );
  if (
    !Array.isArray(report.errors) ||
    report.errors.length ||
    !Array.isArray(report.suites)
  )
    throw new Error(
      "Playwright did not produce a complete, error-free inspection report",
    );

  const tests = reportCases(report.suites);
  const artifacts = [];
  for (const { project, file, title, screenshots } of cases) {
    const label = `[${project}] ${title}`;
    const matches = tests.filter(
      (test) =>
        test.projectName === project &&
        test.file === file &&
        test.title === title,
    );
    if (matches.length !== 1)
      throw new Error(`Expected exactly one result for ${label}`);
    const [test] = matches;
    const [result] = test.results ?? [];
    if (
      test.expectedStatus !== "passed" ||
      test.status !== "expected" ||
      test.results?.length !== 1 ||
      result?.status !== "passed" ||
      result.retry !== 0 ||
      result.errors?.length
    )
      throw new Error(
        `Required case did not pass on its first attempt: ${label}`,
      );

    const traces = (result.attachments ?? []).filter(
      ({ name, contentType }) =>
        name === "trace" && contentType === "application/zip",
    );
    if (traces.length !== 1 || typeof traces[0].path !== "string")
      throw new Error(`Required case has no unique trace: ${label}`);
    const trace = traces[0].path;
    artifacts.push(await evidencePath(evidenceDir, trace, ".zip"));
    for (const screenshot of screenshots)
      artifacts.push(
        await evidencePath(
          evidenceDir,
          join(dirname(trace), screenshot),
          ".png",
        ),
      );
  }
  if (
    tests.length !== cases.length ||
    new Set(artifacts).size !== artifacts.length
  )
    throw new Error(
      "Unexpected Playwright results or duplicate evidence paths",
    );

  const summary = {
    cases: cases.map(({ project, title }) => ({ project, title })),
    artifacts,
  };
  const draft = join(evidenceDir, ".summary.pending");
  await writeFile(draft, `${JSON.stringify(summary, null, 2)}\n`, {
    flag: "wx",
    mode: 0o600,
  });
  await rename(draft, join(evidenceDir, "summary.json"));
  return summary;
}

async function runInspection() {
  const requestedDir = process.env.DEX_EVIDENCE_DIR;
  if (!requestedDir || !isAbsolute(requestedDir))
    throw new Error(
      "DEX_EVIDENCE_DIR must be an absolute, fresh private directory",
    );
  const evidenceDir = await realpath(requestedDir);
  if ((await readdir(evidenceDir)).length)
    throw new Error("DEX_EVIDENCE_DIR is not empty");

  process.umask(0o077);
  const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
  const testList = join(evidenceDir, "tests.txt");
  await writeFile(testList, inspectionTestList(), { flag: "wx" });
  const args = [
    cli,
    "test",
    "--config=playwright.config.ts",
    `--test-list=${testList}`,
    `--output=${join(evidenceDir, "results")}`,
    "--reporter=list,json",
    "--trace=on",
    "--forbid-only",
    "--retries=0",
    "--update-snapshots=none",
    "-x",
  ];
  const env = {
    PORTFOLIO_TEST_OFFLINE: "1",
    NEXT_TELEMETRY_DISABLED: "1",
    PLAYWRIGHT_JSON_OUTPUT_FILE: join(evidenceDir, "playwright.json"),
  };
  for (const key of [
    "PATH",
    "HOME",
    "SystemRoot",
    "USERPROFILE",
    "TMPDIR",
    "TMP",
    "TEMP",
    "PLAYWRIGHT_BROWSERS_PATH",
    "PORTFOLIO_TEST_PORT",
  ]) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { env, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code, signal) => resolve(code ?? signal));
  });
  await publishInspectionSummary(evidenceDir, exitCode);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await runInspection();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
