// Native Playwright shards only. Timings can size the matrix, never filter tests.
import { createHash } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import {
  mkdir,
  readFile,
  readdir,
  copyFile,
  writeFile,
} from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

export const PROJECTS = ["desktop", "mobile"];
// Leave four of twenty runners for control jobs.
export const MAX_SHARDS = 8;
const NO_BASE_SHA = "0".repeat(40);
const DEFAULT_MS = 10_000;
const TARGET_MS = 300_000;
const MAX_DURATION_MS = 1_800_000;
class VerificationError extends Error {}
// Messages are fixed diagnostics; never include input or paths.
const ensure = (condition, message) => {
  if (!condition) throw new VerificationError(message);
};
const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, canonical(value[key])]),
        )
      : value;
export const digest = (value) =>
  createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex");
const fileDigest = async (path) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const save = async (path, value) => {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const orderedDigest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function binding(env = process.env, sha) {
  const number = (key) => {
    ensure(/^[1-9]\d*$/.test(env[key] ?? ""), "Invalid Actions identity");
    const value = Number(env[key]);
    ensure(Number.isSafeInteger(value), "Invalid Actions number");
    return value;
  };
  ensure(
    env.GITHUB_REPOSITORY === "TheTexta/portfolio" &&
      env.GITHUB_WORKFLOW === "Checks" &&
      number("GITHUB_REPOSITORY_ID") === 1170214050 &&
      ["push", "pull_request", "workflow_dispatch"].includes(
        env.GITHUB_EVENT_NAME,
      ),
    "Unexpected workflow context",
  );
  ensure(
    /^[a-f0-9]{40}$/.test(sha ?? "") &&
      sha === env.EXPECTED_CHECKOUT_SHA &&
      /^[a-f0-9]{40}$/.test(env.CANDIDATE_SHA ?? "") &&
      /^[a-f0-9]{40}$/.test(env.BASE_SHA ?? "") &&
      /^[a-f0-9]{40}$/.test(env.WORKFLOW_BLOB ?? ""),
    "Checkout revision mismatch",
  );
  if (env.GITHUB_EVENT_NAME === "push") {
    ensure(env.CANDIDATE_SHA === sha, "Push head differs from checkout");
  } else if (env.GITHUB_EVENT_NAME === "pull_request") {
    ensure(
      sha !== env.CANDIDATE_SHA && sha !== env.BASE_SHA,
      "PR merge binding required",
    );
  }
  return {
    repository_id: 1170214050,
    repository: "TheTexta/portfolio",
    run_id: number("GITHUB_RUN_ID"),
    attempt: number("GITHUB_RUN_ATTEMPT"),
    event: env.GITHUB_EVENT_NAME,
    sha,
    head_sha: env.CANDIDATE_SHA,
    base_sha: env.BASE_SHA,
    workflow: env.WORKFLOW_BLOB,
    pr: env.GITHUB_EVENT_NAME === "pull_request" ? number("PR_NUMBER") : null,
  };
}

// A location/title identity is stable across --list, shard JSON and merged blobs.
export function inventory(
  report,
  root = process.cwd(),
  completed = false,
  allowEmpty = false,
) {
  ensure(
    Array.isArray(report.suites) &&
      Array.isArray(report.errors) &&
      report.errors.length === 0 &&
      resolve(report.config?.rootDir ?? "") === resolve(root, "tests/e2e"),
    "Incomplete Playwright report",
  );
  const rows = [];
  let needsFailure = false;
  const visit = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      const file = relative(root, resolve(report.config.rootDir, spec.file))
        .split(sep)
        .join("/");
      ensure(
        /^tests\/e2e\/[\w./-]+\.spec\.ts$/.test(file) &&
          !file.split("/").some((part) => ["", ".", ".."].includes(part)) &&
          Number.isInteger(spec.line) &&
          spec.line > 0 &&
          Number.isInteger(spec.column) &&
          spec.column > 0 &&
          typeof spec.title === "string" &&
          spec.title.length > 0 &&
          Array.isArray(spec.tests) &&
          spec.tests.length > 0,
        "Invalid test identity",
      );
      for (const test of spec.tests) {
        ensure(
          PROJECTS.includes(test.projectName),
          "Unexpected browser project",
        );
        if (completed) {
          const { status, expectedStatus, results } = test;
          ensure(
            Array.isArray(results) &&
              results.length > 0 &&
              ["passed", "failed", "skipped"].includes(expectedStatus) &&
              results.every(
                (r, retry) =>
                  r &&
                  r.retry === retry &&
                  Number.isFinite(r.duration) &&
                  r.duration >= 0 &&
                  ["passed", "failed", "timedOut", "skipped"].includes(
                    r.status,
                  ),
              ),
            "Unsuccessful or interrupted test",
          );
          // A skipped serial retry cannot erase a failure.
          const executed = results.filter((r) => r.status !== "skipped");
          const hasExpected = executed.some((r) => r.status === expectedStatus);
          const hasUnexpected = executed.some(
            (r) => r.status !== expectedStatus,
          );
          const declaredSkip = expectedStatus === "skipped";
          ensure(
            (status === "skipped" &&
              !executed.length &&
              (declaredSkip || completed === "complete")) ||
              (status === "expected" && hasExpected && !hasUnexpected) ||
              (status === "flaky" && hasExpected && hasUnexpected) ||
              (completed === "complete" &&
                status === "unexpected" &&
                !hasExpected &&
                hasUnexpected &&
                (!declaredSkip || executed.length === results.length)),
            "Unsuccessful or interrupted test",
          );
          // A serial failure can block every attempt of a successor, or
          // only its last retry. Neither is evidence of a successful shard.
          if (
            status !== "unexpected" &&
            results.at(-1).status !== expectedStatus
          )
            needsFailure = true;
        }
        rows.push({
          key: JSON.stringify([
            test.projectName,
            file,
            spec.line,
            spec.column,
            [...titles, spec.title],
          ]),
          duration_ms: (test.results ?? []).reduce((n, r) => n + r.duration, 0),
          disposition:
            test.status === "skipped"
              ? "S"
              : test.status === "flaky"
                ? "R"
                : test.status === "expected"
                  ? "P"
                  : "F",
        });
      }
    }
    for (const child of suite.suites ?? [])
      visit(child, [...titles, child.title]);
  };
  for (const suite of report.suites) visit(suite, []);
  ensure(
    !needsFailure || rows.some((row) => row.disposition === "F"),
    "Unsuccessful or interrupted test",
  );
  rows.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  ensure(
    (allowEmpty || rows.length > 0) &&
      new Set(rows.map((r) => r.key)).size === rows.length,
    "Empty or duplicate test inventory",
  );
  return rows;
}
export function compactResults(report, expected, root = process.cwd()) {
  const rows = inventory(report, root, "complete");
  ensure(
    rows.length === expected.length &&
      rows.every((r) => expected.includes(r.key)),
    "Incomplete authoritative report",
  );
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const results = expected.map((key) => {
    const row = byKey.get(key);
    return [row.disposition, Math.ceil(row.duration_ms)];
  });
  ensure(
    results.every(([, ms]) => Number.isInteger(ms) && ms <= 86_400_000),
    "Unbounded test duration",
  );
  return {
    results,
    status: results.some((r) => r[0] === "F") ? "failed" : "passed",
  };
}
const keys = (report, completed = false, allowEmpty = false) =>
  inventory(report, process.cwd(), completed, allowEmpty).map((r) => r.key);

