import { expect, it } from "vitest";
import {
  fleetCheckPassed,
  fleetFreshness,
  fleetSiteIds,
  MAX_FLEET_CHECKS,
  MAX_FLEET_REPORT_BYTES,
  parseFleetReport,
  readFleetFile,
} from "@/lib/fleet-report";
import { changeRequest, projectKeys } from "@/lib/operations";

const sample = {
  version: 1,
  sampledAt: "2026-12-12T12:00:00.000Z",
  checks: [{ id: "Portfolio:HTTP_1.test-2", ok: true, status: 200, ms: 0 }],
  sites: [
    {
      id: "portfolio",
      revision: "abcdef0",
      deploy: "ready",
      bytes: 0,
      bytesPerDay: -12.5,
    },
    { id: "mybrain" },
  ],
};
const parse = (value: unknown) => parseFleetReport(JSON.stringify(value));

it("projects only trusted fields, discarding reason and every other free-text field", () => {
  const report = parse({
    ...sample,
    private: "secret",
    checks: [{ ...sample.checks[0], reason: "secret", url: "secret" }],
    sites: [{ ...sample.sites[0], logs: "secret" }],
  });
  expect(report.checks).toEqual(sample.checks);
  expect(report.sites[0]).toEqual(sample.sites[0]);
  expect(JSON.stringify(report)).not.toContain("secret");
  expect(report.sites[0].bytes).toBe(0);
  expect(report.checks[0].ms).toBe(0);
  expect(report.sites[0].bytesPerDay).toBe(-12.5);
});

it("keeps nullable measurements unknown and does not invent measurements or sites", () => {
  const report = parse({
    ...sample,
    checks: [{ id: "tcp", ok: false, status: null, ms: null }],
    sites: [{ id: "mybrain", bytesPerDay: 0 }],
  });
  expect(report.checks[0]).toEqual({
    id: "tcp",
    ok: false,
    status: null,
    ms: null,
  });
  expect(report.sites[0].bytes).toBeUndefined();
  expect(report.sites[0].bytesPerDay).toBe(0);
  expect(parse({ ...sample, checks: [], sites: [] }).checks).toEqual([]);
});

it("has six report-only site IDs without changing the five-project authority", () => {
  expect(fleetSiteIds).toContain("mybrain");
  expect(fleetSiteIds).toHaveLength(6);
  expect(projectKeys).toHaveLength(5);
  expect(changeRequest({ action: "register", project: "mybrain" })).toBeNull();
  expect(
    changeRequest({
      action: "grant",
      project: "mybrain",
      user: "11111111-1111-4111-8111-111111111111",
    }),
  ).toBeNull();
});

it.each([
  null,
  [],
  {},
  { ...sample, version: 2 },
  { ...sample, checks: {} },
  { ...sample, sites: null },
  { ...sample, sampledAt: "2026-12-12" },
  { ...sample, sampledAt: "2026-12-12T12:00:00+00:00" },
  { ...sample, sampledAt: "2026-02-30T12:00:00Z" },
  { ...sample, sampledAt: "private" },
])("rejects malformed/versioned roots without leaking source text", (value) => {
  expect(() => parse(value)).toThrow("Invalid fleet report.");
});

it.each([
  { id: "" },
  { id: "a".repeat(65) },
  { id: "https://private" },
  { id: "<script>" },
  { id: "a\nb" },
  { id: "é" },
  { ok: "true" },
  { ok: undefined },
  { status: undefined },
  { status: 99 },
  { status: 600 },
  { status: 200.1 },
  { status: "200" },
  { ms: undefined },
  { ms: -1 },
  { ms: "0" },
])("rejects invalid probe fields: %j", (changes) => {
  expect(() =>
    parse({ ...sample, checks: [{ ...sample.checks[0], ...changes }] }),
  ).toThrow();
});

