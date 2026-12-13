// Deliberately independent of shared CMS project/access keys. Mybrain is report-only.
export const fleetSites = {
  portfolio: "Portfolio",
  elliot: "Elliot",
  arnaud: "Arnaud",
  anya: "Anya",
  bur1alrites: "bur1alrites",
  mybrain: "Mybrain",
} as const;
export type FleetSite = keyof typeof fleetSites;
export const fleetSiteIds = Object.keys(fleetSites) as FleetSite[];
export const MAX_FLEET_REPORT_BYTES = 256 * 1024;
export const MAX_FLEET_CHECKS = 256;

type Check = {
  id: string;
  ok: boolean;
  status: number | null;
  ms: number | null;
};
type Site = {
  id: FleetSite;
  revision?: string;
  deploy?: "ready" | "error" | "building" | "unknown";
  bytes?: number;
  bytesPerDay?: number;
};
export type FleetReport = {
  version: 1;
  sampledAt: string;
  checks: Check[];
  sites: Site[];
};

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function sampledAt(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)
  )
    throw Error();
  const normalized = value.replace(
    /(?:\.(\d{1,3}))?Z$/,
    (_, fraction = "") => `.${fraction.padEnd(3, "0")}Z`,
  );
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== normalized)
    throw Error();
  return normalized;
}

export function parseFleetReport(text: string): FleetReport {
  // Bound both UTF-16 input and encoded bytes before JSON parsing.
  if (
    text.length > MAX_FLEET_REPORT_BYTES ||
    new TextEncoder().encode(text).byteLength > MAX_FLEET_REPORT_BYTES
  )
    throw Error("Fleet report exceeds 256 KiB.");
  try {
    const data: unknown = JSON.parse(text);
    if (
      !record(data) ||
      data.version !== 1 ||
      !Array.isArray(data.checks) ||
      data.checks.length > MAX_FLEET_CHECKS ||
      !Array.isArray(data.sites) ||
      data.sites.length > fleetSiteIds.length
    )
      throw Error();
    const seenChecks = new Set<string>();
    const checks = data.checks.map((item: unknown): Check => {
      if (
        !record(item) ||
        typeof item.id !== "string" ||
        !/^[A-Za-z0-9.:_-]{1,64}$/.test(item.id) ||
        seenChecks.has(item.id) ||
        typeof item.ok !== "boolean" ||
        !(
          item.status === null ||
          (finite(item.status) &&
            Number.isInteger(item.status) &&
            item.status >= 100 &&
            item.status <= 599)
        ) ||
        !(item.ms === null || (finite(item.ms) && item.ms >= 0))
      )
        throw Error();
      seenChecks.add(item.id);
      // Never retain reason, URLs, logs, names or other collector free text.
      return { id: item.id, ok: item.ok, status: item.status, ms: item.ms };
    });
    const seenSites = new Set<string>();
    const sites = data.sites.map((item: unknown): Site => {
      if (
        !record(item) ||
        typeof item.id !== "string" ||
        !Object.hasOwn(fleetSites, item.id) ||
        seenSites.has(item.id) ||
        (item.revision !== undefined &&
          (typeof item.revision !== "string" ||
            !/^[a-f0-9]{7,40}$/.test(item.revision))) ||
        (item.deploy !== undefined &&
          !["ready", "error", "building", "unknown"].includes(
            item.deploy as string,
          )) ||
        (item.bytes !== undefined &&
          (!finite(item.bytes) ||
            !Number.isSafeInteger(item.bytes) ||
            item.bytes < 0)) ||
        (item.bytesPerDay !== undefined && !finite(item.bytesPerDay))
      )
        throw Error();
      seenSites.add(item.id);
      return {
        id: item.id as FleetSite,
        ...(item.revision === undefined ? {} : { revision: item.revision }),
        ...(item.deploy === undefined ? {} : { deploy: item.deploy }),
        ...(item.bytes === undefined ? {} : { bytes: item.bytes }),
        ...(item.bytesPerDay === undefined
          ? {}
          : { bytesPerDay: item.bytesPerDay }),
      } as Site;
    });
    return { version: 1, sampledAt: sampledAt(data.sampledAt), checks, sites };
  } catch {
    // JSON parser/collector errors can contain private source text.
    throw Error("Invalid fleet report. Choose a version 1 fleet JSON file.");
  }
}

export async function readFleetFile(file: Blob): Promise<FleetReport> {
  if (file.size > MAX_FLEET_REPORT_BYTES)
    throw Error("Fleet report exceeds 256 KiB.");
  return parseFleetReport(
    await file.slice(0, MAX_FLEET_REPORT_BYTES + 1).text(),
  );
}

export function fleetFreshness(report: FleetReport, now: number) {
  const age = now - Date.parse(report.sampledAt);
  if (!Number.isFinite(age) || age < -30_000) return "Unknown time";
  return age > 5 * 60_000 ? "Stale sample" : "Fresh sample";
}

export function fleetCheckPassed(check: Check) {
  if (
    check.id === "inventory.api.unauthenticated" ||
    check.id === "api.gateway.unauthenticated"
  )
    return check.ok && check.status === 401;
  // A contradictory HTTP error never becomes healthy solely because ok is true.
  return (
    check.ok &&
    (check.status === null || (check.status >= 200 && check.status < 400))
  );
}
