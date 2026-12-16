import { expect, it } from "vitest";
import {
  digest,
  orderedDigest,
  validatePlan,
  validateReceipt,
} from "../../scripts/ci/browser-shards.mjs";

const head = "a".repeat(40);
const currentBinding = {
  repository_id: 1170214050,
  repository: "TheTexta/portfolio",
  run_id: 123,
  attempt: 2,
  event: "push",
  sha: head,
  head_sha: head,
  base_sha: "b".repeat(40),
  workflow: "c".repeat(40),
  pr: null,
};
const previousBinding = { ...currentBinding, attempt: 1 };

function projectPlan(project: "desktop" | "mobile") {
  const inventory = [
    JSON.stringify([project, "tests/e2e/fixture.spec.ts", 1, 1, ["fixture"]]),
  ];
  return { inventory, shards: [{ index: 1, total: 1, inventory }] };
}

const currentPlan = {
  version: 1,
  binding: currentBinding,
  projects: {
    desktop: projectPlan("desktop"),
    mobile: projectPlan("mobile"),
  },
  offer: null,
};
const shard = currentPlan.projects.desktop.shards[0];
const currentReceipt = {
  version: 1,
  source: "hosted",
  binding: currentBinding,
  project: "desktop",
  index: shard.index,
  total: shard.total,
  plan_sha256: digest(currentPlan),
  inventory_sha256: orderedDigest(shard.inventory),
  exit_code: 0,
  wall_ms: 10,
  authority_id: null,
  blob_sha256: "d".repeat(64),
  report_sha256: "e".repeat(64),
};

it("accepts the current plan and its matching hosted receipt", () => {
  expect(() => validatePlan(currentPlan, currentBinding)).not.toThrow();
  expect(() =>
    validateReceipt(currentReceipt, currentPlan, "desktop", shard),
  ).not.toThrow();
});

it("rejects the same run's previous-attempt plan", () => {
  const previousPlan = { ...currentPlan, binding: previousBinding };

  expect(() => validatePlan(previousPlan, previousBinding)).not.toThrow();
  expect(() => validatePlan(previousPlan, currentBinding)).toThrow(
    "Stale or foreign shard plan",
  );
});

it("rejects a previous-attempt hosted receipt with the current plan digest", () => {
  const previousReceipt = { ...currentReceipt, binding: previousBinding };

  expect(() =>
    validateReceipt(previousReceipt, currentPlan, "desktop", shard),
  ).toThrow("Invalid, stale or failed shard receipt");
});

it("rejects a current receipt with the previous attempt's plan digest", () => {
  const staleDigest = {
    ...currentReceipt,
    plan_sha256: digest({ ...currentPlan, binding: previousBinding }),
  };

  expect(() =>
    validateReceipt(staleDigest, currentPlan, "desktop", shard),
  ).toThrow("Invalid, stale or failed shard receipt");
});