it.each([
  { id: "constructor" },
  { id: "__proto__" },
  { id: "unknown" },
  { id: "PORTFOLIO" },
  { revision: "ABCDEF0" },
  { revision: "a".repeat(41) },
  { revision: "a".repeat(6) },
  { deploy: "success" },
  { deploy: null },
  { bytes: -1 },
  { bytes: 0.1 },
  { bytes: Number.MAX_SAFE_INTEGER + 1 },
  { bytesPerDay: "0" },
  { bytesPerDay: null },
])("rejects invalid site fields: %j", (changes) => {
  expect(() =>
    parse({ ...sample, sites: [{ ...sample.sites[0], ...changes }] }),
  ).toThrow();
});

it("rejects duplicate records, excessive counts and nonfinite JSON numbers", () => {
  expect(() =>
    parse({ ...sample, checks: [sample.checks[0], sample.checks[0]] }),
  ).toThrow();
  expect(() =>
    parse({ ...sample, sites: [sample.sites[0], sample.sites[0]] }),
  ).toThrow();
  expect(() =>
    parse({
      ...sample,
      checks: Array.from({ length: MAX_FLEET_CHECKS + 1 }, (_, i) => ({
        ...sample.checks[0],
        id: `p${i}`,
      })),
    }),
  ).toThrow();
  expect(() =>
    parse({ ...sample, sites: Array(7).fill(sample.sites[0]) }),
  ).toThrow();
  const text = JSON.stringify(sample).replace(
    '"bytesPerDay":-12.5',
    '"bytesPerDay":1e400',
  );
  expect(() => parseFleetReport(text)).toThrow();
  expect(() => parseFleetReport('{"secret"')).toThrow("Invalid fleet report.");
});

it("bounds input bytes, including multibyte text, before parsing or reading a file", async () => {
  expect(() =>
    parseFleetReport(" ".repeat(MAX_FLEET_REPORT_BYTES + 1)),
  ).toThrow("exceeds");
  expect(() =>
    parse({ ...sample, reason: "é".repeat(MAX_FLEET_REPORT_BYTES / 2) }),
  ).toThrow("exceeds");
  await expect(
    readFleetFile(new Blob([" ".repeat(MAX_FLEET_REPORT_BYTES + 1)])),
  ).rejects.toThrow("exceeds");
  await expect(
    readFleetFile(new Blob([JSON.stringify(sample)])),
  ).resolves.toEqual(parse(sample));
});

it("normalizes UTC seconds and fractional timestamps, distinguishing stale and future samples", () => {
  const report = parse(sample);
  const now = Date.parse(sample.sampledAt);
  expect(
    parse({ ...sample, sampledAt: "2026-12-12T12:00:00Z" }).sampledAt,
  ).toBe(sample.sampledAt);
  expect(
    parse({ ...sample, sampledAt: "2026-12-12T12:00:00.1Z" }).sampledAt,
  ).toBe("2026-12-12T12:00:00.100Z");
  expect(fleetFreshness(report, now)).toBe("Fresh sample");
  expect(fleetFreshness(report, now + 300001)).toBe("Stale sample");
  expect(fleetFreshness(report, now - 30001)).toBe("Unknown time");
  expect(fleetFreshness(report, NaN)).toBe("Unknown time");
});

it("requires explicit success and does not accept contradictory HTTP errors", () => {
  const check = parse(sample).checks[0];
  expect(fleetCheckPassed(check)).toBe(true);
  expect(fleetCheckPassed({ ...check, status: null })).toBe(true);
  expect(fleetCheckPassed({ ...check, ok: false })).toBe(false);
  expect(fleetCheckPassed({ ...check, status: 503 })).toBe(false);
  expect(fleetCheckPassed({ ...check, status: 100 })).toBe(false);
  expect(fleetCheckPassed({ ...check, status: 401 })).toBe(false);
  for (const id of [
    "inventory.api.unauthenticated",
    "api.gateway.unauthenticated",
  ]) {
    expect(fleetCheckPassed({ ...check, id, status: 401 })).toBe(true);
    expect(fleetCheckPassed({ ...check, id, status: 200 })).toBe(false);
  }
});
