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
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

export const PROJECTS = ["desktop", "mobile"];
// Leave four of twenty runners for control jobs.
export const MAX_SHARDS = 8;
const NO_BASE_SHA = "0".repeat(40);
const DEFAULT_MS = 10_000;
const TARGET_MS = 300_000;
const MAX_DURATION_MS = 1_800_000;
const LIVE_READ_ATTEMPTS = 3;
const TRANSIENT_NETWORK_CODES = new Set([
  "EAI_AGAIN",
  "ECONNRESET",
  "ETIMEDOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_SOCKET",
]);
class VerificationError extends Error {}
class RetryablePublicReadError extends VerificationError {
  constructor(message, wait = 0) {
    super(message);
    this.wait = wait;
  }
}
// Messages are fixed diagnostics; never include input, paths or response text.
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

export function exchangeBinding(context) {
  return {
    repository_id: context.repository_id,
    run: context.run_id,
    attempt: context.attempt,
    event: context.event,
    sha: context.sha,
    head: context.head_sha,
    base: context.base_sha,
    workflow: context.workflow,
    pr: context.pr,
  };
}

export function publicReceipt(check, context, part) {
  const name = `GMK CI ${context.run_id}.${context.attempt} ${part}`;
  const summary = check?.output?.summary;
  ensure(
    Number.isSafeInteger(check?.id) &&
      check.id > 0 &&
      check.app?.id === 6201018 &&
      check.name === name &&
      check.head_sha === context.head_sha &&
      check.status === "completed" &&
      check.conclusion === "neutral" &&
      typeof summary === "string" &&
      Buffer.byteLength(summary) <= 60_000 &&
      check.external_id ===
        `gmk-ci:1:${createHash("sha256").update(summary).digest("hex")}`,
    "Unverified Reviews App receipt",
  );
  const body = JSON.parse(summary);
  // Canonical ASCII encoding rejects duplicate JSON keys.
  ensure(
    JSON.stringify(canonical(body)) === summary &&
      body.schema === 1 &&
      body.part === part &&
      same(canonical(body.binding), canonical(exchangeBinding(context))),
    "Wrong CI receipt binding",
  );
  const fields =
    part === "offer"
      ? [
          "schema",
          "binding",
          "part",
          "min",
          "max",
          ...(Object.hasOwn(body, "desktop") || Object.hasOwn(body, "mobile")
            ? PROJECTS
            : []),
        ]
      : [
          "schema",
          "binding",
          "part",
          "status",
          "manifest",
          "inventory",
          "results",
          "offer",
        ];
  ensure(
    same(Object.keys(body).sort(), fields.sort()),
    "Unexpected receipt fields",
  );
  if (part === "offer") {
    offerBounds(body);
  }
  return body;
}

