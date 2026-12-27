import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import AdmZip from "adm-zip";
import {
  inspectionTestList,
  publishInspectionSummary,
} from "./photo-graph.mjs";

const keyboard =
  "short both-open settings and browsing retain real pointer and keyboard access";
const wheel =
  "hover warms the preview and wheel inspection waits for release before centring";
const touch =
  "touch pinch holds the photo until lift, reverses and supports a fresh tap";
const expectedCases = ["2d", "3d"].flatMap((mode) => [
  [
    "desktop",
    "photo-graph-keyboard-layout.spec.ts",
    `${mode}: ${keyboard}`,
    `both-open-${mode}-844.png`,
  ],
  ["desktop", "photo-graph-3d.spec.ts", `${mode}: ${wheel}`],
  [
    "mobile",
    "photo-graph-3d.spec.ts",
    `${mode}: ${touch}`,
    `touch-${mode}.png`,
  ],
]);
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
const jpeg = Buffer.from(
  "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKEAH//Z",
  "base64",
);
const framePath = "screencast/page@fixture-1.jpeg";
const testTracePath = "test.trace";
const browserTracePath = "0-trace.trace";

function traceEvents(origin, ...events) {
  return [{ type: "context-options", origin, version: 10 }, ...events]
    .map((event) => JSON.stringify(event) + "\n")
    .join("");
}

function traceZip(overrides) {
  const zip = new AdmZip();
  const entries = {
    [testTracePath]: traceEvents(
      "testRunner",
      {
        type: "before",
        callId: "step@1",
        startTime: 1,
        class: "Test",
        method: "test.step",
      },
      { type: "after", callId: "step@1", endTime: 2 },
    ),
    [browserTracePath]: traceEvents("library", {
      type: "screencast-frame",
      pageId: "page@fixture",
      timestamp: 1,
      width: 1,
      height: 1,
      file: framePath,
    }),
    "1-trace.trace": traceEvents("library"),
    [framePath]: jpeg,
    ...overrides,
  };
  for (const [name, contents] of Object.entries(entries)) {
    if (contents !== null) zip.addFile(name, Buffer.from(contents));
  }
  return zip.toBuffer();
}

const zip = traceZip();

async function fixture(t) {
  const dir = await mkdtemp(
    join(dirname(fileURLToPath(import.meta.url)), ".photo-evidence-test-"),
  );
  t.after(() => rm(dir, { recursive: true, force: true }));
  const artifacts = [];
  const specs = [];
  for (const [projectName, file, title, screenshot] of expectedCases) {
    const relativeBase = `results/${projectName}-${specs.length}`;
    await mkdir(join(dir, relativeBase), { recursive: true });
    const trace = `${relativeBase}/trace.zip`;
    artifacts.push(trace);
    await writeFile(join(dir, trace), zip);
    if (screenshot) {
      const relativeScreenshot = `${relativeBase}/${screenshot}`;
      artifacts.push(relativeScreenshot);
      await writeFile(join(dir, relativeScreenshot), png);
    }
    specs.push({
      file,
      title,
      tests: [
        {
          projectName,
          expectedStatus: "passed",
          status: "expected",
          results: [
            {
              status: "passed",
              retry: 0,
              errors: [],
              attachments: [
                {
                  name: "trace",
                  contentType: "application/zip",
                  path: join(dir, trace),
                },
              ],
            },
          ],
        },
      ],
    });
  }
  const report = { suites: [{ specs }], errors: [] };
  return {
    dir,
    artifacts,
    report,
    specs,
    async save() {
      await writeFile(join(dir, "playwright.json"), JSON.stringify(report));
    },
  };
}

test("the generated Playwright selection pins the real file, project and title", () => {
  assert.deepEqual(
    inspectionTestList().trimEnd().split("\n"),
    expectedCases.map(
      ([project, file, title]) => `[${project}] › ${file} › ${title}`,
    ),
  );
});

test("publishes exactly the passing case identities and portable paths", async (t) => {
  const run = await fixture(t);
  await run.save();
  await publishInspectionSummary(run.dir, 0);
  const output = JSON.parse(
    await readFile(join(run.dir, "summary.json"), "utf8"),
  );
  assert.deepEqual(output, {
    cases: expectedCases.map(([project, , title]) => ({ project, title })),
    artifacts: run.artifacts,
  });
  assert.equal(
    output.artifacts.filter((path) => path.endsWith(".zip")).length,
    6,
  );
  assert.equal(
    output.artifacts.filter((path) => path.endsWith(".png")).length,
    4,
  );
});