export function validatePartition(full, shards, project, allowEmpty = false) {
  ensure(
    PROJECTS.includes(project) &&
      full.length > 0 &&
      full.every((key) => JSON.parse(key)[0] === project) &&
      shards.length >= 1 &&
      shards.length <= MAX_SHARDS,
    "Invalid project inventory",
  );
  const union = [];
  shards.forEach((shard, i) => {
    ensure(
      shard.index === i + 1 &&
        shard.total === shards.length &&
        Array.isArray(shard.inventory) &&
        (allowEmpty || shard.inventory.length > 0),
      "Missing, empty or reordered native shard",
    );
    union.push(...shard.inventory);
  });
  union.sort();
  ensure(
    new Set(union).size === union.length &&
      new Set(full).size === full.length &&
      same(union, full),
    "Native shards are not a complete disjoint inventory",
  );
}

export function proposedDuration(ms) {
  return Math.max(1, Math.min(MAX_DURATION_MS, ms));
}

export function durationData(data) {
  ensure(
    data?.version === 1 &&
      data.unit === "ms" &&
      typeof data.durations === "object" &&
      data.durations !== null &&
      !Array.isArray(data.durations) &&
      Object.keys(data.durations).length <= 20_000,
    "Invalid reviewed duration data",
  );
  for (const [key, value] of Object.entries(data.durations)) {
    ensure(
      typeof key === "string" &&
        key.length <= 4096 &&
        Number.isFinite(value) &&
        value >= 1 &&
        value <= MAX_DURATION_MS,
      "Unbounded duration estimate",
    );
  }
  return data.durations;
}

