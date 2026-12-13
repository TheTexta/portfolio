import type { Project } from "@/lib/shared-cms/access";

export const projects: Record<Project, string> = {
  portfolio: "Photo Graph",
  anya: "Anya",
  arnaud: "Arnaud",
  elliot: "Elliot",
  bur1alrites: "bur1alrites",
};
export const projectKeys = Object.keys(projects) as Project[];
export const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const states = ["ok", "warning", "critical", "unknown"] as const;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function projectKey(value: unknown): value is Project {
  return typeof value === "string" && Object.hasOwn(projects, value);
}

export function changeRequest(input: unknown) {
  if (!record(input) || !projectKey(input.project)) return null;
  const { project, action, user } = input;
  if (action === "register" && Object.keys(input).length === 2) {
    return { project, action } as const;
  }
  if (
    (action === "grant" || action === "revoke") &&
    typeof user === "string" &&
    uuid.test(user) &&
    Object.keys(input).length === 3
  ) {
    return { project, action, user: user.toLowerCase() } as const;
  }
  return null;
}

export type Change = NonNullable<ReturnType<typeof changeRequest>>;

function choice<T extends string>(value: unknown, allowed: readonly T[]) {
  return allowed.find((item) => item === value);
}

function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

function timestamp(value: unknown) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    throw Error("Invalid timestamp");
  }
  return new Date(value).toISOString();
}

function identifier(value: unknown) {
  if (typeof value !== "string" || !uuid.test(value))
    throw Error("Invalid account");
  return value.toLowerCase();
}

// A collector cannot place raw logs, arbitrary URLs or customer names in the UI.
function readReport(input: unknown) {
  const data = record(input) ? input : {};
  const site = count(data.siteStatus);
  return {
    status: choice(data.status, states) ?? "unknown",
    siteStatus: site && site >= 100 && site <= 599 ? site : undefined,
    worker: choice(data.worker, states),
    cleanup: choice(data.cleanup, states),
    queueDepth: count(data.queueDepth),
    leased: count(data.leased),
    freeBytes: count(data.freeBytes),
    reserveBytes: count(data.reserveBytes),
    storageBytes: count(data.storageBytes),
    streamFailures: count(data.streamFailures),
    deploy: choice(data.deploy, [
      "ready",
      "building",
      "error",
      "unknown",
    ] as const),
    revision:
      typeof data.revision === "string" &&
      /^[a-f0-9]{7,40}$/.test(data.revision)
        ? data.revision.slice(0, 8)
        : undefined,
  };
}

export function readOperations(input: unknown) {
  if (!record(input)) throw Error("Missing summary");
  function rows(value: unknown) {
    if (!Array.isArray(value)) throw Error("Missing records");
    return value.map((item: unknown) => {
      if (!record(item) || !projectKey(item.project))
        throw Error("Invalid project");
      return { item, project: item.project };
    });
  }
  return {
    projects: rows(input.projects).map(({ project, item }) => ({
      project,
      registered: timestamp(item.registered_at),
    })),
    members: rows(input.members).map(({ project, item }) => ({
      project,
      user: identifier(item.user_id),
    })),
    reports: rows(input.reports).map(({ project, item }) => ({
      project,
      observed: timestamp(item.observed_at),
      ...readReport(item.report),
    })),
    audit: rows(input.audit).map(({ project, item }) => ({
      project,
      created: timestamp(item.created_at),
      action:
        item.action === "project_registered"
          ? "Project registered"
          : item.action === "access_granted"
            ? "Shared membership granted"
            : item.action === "access_revoked"
              ? "Shared membership revoked"
              : "Change",
      user: item.user_id == null ? null : identifier(item.user_id),
    })),
  };
}

export type Summary = ReturnType<typeof readOperations>;
export type Report = Summary["reports"][number];

export function reportStatus(report: Report | undefined, now: number) {
  if (!report) return "unknown";
  const age = now - Date.parse(report.observed);
  if (!Number.isFinite(age) || age < -30_000) return "unknown";
  return age > 5 * 60_000 ? "stale" : report.status;
}