test("does not publish a summary when evidence is incomplete or inconsistent", async (t) => {
  const failures = [
    ["test process failed", () => {}, /Playwright inspection failed/, 1],
    [
      "report has global errors",
      ({ report }) => report.errors.push({ message: "fixture failed" }),
      /complete, error-free/,
    ],
    [
      "case missing on its required project",
      ({ specs }) => {
        specs[2].tests[0].projectName = "desktop";
      },
      /Expected exactly one result for \[mobile\]/,
    ],
    [
      "case duplicated",
      ({ specs }) => specs.push(specs[0]),
      /Expected exactly one result/,
    ],
    [
      "additional unrelated case",
      ({ specs }) => specs.push({ ...specs[0], title: "Unrelated case" }),
      /Unexpected Playwright results/,
    ],
    [
      "required case skipped",
      ({ specs }) => {
        const row = specs[0].tests[0];
        row.status = "skipped";
        row.expectedStatus = "skipped";
        row.results[0].status = "skipped";
      },
      /Required case did not pass/,
    ],
    [
      "required case failed",
      ({ specs }) => {
        const row = specs[0].tests[0];
        row.status = "unexpected";
        row.results[0].status = "failed";
      },
      /Required case did not pass/,
    ],
    [
      "retried case passed",
      ({ specs }) => {
        const row = specs[0].tests[0];
        row.status = "flaky";
        row.results.push({ ...row.results[0], retry: 1 });
      },
      /Required case did not pass/,
    ],
    [
      "trace attachment missing",
      ({ specs }) => specs[0].tests[0].results[0].attachments.pop(),
      /no unique trace/,
    ],
    [
      "trace is missing on disk",
      ({ dir, artifacts }) => rm(join(dir, artifacts[0])),
      /ENOENT/,
    ],
    [
      "desktop screenshot missing",
      ({ dir, artifacts }) => rm(join(dir, artifacts[1])),
      /ENOENT/,
    ],
    [
      "mobile screenshot missing",
      ({ dir, artifacts }) => rm(join(dir, artifacts[4])),
      /ENOENT/,
    ],
    [
      "bad trace signature",
      ({ dir, artifacts }) => writeFile(join(dir, artifacts[0]), "not a trace"),
      /Invalid \.zip evidence/,
    ],
    [
      "bad screenshot signature",
      ({ dir, artifacts }) => writeFile(join(dir, artifacts[1]), zip),
      /Invalid \.png evidence/,
    ],
    [
      "trace points outside the result tree",
      ({ dir, specs }) => {
        specs[0].tests[0].results[0].attachments[0].path = join(
          dir,
          "external.zip",
        );
      },
      /must be inside the run's results directory/,
    ],
    [
      "trace symlink",
      async ({ dir, artifacts }) => {
        const path = join(dir, artifacts[0]);
        await rm(path);
        await symlink(join(dir, artifacts[2]), path);
      },
      /without symlinks/,
    ],
  ];
  for (const [name, corrupt, error, exitCode = 0] of failures) {
    await t.test(name, async (t) => {
      const run = await fixture(t);
      await corrupt(run);
      await run.save();
      await assert.rejects(publishInspectionSummary(run.dir, exitCode), error);
      await assert.rejects(readFile(join(run.dir, "summary.json")), {
        code: "ENOENT",
      });
    });
  }
});

test("does not publish a summary for invalid Playwright trace archives", async (t) => {
  const unrelated = new AdmZip();
  unrelated.addFile("notes.txt", Buffer.from("Not a Playwright trace"));

  const badCrc = Buffer.from(zip);
  const centralDirectory = badCrc.readUInt32LE(badCrc.length - 6);
  badCrc[centralDirectory + 16] ^= 1;

  const failures = [
    ["ZIP signature and one byte", Buffer.from("504b030400", "hex")],
    ["truncated archive", zip.subarray(0, -1)],
    ["empty archive", new AdmZip().toBuffer()],
    ["unrelated archive", unrelated.toBuffer()],
    ["bad central directory CRC", badCrc],
    ["missing test.trace", traceZip({ [testTracePath]: null })],
    ["empty test.trace", traceZip({ [testTracePath]: "" })],
    ["malformed test.trace", traceZip({ [testTracePath]: "{broken" })],
    [
      "test.trace without completed test actions",
      traceZip({ [testTracePath]: traceEvents("testRunner") }),
    ],
    [
      "missing browser trace",
      traceZip({ [browserTracePath]: null, "1-trace.trace": null }),
    ],
    ["malformed browser trace", traceZip({ [browserTracePath]: "[]" })],
    [
      "browser trace without screencast frames",
      traceZip({ [browserTracePath]: traceEvents("library") }),
    ],
    ["missing frame resource", traceZip({ [framePath]: null })],
    ["malformed frame resource", traceZip({ [framePath]: png })],
  ];

  for (const [name, bytes] of failures) {
    await t.test(name, async (t) => {
      const run = await fixture(t);
      await writeFile(join(run.dir, run.artifacts[0]), bytes);
      await run.save();
      await assert.rejects(
        publishInspectionSummary(run.dir, 0),
        /Invalid \.zip evidence/,
      );
      await assert.rejects(readFile(join(run.dir, "summary.json")), {
        code: "ENOENT",
      });
    });
  }
});