const timing = (data, key) =>
  data[key] ??
  data[createHash("sha256").update(key).digest("hex").slice(0, 24)];
const estimate = (items, data) =>
  items.reduce((n, key) => n + (timing(data, key) ?? DEFAULT_MS), 0);

function projectPlan(full, shards, durations) {
  const measured = shards.map((s) => ({
    ...s,
    estimated_ms: estimate(s.inventory, durations),
  }));
  return {
    inventory: full,
    shards: measured,
    estimated_max_ms: Math.max(...measured.map((s) => s.estimated_ms)),
    unknown_tests: full.filter((k) => timing(durations, k) === undefined)
      .length,
  };
}

async function nativePartition(full, project, durations, list, total) {
  ensure(
    Number.isInteger(total) && total >= 1 && total <= MAX_SHARDS,
    "Invalid native shard count",
  );
  const shards = [];
  for (let start = 1; start <= total; start += 3) {
    shards.push(
      ...(await Promise.all(
        Array.from({ length: Math.min(3, total - start + 1) }, async (_, k) => {
          const index = start + k;
          return { index, total, inventory: await list(project, index, total) };
        }),
      )),
    );
  }
  // Even an unusable empty-slot partition must still account for every case.
  validatePartition(full, shards, project, true);
  if (shards.some((s) => s.inventory.length === 0)) return null;
  return projectPlan(full, shards, durations);
}

export async function planProject(full, project, durations, list) {
  // Only native inventories know the actual serial groups.
  const work = estimate(full, durations);
  const initial = Math.min(
    MAX_SHARDS,
    Math.max(6, Math.ceil(work / TARGET_MS)),
  );
  let best;
  for (const total of new Set([initial, MAX_SHARDS, 7, 6, 4, 2, 1])) {
    // No partition can beat its average.
    if (best && work / total >= best.estimated_max_ms) continue;
    const candidate = await nativePartition(
      full,
      project,
      durations,
      list,
      total,
    );
    if (!candidate) continue;
    if (!best || candidate.estimated_max_ms < best.estimated_max_ms)
      best = candidate;
    if (candidate.estimated_max_ms <= TARGET_MS) break;
  }
  ensure(best, "No complete native shard partition");
  return best;
}