async function readPublicChecks(path) {
  const signal = AbortSignal.timeout(5_000);
  let reply, raw;
  try {
    reply = await fetch(
      `https://api.github.com/repos/TheTexta/portfolio/${path}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        redirect: "error",
        cache: "no-store",
        signal,
      },
    );
    if (reply.ok) raw = await reply.text();
  } catch (error) {
    if (signal.aborted || TRANSIENT_NETWORK_CODES.has(error?.cause?.code)) {
      throw new RetryablePublicReadError(
        "Public Checks network failure or timeout",
      );
    }
    throw new VerificationError("Public Checks request failed");
  }
  if (!reply.ok) {
    const message = `Public Checks read unavailable (HTTP ${reply.status})`;
    const retry = reply.headers.get("retry-after");
    const reset = reply.headers.get("x-ratelimit-reset");
    const exhausted = reply.headers.get("x-ratelimit-remaining") === "0";
    const transient = [500, 502, 503, 504].includes(reply.status);
    if (transient && retry === null && !exhausted)
      throw new RetryablePublicReadError(message);
    if (transient || reply.status === 403 || reply.status === 429) {
      // Only repeat a throttled GET after the provider's explicit cooldown.
      const wait = Math.max(
        retry === null
          ? 0
          : /^\d+$/.test(retry)
            ? Number(retry) * 1000
            : Infinity,
        !exhausted
          ? 0
          : /^\d+$/.test(reset)
            ? Number(reset) * 1000 - Date.now() + 1000
            : Infinity,
      );
      if ((retry !== null || exhausted) && Number.isFinite(wait))
        throw new RetryablePublicReadError(message, wait);
    }
    throw new VerificationError(message);
  }
  ensure(Buffer.byteLength(raw) <= 2_000_000, "Oversized public metadata");
  try {
    return JSON.parse(raw);
  } catch {
    throw new VerificationError("Malformed public Checks metadata");
  }
}

async function findReceipt(context, part, attempts = 1) {
  const query = new URLSearchParams({
    check_name: `GMK CI ${context.run_id}.${context.attempt} ${part}`,
    filter: "all",
    per_page: "100",
    app_id: "6201018",
  });
  const path = `commits/${context.head_sha}/check-runs?${query}`;
  let data;
  for (let attempt = 1; ; attempt++) {
    try {
      data = await readPublicChecks(path);
      break;
    } catch (error) {
      if (
        !(error instanceof RetryablePublicReadError) ||
        error.wait > 30_000 ||
        attempt >= attempts
      )
        throw error;
      await delay(Math.max(error.wait, 1000 * attempt));
    }
  }
  ensure(
    Array.isArray(data?.check_runs) &&
      data.total_count === data.check_runs.length &&
      data.total_count <= 1,
    "Ambiguous or partial CI receipt history",
  );
  return data.check_runs[0] ?? null;
}

export function compactValid(data, count, { terminal = true } = {}) {
  ensure(
    ["passed", "failed", "hosted", "blocked"].includes(data.status) &&
      Array.isArray(data.results),
    "Invalid CI result status",
  );
  if (["hosted", "blocked"].includes(data.status)) {
    ensure(
      data.results.length === 0 && !terminal,
      "Missing authoritative cases",
    );
    return;
  }
  ensure(
    data.results.length === count &&
      count > 0 &&
      data.results.every(
        (r) =>
          Array.isArray(r) &&
          r.length === 2 &&
          ["P", "S", "R", "F"].includes(r[0]) &&
          Number.isInteger(r[1]) &&
          r[1] >= 0 &&
          r[1] <= 86_400_000,
      ) &&
      (data.status === "failed") === data.results.some((r) => r[0] === "F"),
    "Incomplete or inconsistent compact results",
  );
}

export function slotReceipt(check, plan, project, shard, manifest) {
  const body = publicReceipt(check, plan.binding, `${project}-${shard.index}`);
  ensure(
    body.offer === plan.offer &&
      Number.isSafeInteger(body.offer) &&
      body.manifest === manifest &&
      body.inventory === orderedDigest(shard.inventory),
    "Wrong offer, manifest or ordered inventory",
  );
  compactValid(body, shard.inventory.length, { terminal: false });
  return body;
}

// A second receipt can appear after routing. Recheck uniqueness and ID.
export async function currentSlot(plan, project, shard, manifest, recorded) {
  const current = await findReceipt(
    plan.binding,
    `${project}-${shard.index}`,
    LIVE_READ_ATTEMPTS,
  );
  return verifySlot(current, plan, project, shard, manifest, recorded);
}

function verifySlot(current, plan, project, shard, manifest, recorded) {
  ensure(
    current &&
      current.id === recorded?.id &&
      current.output?.summary === recorded.output?.summary,
    "Routing receipt changed",
  );
  return {
    check: current,
    body: slotReceipt(current, plan, project, shard, manifest),
  };
}

export function offerBounds(body) {
  const range = (value, low, high, exact = false) => {
    ensure(
      value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        (!exact || same(Object.keys(value).sort(), ["max", "min"])) &&
        Number.isInteger(value.min) &&
        Number.isInteger(value.max) &&
        low <= value.min &&
        value.min <= value.max &&
        value.max <= high,
      "Invalid shard bounds",
    );
    return { min: value.min, max: value.max };
  };
  if (Object.hasOwn(body, "desktop") || Object.hasOwn(body, "mobile")) {
    return {
      ...range(body, 2, 16),
      desktop: range(body.desktop, 1, MAX_SHARDS, true),
      mobile: range(body.mobile, 1, MAX_SHARDS, true),
    };
  }
  const legacy = range(body, 1, 40);
  return { min: 2, max: 16, desktop: legacy, mobile: legacy };
}

export function fitsOffer(plan, bounds) {
  const counts = PROJECTS.map((p) => plan.projects[p].shards.length);
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    total >= bounds.min &&
    total <= bounds.max &&
    PROJECTS.every(
      (p, i) => counts[i] >= bounds[p].min && counts[i] <= bounds[p].max,
    )
  );
}

export async function acceptOffer(
  plan,
  reader = findReceipt,
  fork = false,
  replan,
) {
  if (
    fork ||
    !["push", "pull_request"].includes(plan.binding.event) ||
    plan.binding.base_sha === NO_BASE_SHA
  )
    return null;
  let check, bounds;
  try {
    check = await reader(plan.binding, "offer");
    const offer = publicReceipt(check, plan.binding, "offer");
    bounds = offerBounds(offer);
  } catch {
    return null; // one poll, no wait, no token; all failures keep hosted execution
  }
  // Once accepted, planning failures must block.
  if (!fitsOffer(plan, bounds)) {
    ensure(
      typeof replan === "function",
      "Accepted offer requires native replanning",
    );
    const projects = await replan(bounds);
    const candidate = { ...plan, projects };
    validatePlan(candidate, plan.binding);
    ensure(
      fitsOffer(candidate, bounds),
      "Accepted offer has no feasible native partition",
    );
    plan.projects = projects;
  }
  return check.id;
}

export async function waitForSlot(
  plan,
  project,
  shard,
  manifest,
  {
    reader = findReceipt,
    now = Date.now,
    pause = (ms) => new Promise((done) => setTimeout(done, ms)),
    limit = 480_000,
  } = {},
) {
  if (plan.offer === null) return { source: "hosted", check: null };
  const until = now() + limit;
  do {
    let interval = 30_000;
    try {
      const check = await reader(plan.binding, `${project}-${shard.index}`);
      if (check) {
        const body = slotReceipt(check, plan, project, shard, manifest);
        const source =
          body.status === "hosted"
            ? "hosted"
            : body.status === "blocked"
              ? "blocked"
              : "gmk";
        return { source, check };
      }
    } catch (error) {
      // A pending singleton may appear later. Invalid evidence is terminal.
      if (!(error instanceof RetryablePublicReadError)) throw error;
      const remaining = until - now();
      if (error.wait >= remaining) throw error;
      interval =
        remaining > interval
          ? Math.max(interval, error.wait)
          : Math.max(1000, error.wait);
      if (interval >= until - now()) throw error;
    }
    if (now() >= until) break;
    await pause(Math.min(interval, until - now()));
  } while (now() < until);
  return { source: "blocked", check: null };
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
  const data = {
    results,
    status: results.some((r) => r[0] === "F") ? "failed" : "passed",
  };
  compactValid(data, expected.length);
  return data;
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

export async function replanOffer(plan, bounds, durations, list) {
  const pairs = [];
  for (let desktop = 1; desktop <= MAX_SHARDS; desktop++) {
    for (let mobile = 1; mobile <= MAX_SHARDS; mobile++) {
      const total = desktop + mobile;
      if (
        desktop >= bounds.desktop.min &&
        desktop <= bounds.desktop.max &&
        mobile >= bounds.mobile.min &&
        mobile <= bounds.mobile.max &&
        total >= bounds.min &&
        total <= bounds.max
      )
        pairs.push([desktop, mobile]);
    }
  }
  ensure(pairs.length > 0, "Accepted offer has impossible slot bounds");
  const options = {};
  for (const [position, project] of PROJECTS.entries()) {
    options[project] = new Map();
    const current = plan.projects[project];
    for (const total of new Set(pairs.map((pair) => pair[position]))) {
      options[project].set(
        total,
        total === current.shards.length
          ? projectPlan(current.inventory, current.shards, durations)
          : await nativePartition(
              current.inventory,
              project,
              durations,
              list,
              total,
            ),
      );
    }
  }
  let best, score;
  for (const [desktop, mobile] of pairs) {
    const projects = {
      desktop: options.desktop.get(desktop),
      mobile: options.mobile.get(mobile),
    };
    if (!projects.desktop || !projects.mobile) continue;
    const candidate = [
      Math.max(...PROJECTS.map((p) => projects[p].estimated_max_ms)),
      desktop + mobile,
      desktop,
    ];
    if (
      !score ||
      candidate.some(
        (n, i) =>
          n < score[i] && candidate.slice(0, i).every((v, j) => v === score[j]),
      )
    ) {
      best = projects;
      score = candidate;
    }
  }
  ensure(best, "Accepted offer has no complete nonempty native partition");
  return best;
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
      same(Object.keys(plan.projects), PROJECTS) &&
      (plan.offer === null ||
        (Number.isSafeInteger(plan.offer) && plan.offer > 0)),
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
  const result = { version: 1, binding: context, projects, offer: null };
  validatePlan(result, context);
  await save(`${directory}/plan.json`, result);
  const include = matrixFor(result);
  await writeOutputs(result);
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

async function writeOutputs(plan) {
  await writeFile(
    process.env.GITHUB_OUTPUT,
    `matrix=${JSON.stringify({ include: matrixFor(plan) })}\nexecutor=hosted\nplan_sha256=${digest(plan)}\n`,
    { flag: "a" },
  );
}

async function executeShard(directory, project, index, context) {
  const plan = await json(".ci-plan/plan.json");
  validatePlan(plan, context);
  ensure(PROJECTS.includes(project), "Unexpected project");
  const shard = plan.projects[project].shards[index - 1];
  ensure(shard?.index === index, "Unknown shard slot");
  await mkdir(directory, { recursive: false });
  const manifest = await fileDigest(".ci-plan/plan.json");
  const route = await json(".ci-route.json").catch(() => null);
  let local = null;
  let authorityId = null;
  if (plan.offer !== null) {
    ensure(
      route && route.source !== "blocked" && route.check,
      "Accepted local offer has no authoritative routing receipt",
    );
    const live = await currentSlot(plan, project, shard, manifest, route.check);
    authorityId = live.check.id;
    if (live.body.status !== "hosted") {
      ensure(
        ["passed", "failed"].includes(live.body.status),
        "Local slot blocked",
      );
      local = live;
    }
  }
  if (local) {
    await save(`${directory}/authority.json`, local);
    await save(`${directory}/result.json`, {
      manifest,
      inventory: orderedDigest(shard.inventory),
      results: local.body.results,
      status: local.body.status,
    });
    await save(`${directory}/receipt.json`, {
      version: 1,
      source: "gmk",
      binding: context,
      project,
      index,
      total: shard.total,
      plan_sha256: digest(plan),
      manifest,
      inventory_sha256: orderedDigest(shard.inventory),
      exit_code: local.body.status === "failed" ? 1 : 0,
      wall_ms: null,
      authority_sha256: await fileDigest(`${directory}/authority.json`),
    });
    ensure(
      local.body.status === "passed",
      "Genuine GMK failure retained; no hosted replay",
    );
    return;
  }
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
    source: "hosted",
    binding: context,
    project,
    index,
    total: shard.total,
    plan_sha256: digest(plan),
    manifest,
    inventory_sha256: orderedDigest(shard.inventory),
    exit_code: exitCode,
    wall_ms: Date.now() - started,
    authority_id: authorityId,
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
      (receipt.source === "gmk"
        ? receipt.wall_ms === null &&
          /^[a-f0-9]{64}$/.test(receipt.authority_sha256)
        : receipt.source === "hosted" &&
          (plan.offer === null
            ? receipt.authority_id === null
            : Number.isSafeInteger(receipt.authority_id) &&
              receipt.authority_id > 0) &&
          Number.isFinite(receipt.wall_ms) &&
          receipt.wall_ms > 0 &&
          /^[a-f0-9]{64}$/.test(receipt.blob_sha256) &&
          /^[a-f0-9]{64}$/.test(receipt.report_sha256)),
    "Invalid, stale or failed shard receipt",
  );
}

async function aggregate(directory, project, context) {
  const started = Date.now();
  ensure(PROJECTS.includes(project), "Unexpected project");
  const plan = await json(".ci-plan/plan.json");
  validatePlan(plan, context);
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
  let localSlots = 0;
  const manifest = await fileDigest(".ci-plan/plan.json");
  const hostedInventory = [];
  const results = new Map();
  let failed = false;
  // Share one retry window across the eight independent GETs.
  const authorities =
    plan.offer === null
      ? []
      : await Promise.all(
          expected.shards.map((shard) =>
            findReceipt(
              context,
              `${project}-${shard.index}`,
              LIVE_READ_ATTEMPTS,
            ),
          ),
        );
  for (const shard of expected.shards) {
    const check = authorities[shard.index - 1];
    const path = `${directory}/${prefix}${shard.index}`;
    const receipt = await json(`${path}/receipt.json`);
    validateReceipt(receipt, plan, project, shard, true);
    ensure(receipt.manifest === manifest, "Wrong raw plan manifest");
    let compact;
    if (receipt.source === "gmk") {
      localSlots++;
      ensure(
        plan.offer !== null &&
          receipt.authority_sha256 ===
            (await fileDigest(`${path}/authority.json`)),
        "Invalid local authority bytes",
      );
      const authority = await json(`${path}/authority.json`);
      compact = verifySlot(
        check,
        plan,
        project,
        shard,
        manifest,
        authority.check,
      ).body;
      compactValid(compact, shard.inventory.length);
      ensure(
        same(canonical(authority.body), canonical(compact)),
        "Local evidence mismatch",
      );
    } else {
      if (plan.offer !== null) {
        ensure(
          check?.id === receipt.authority_id &&
            slotReceipt(check, plan, project, shard, manifest).status ===
              "hosted",
          "Missing live authorization for hosted slot",
        );
      }
      elapsed.push(receipt.wall_ms);
      ensure(
        receipt.blob_sha256 === (await fileDigest(`${path}/blob.zip`)) &&
          receipt.report_sha256 === (await fileDigest(`${path}/report.json`)) &&
          same(keys(await json(`${path}/report.json`)), shard.inventory),
        "Shard artifact bytes or outcomes do not match receipt",
      );
      compact = compactResults(
        await json(`${path}/report.json`),
        shard.inventory,
      );
      hostedInventory.push(...shard.inventory);
      await copyFile(`${path}/blob.zip`, `${blobs}/report-${shard.index}.zip`);
    }
    ensure(
      (receipt.exit_code === 0) === (compact.status === "passed"),
      "Process and authoritative case dispositions disagree",
    );
    const saved = await json(`${path}/result.json`);
    ensure(
      saved.manifest === manifest &&
        saved.inventory === orderedDigest(shard.inventory) &&
        same(saved.results, compact.results) &&
        saved.status === compact.status,
      "Slot result does not match authoritative evidence",
    );
    shard.inventory.forEach((key, i) =>
      results.set(key, {
        source: receipt.source,
        result: compact.results[i],
        slot: shard.index,
      }),
    );
    failed ||= compact.status === "failed";
  }
  const merged = resolve(".ci-merged.json");
  if (hostedInventory.length) {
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
    const report = await json(merged);
    hostedInventory.sort();
    ensure(
      same(keys(report), hostedInventory),
      "Merged report is incomplete or duplicated",
    );
    const mergedCompact = compactResults(report, hostedInventory);
    ensure(
      code === 0 || mergedCompact.status === "failed",
      "Merge process failed without hosted failure evidence",
    );
    hostedInventory.forEach((key, i) =>
      ensure(
        same(results.get(key).result, mergedCompact.results[i]),
        "Merged hosted disposition changed",
      ),
    );
  }
  ensure(
    results.size === expected.inventory.length &&
      expected.inventory.every((key) => results.has(key)),
    "Incomplete combined authority",
  );
  // One authoritative combined report, without fabricating local Playwright blobs.
  await save(".ci-authoritative.json", {
    version: 1,
    binding: context,
    manifest,
    offer: plan.offer,
    project,
    status: failed ? "failed" : "passed",
    timing: {
      hosted_max_fixture_ms: elapsed.length ? Math.max(...elapsed) : null,
      local_fixture_ms: null,
      local_slots: localSlots,
    },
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
    `Complete disjoint hosted/local authority verified; status: ${failed ? "failed" : "passed"}.`,
    `Estimated slowest shard: ${Math.ceil(expected.estimated_max_ms / 1000)}s; unknown timings: ${expected.unknown_tests}.`,
    `Measured slowest hosted fixture/test process: ${elapsed.length ? `${Math.ceil(Math.max(...elapsed) / 1000)}s` : "unknown (no hosted process)"}; local fixture elapsed: ${localSlots ? `unknown (${localSlots} slots)` : "not applicable"}; aggregate verification: ${Date.now() - started}ms.`,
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
    ["plan", "offer", "wait", "run", "aggregate"].includes(mode),
    "Unknown shard operation",
  );
  // Workflow-owned fixed directories only; never accept a GMK/local path.
  ensure(
    directory ===
      {
        plan: ".ci-plan",
        offer: ".ci-plan",
        wait: ".ci-shard",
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
    // No parent: retain the hosted-only sentinel.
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
  if (mode === "offer") {
    const plan = await json(`${directory}/plan.json`);
    validatePlan(plan, context);
    ensure(plan.offer === null, "Plan already accepted an offer");
    plan.offer = await acceptOffer(
      plan,
      findReceipt,
      env.IS_FORK === "true",
      async (bounds) =>
        replanOffer(
          plan,
          bounds,
          durationData(await json(".github/playwright-durations.json")),
          (p, i, n) => listed(directory, p, i, n),
        ),
    );
    await save(`${directory}/plan.json`, plan);
    await writeOutputs(plan);
    return;
  }
  if (mode === "aggregate") return aggregate(directory, project, context);
  ensure(/^[1-9]\d*$/.test(rawIndex ?? ""), "Invalid native shard index");
  if (mode === "wait") {
    const plan = await json(".ci-plan/plan.json");
    validatePlan(plan, context);
    ensure(PROJECTS.includes(project), "Unexpected project");
    const shard = plan.projects[project].shards[Number(rawIndex) - 1];
    ensure(shard, "Unknown wait slot");
    const route = await waitForSlot(
      plan,
      project,
      shard,
      await fileDigest(".ci-plan/plan.json"),
    );
    await save(".ci-route.json", route);
    if (route.source === "blocked") {
      console.error(
        "GMK slot blocked or receipt unavailable; no browser was started.",
      );
      throw new Error("No authoritative routing decision");
    }
    await writeFile(
      process.env.GITHUB_OUTPUT,
      `hosted=${route.source === "hosted"}\n`,
      { flag: "a" },
    );
    return;
  }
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