function command(executable, args, options = {}) {
  return new Promise((accept, reject) => {
    const child = spawn(executable, args, {
      env: process.env,
      stdio: ["ignore", "ignore", "ignore"],
      ...options,
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => accept(signal ? 128 : (code ?? 128)));
  });
}
async function listed(directory, project, index, total) {
  const path = resolve(directory, `list-${project}-${index}-${total}.json`);
  try {
    return keys(await json(path), false, index > 0);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const code = await command(
    "npm",
    [
      "run",
      "test:e2e",
      "--",
      "--list",
      `--project=${project}`,
      ...(index ? [`--shard=${index}/${total}`] : []),
      // Listing only. Empty partitions remain ineligible.
      ...(index ? ["--pass-with-no-tests"] : []),
      "--reporter=json",
    ],
    { env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: path } },
  );
  ensure(code === 0, "Playwright native listing failed");
  return keys(await json(path), false, index > 0);
}

export function validatePlan(plan, context) {
  ensure(
    plan?.version === 1 &&
      same(plan.binding, context) &&
      same(Object.keys(plan).sort(), ["binding", "projects", "version"]) &&
      same(Object.keys(plan.projects), PROJECTS),
    "Stale or foreign shard plan",
  );
  for (const project of PROJECTS) {
    validatePartition(
      plan.projects[project].inventory,
      plan.projects[project].shards,
      project,
    );
  }
}

async function plan(directory, context) {
  const started = Date.now();
  await mkdir(directory, { recursive: false });
  const recovery = context.event === "workflow_dispatch";
  const durations = recovery
    ? {}
    : durationData(await json(".github/playwright-durations.json"));
  const projects = {};
  for (const project of PROJECTS) {
    const full = await listed(directory, project, 0, 0);
    projects[project] = recovery
      ? {
          inventory: full,
          shards: [
            {
              index: 1,
              total: 1,
              inventory: full,
              estimated_ms: full.length * DEFAULT_MS,
            },
          ],
          estimated_max_ms: full.length * DEFAULT_MS,
          unknown_tests: full.length,
        }
      : await planProject(full, project, durations, (p, i, n) =>
          listed(directory, p, i, n),
        );
  }
  const result = { version: 1, binding: context, projects };
  validatePlan(result, context);
  const path = `${directory}/plan.json`;
  await save(path, result);
  const include = matrixFor(result);
  await writeFile(
    process.env.GITHUB_OUTPUT,
    `matrix=${JSON.stringify({ include })}\nplan_sha256=${digest(result)}\nmanifest=${await fileDigest(path)}\n`,
    { flag: "a" },
  );
  console.log(
    JSON.stringify({
      phase: "inventory",
      wall_ms: Date.now() - started,
      slots: include.length,
      unknown_tests: PROJECTS.reduce(
        (n, p) => n + projects[p].unknown_tests,
        0,
      ),
    }),
  );
}

export function matrixFor(plan) {
  // Submit long native groups first when push and PR share the runner pool.
  return PROJECTS.flatMap((project) =>
    plan.projects[project].shards.map(({ index, total, estimated_ms }) => ({
      project,
      index,
      total,
      estimated_ms,
    })),
  )
    .sort((a, b) => b.estimated_ms - a.estimated_ms)
    .map(({ project, index, total }) => ({ project, index, total }));
}

async function readPlan(context) {
  const raw = await readFile(".ci-plan/plan.json");
  const manifest = createHash("sha256").update(raw).digest("hex");
  ensure(manifest === process.env.PLAN_MANIFEST, "Wrong raw plan manifest");
  const plan = JSON.parse(raw);
  validatePlan(plan, context);
  return { plan, manifest };
}

async function executeShard(directory, project, index, context) {
  const { plan, manifest } = await readPlan(context);
  ensure(PROJECTS.includes(project), "Unexpected project");
  const shard = plan.projects[project].shards[index - 1];
  ensure(shard?.index === index, "Unknown shard slot");
  await mkdir(directory, { recursive: false });
  ensure(
    same(await listed(directory, project, index, shard.total), shard.inventory),
    "Execution inventory changed after planning",
  );
  const started = Date.now();
  const exitCode = await command(
    "xvfb-run",
    [
      "-a",
      "npm",
      "run",
      "test:e2e",
      "--",
      `--project=${project}`,
      ...(context.event === "workflow_dispatch"
        ? []
        : [`--shard=${index}/${shard.total}`]),
      "--reporter=line,blob,json",
    ],
    {
      stdio: ["ignore", "inherit", "inherit"],
      env: {
        ...process.env,
        PLAYWRIGHT_BLOB_OUTPUT_FILE: resolve(directory, "blob.zip"),
        PLAYWRIGHT_JSON_OUTPUT_FILE: resolve(directory, "report.json"),
      },
    },
  );
  const report = await json(`${directory}/report.json`);
  ensure(
    same(keys(report), shard.inventory),
    "Executed shard inventory mismatch",
  );
  const receipt = {
    version: 1,
    binding: context,
    project,
    index,
    total: shard.total,
    plan_sha256: digest(plan),
    inventory_sha256: orderedDigest(shard.inventory),
    exit_code: exitCode,
    wall_ms: Date.now() - started,
    blob_sha256: await fileDigest(`${directory}/blob.zip`),
    report_sha256: await fileDigest(`${directory}/report.json`),
  };
  await save(`${directory}/receipt.json`, receipt);
  const compact = compactResults(report, shard.inventory);
  ensure(
    exitCode === 0 || compact.status === "failed",
    "Process failure has no complete per-case failure evidence",
  );
  await save(`${directory}/result.json`, {
    manifest,
    inventory: orderedDigest(shard.inventory),
    ...compact,
  });
  if (exitCode !== 0) {
    console.error("Error: Browser shard failed; see retained report artifact");
    throw new Error("Failed native shard");
  }
  keys(report, true);
}

export function validateReceipt(
  receipt,
  plan,
  project,
  shard,
  allowFailure = false,
) {
  ensure(
    receipt?.version === 1 &&
      same(receipt.binding, plan.binding) &&
      receipt.project === project &&
      receipt.index === shard.index &&
      receipt.total === shard.total &&
      receipt.plan_sha256 === digest(plan) &&
      receipt.inventory_sha256 === orderedDigest(shard.inventory) &&
      Number.isInteger(receipt.exit_code) &&
      receipt.exit_code >= 0 &&
      receipt.exit_code <= 255 &&
      (allowFailure || receipt.exit_code === 0) &&
      Number.isFinite(receipt.wall_ms) &&
      receipt.wall_ms > 0 &&
      /^[a-f0-9]{64}$/.test(receipt.blob_sha256) &&
      /^[a-f0-9]{64}$/.test(receipt.report_sha256),
    "Invalid, stale or failed shard receipt",
  );
}

async function aggregate(directory, project, context) {
  const started = Date.now();
  ensure(PROJECTS.includes(project), "Unexpected project");
  const { plan, manifest } = await readPlan(context);
  const expected = plan.projects[project];
  const names = (await readdir(directory)).sort();
  const prefix = `browser-shard-${context.run_id}-${context.attempt}-${project}-`;
  ensure(
    same(names, expected.shards.map((s) => `${prefix}${s.index}`).sort()),
    "Missing, duplicate or unexpected shard artifact",
  );
  const blobs = ".ci-merge-blobs";
  await mkdir(blobs, { recursive: false });
  const elapsed = [];
  const results = new Map();
  let failed = false;
  for (const shard of expected.shards) {
    const path = `${directory}/${prefix}${shard.index}`;
    const receipt = await json(`${path}/receipt.json`);
    validateReceipt(receipt, plan, project, shard, true);
    ensure(
      receipt.blob_sha256 === (await fileDigest(`${path}/blob.zip`)) &&
        receipt.report_sha256 === (await fileDigest(`${path}/report.json`)),
      "Shard artifact bytes do not match receipt",
    );
    const compact = compactResults(
      await json(`${path}/report.json`),
      shard.inventory,
    );
    ensure(
      (receipt.exit_code === 0) === (compact.status === "passed"),
      "Process and authoritative case dispositions disagree",
    );
    elapsed.push(receipt.wall_ms);
    await copyFile(`${path}/blob.zip`, `${blobs}/report-${shard.index}.zip`);
    shard.inventory.forEach((key, i) =>
      results.set(key, {
        source: "hosted",
        result: compact.results[i],
        slot: shard.index,
      }),
    );
    failed ||= compact.status === "failed";
  }
  const merged = resolve(".ci-merged.json");
  const code = await command(
    "npx",
    [
      "--no-install",
      "playwright",
      "merge-reports",
      "--reporter=json,html",
      blobs,
    ],
    {
      env: {
        ...process.env,
        PLAYWRIGHT_JSON_OUTPUT_FILE: merged,
        PLAYWRIGHT_HTML_OUTPUT_DIR: ".ci-browser-html",
        PLAYWRIGHT_HTML_OPEN: "never",
      },
    },
  );
  ensure(code === 0 || code === 1, "Playwright blob merge failed");
  const mergedCompact = compactResults(await json(merged), expected.inventory);
  ensure(
    code === 0 || mergedCompact.status === "failed",
    "Merge process failed without test failure evidence",
  );
  expected.inventory.forEach((key, i) =>
    ensure(
      same(results.get(key).result, mergedCompact.results[i]),
      "Merged disposition changed",
    ),
  );
  const maxFixtureMs = Math.max(...elapsed);
  await save(".ci-authoritative.json", {
    version: 1,
    binding: context,
    manifest,
    project,
    status: failed ? "failed" : "passed",
    timing: { hosted_max_fixture_ms: maxFixtureMs },
    cases: expected.inventory.map((identity) => ({
      identity,
      ...results.get(identity),
    })),
  });
  // Timing proposals require review before use.
  await save(".ci-duration-proposal.json", {
    version: 1,
    unit: "ms",
    binding: context,
    durations: Object.fromEntries(
      expected.inventory.map((key) => [
        key,
        proposedDuration(results.get(key).result[1]),
      ]),
    ),
  });
  const summary = [
    `### Browser (${project})`,
    `${expected.inventory.length} tests inventoried across ${expected.shards.length} native shards.`,
    `Complete disjoint native shard coverage verified; status: ${failed ? "failed" : "passed"}.`,
    `Estimated slowest shard: ${Math.ceil(expected.estimated_max_ms / 1000)}s; unknown timings: ${expected.unknown_tests}.`,
    `Measured slowest hosted fixture/test process: ${Math.ceil(maxFixtureMs / 1000)}s; aggregate verification: ${Date.now() - started}ms.`,
  ].join("\n");
  if (process.env.GITHUB_STEP_SUMMARY) {
    await writeFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`, {
      flag: "a",
    });
  }
  if (failed) {
    console.error(
      "Error: Genuine browser failures retained in combined report",
    );
    throw new Error("Failed combined report");
  }
}

export async function main(args = process.argv.slice(2)) {
  const [mode, directory, project, rawIndex] = args;
  ensure(
    ["plan", "run", "aggregate"].includes(mode),
    "Unknown shard operation",
  );
  // Only use workflow-owned artifact directories.
  ensure(
    directory ===
      {
        plan: ".ci-plan",
        run: ".ci-shard",
        aggregate: ".ci-artifacts",
      }[mode],
    "Unexpected artifact directory",
  );
  const sha = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const env = { ...process.env };
  env.WORKFLOW_BLOB = execFileSync(
    "git",
    ["rev-parse", `${sha}:.github/workflows/check.yml`],
    { encoding: "utf8" },
  ).trim();
  if (env.GITHUB_EVENT_NAME === "workflow_dispatch" && !env.BASE_SHA) {
    env.BASE_SHA = env.GITHUB_SHA || sha;
  } else if (env.GITHUB_EVENT_NAME === "push" && env.BASE_SHA === NO_BASE_SHA) {
    // No parent: retain the all-zero base sentinel.
    try {
      env.BASE_SHA = execFileSync(
        "git",
        ["rev-parse", "--verify", "--quiet", "HEAD^"],
        { encoding: "utf8" },
      ).trim();
    } catch (error) {
      if (error.status !== 1) throw error;
    }
  }
  const context = binding(env, sha);
  if (mode === "plan") return plan(directory, context);
  if (mode === "aggregate") return aggregate(directory, project, context);
  ensure(/^[1-9]\d*$/.test(rawIndex ?? ""), "Invalid native shard index");
  return executeShard(directory, project, Number(rawIndex), context);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error) => {
    // Report only helper-owned diagnostics, never raw errors or child logs.
    console.error(
      error instanceof VerificationError
        ? `Browser shard verification failed: ${error.message}.`
        : "Browser shard verification failed; inspect retained CI artifacts.",
    );
    process.exitCode = 1;
  });
}
