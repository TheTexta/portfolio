import "server-only";

import { createMediaServer } from "@/lib/dextery-media/dextery-server";
import {
  assetStatuses,
  isMediaProject,
  mediaKinds,
  type MediaProject,
} from "@/lib/media/projects";
import type { LegacyInventory } from "@/lib/media/legacy";
import type { MediaUsage } from "@/lib/media/usage";
import { uuid } from "@/lib/operations";

export function ownerMediaCredentials(project: MediaProject) {
  const origin = process.env.DEXTERY_MEDIA_ORIGIN;
  const raw = process.env.DEXTERY_MEDIA_OWNER_TOKENS_JSON;
  if (!origin || !raw) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const entries = Object.entries(json);
  if (
    !entries.every(
      ([key, token]) =>
        isMediaProject(key) &&
        typeof token === "string" &&
        /^[\x21-\x7e]{1,1024}$/.test(token),
    ) ||
    new Set(entries.map(([, token]) => token)).size !== entries.length
  )
    return null;
  const token = Object.hasOwn(json, project)
    ? (json as Partial<Record<MediaProject, string>>)[project]
    : undefined;
  return token ? { origin, token } : null;
}

export function ownerMediaServer(project: MediaProject) {
  const credentials = ownerMediaCredentials(project);
  return credentials ? createMediaServer(credentials) : null;
}

export async function readOwnerMedia(
  project: MediaProject,
  path: "/usage" | "/legacy-assets" | "/assets",
  query = "",
  signal = AbortSignal.timeout(10_000),
) {
  const credentials = ownerMediaCredentials(project);
  if (!credentials) return null;
  // Use the shared SDK's canonical HTTPS-origin and bearer checks here too.
  createMediaServer(credentials);
  const response = await fetch(new URL(`${path}${query}`, credentials.origin), {
    headers: {
      Authorization: `Bearer ${credentials.token}`,
      Accept: "application/json",
    },
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (!response.ok) return null;
  return (await response.json()) as unknown;
}

export function parseLegacyFilters(params: URLSearchParams) {
  const result = new URLSearchParams();
  for (const [name, value] of params) {
    if (result.has(name)) return null;
    switch (name) {
      case "kind":
        if (!mediaKinds.some((kind) => kind === value)) return null;
        break;
      case "q":
        if (value.length > 255 || value.includes("\0")) return null;
        break;
      case "limit":
        if (
          !/^\d{1,3}$/.test(value) ||
          Number(value) < 1 ||
          Number(value) > 100
        )
          return null;
        break;
      case "offset":
        if (!/^\d{1,10}$/.test(value) || Number(value) > 2_147_483_647)
          return null;
        break;
      default:
        return null;
    }
    result.set(name, value);
  }
  if (!result.has("limit")) result.set("limit", "24");
  return `?${result}`;
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function usageFromService(value: unknown): MediaUsage | null {
  if (!record(value) || !record(value.statuses) || !record(value.jobs))
    return null;
  const { assets, references, originalBytes, generatedBytes, statuses, jobs } =
    value;
  if (
    !count(assets) ||
    !count(references) ||
    !count(originalBytes) ||
    !count(generatedBytes) ||
    !count(jobs.queued) ||
    !count(jobs.running) ||
    !count(jobs.failed) ||
    !assetStatuses.every((status) => count(statuses[status]))
  )
    return null;
  return {
    assets,
    inventory: null,
    references,
    declaredBytes: null,
    originalBytes,
    generatedBytes,
    statuses: {
      uploading: statuses.uploading as number,
      processing: statuses.processing as number,
      ready: statuses.ready as number,
      published: statuses.published as number,
      failed: statuses.failed as number,
    },
    jobs: { queued: jobs.queued, running: jobs.running, failed: jobs.failed },
  };
}

export async function ownerMediaUsage(
  project: MediaProject,
): Promise<MediaUsage | null> {
  if (!ownerMediaCredentials(project)) return null;
  const deadline = AbortSignal.timeout(15_000);
  const [report, firstPage] = await Promise.all([
    readOwnerMedia(project, "/usage").catch(() => null),
    readOwnerMedia(project, "/legacy-assets", "?limit=100").catch(() => null),
  ]);
  const measured = usageFromService(report);
  const legacy = readLegacyInventory(project, firstPage)?.total;
  if (measured && (legacy === undefined || !legacy || !measured.assets)) {
    if (legacy !== undefined)
      measured.inventory = {
        legacy,
        overlap: 0,
        unique: measured.assets + legacy,
      };
    return measured;
  }
  const listing = await managedListing(project, deadline).catch(() => null);
  const usage = measured ?? listing?.usage;
  if (!usage) return null;
  if (legacy === undefined || !listing || listing.usage.assets !== usage.assets)
    return usage;
  const overlap = await countOverlap(
    project,
    firstPage,
    legacy,
    listing.keys,
    deadline,
  ).catch(() => null);
  if (overlap !== null)
    usage.inventory = {
      legacy,
      overlap,
      unique: usage.assets + legacy - overlap,
    };
  return usage;
}

// The legacy import is a snapshot. Keep native IDs server-side and reject
// duplicate keys, incomplete pages and changes in the reported total.
async function countOverlap(
  project: MediaProject,
  page: unknown,
  total: number,
  managed: Set<string>,
  deadline: AbortSignal,
) {
  const seen = new Set<string>();
  let overlap = 0;
  while (seen.size < total) {
    if (
      !record(page) ||
      page.total !== total ||
      !Array.isArray(page.items) ||
      page.items.length !== Math.min(100, total - seen.size)
    )
      return null;
    for (const item of page.items as unknown[]) {
      if (
        !record(item) ||
        item.project !== project ||
        typeof item.native_id !== "string" ||
        !item.native_id ||
        !mediaKinds.some((kind) => item.kind === kind)
      )
        return null;
      const key = `${item.kind}:${item.native_id}`;
      if (seen.has(key)) return null;
      seen.add(key);
      if (managed.has(key)) overlap++;
    }
    if (seen.size === total || overlap === managed.size) break;
    if (seen.size >= 1_000) return null;
    page = await readOwnerMedia(
      project,
      "/legacy-assets",
      `?limit=100&offset=${seen.size}`,
      deadline,
    );
  }
  return overlap;
}

async function managedListing(project: MediaProject, deadline: AbortSignal) {
  // Older media APIs only expose asset records. A complete bounded listing
  // can report catalogue counts, but cannot measure R2 or worker lease state.
  const limit = 100;
  const maxAssets = 1_000;
  const ids = new Set<string>();
  const keys = new Set<string>();
  const statuses = {
    uploading: 0,
    processing: 0,
    ready: 0,
    published: 0,
    failed: 0,
  };
  let offset = 0;
  let expected: number | undefined;
  let declaredBytes = 0;
  let references = 0;
  do {
    const page = await readOwnerMedia(
      project,
      "/assets",
      `?limit=${limit}&offset=${offset}`,
      deadline,
    );
    if (!record(page)) return null;
    const { items, total } = page;
    if (!count(total)) return null;
    expected ??= total;
    if (total > maxAssets || total !== expected || !Array.isArray(items))
      return null;
    if (
      items.length > limit ||
      (total > offset && items.length === 0) ||
      offset + items.length > total
    )
      return null;
    for (const asset of items as unknown[]) {
      if (!record(asset)) return null;
      const status = assetStatuses.find((status) => status === asset.status);
      if (
        asset.project !== project ||
        typeof asset.id !== "string" ||
        !uuid.test(asset.id) ||
        !mediaKinds.some((kind) => kind === asset.kind) ||
        ids.has(asset.id) ||
        !count(asset.size) ||
        !status ||
        (asset.references !== undefined && !Array.isArray(asset.references))
      )
        return null;
      ids.add(asset.id);
      keys.add(`${asset.kind}:${asset.id}`);
      statuses[status]++;
      declaredBytes += asset.size;
      references += asset.references?.length ?? 0;
    }
    offset += items.length;
  } while (offset < expected);
  const usage: MediaUsage = {
    inventory: null,
    assets: expected,
    references,
    declaredBytes,
    originalBytes: null,
    generatedBytes: null,
    statuses,
    jobs: { queued: null, running: null, failed: null },
  };
  return { usage, keys };
}

export function readLegacyInventory(
  project: MediaProject,
  value: unknown,
): LegacyInventory | null {
  if (
    !record(value) ||
    !Array.isArray(value.items) ||
    !count(value.total) ||
    value.items.length > 100 ||
    value.total < value.items.length
  )
    return null;

  const items: LegacyInventory["items"] = [];
  for (const item of value.items as unknown[]) {
    if (!record(item) || item.project !== project) return null;
    const kind = mediaKinds.find((kind) => kind === item.kind);
    if (!kind) return null;
    const filename = typeof item.filename === "string" ? item.filename : "";
    const basename = filename.split(/[?#]/, 1)[0].split(/[/\\]/).at(-1);
    items.push({
      kind,
      filename:
        basename && !/%(?:2f|5c)/i.test(basename) && basename !== item.native_id
          ? basename.slice(0, 255)
          : "Unnamed asset",
      contentType:
        typeof item.content_type === "string" &&
        /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(item.content_type)
          ? item.content_type
          : null,
      size: count(item.size) ? item.size : null,
      status:
        typeof item.status === "string" &&
        /^[a-z][a-z_-]{0,39}$/i.test(item.status)
          ? item.status
          : "unknown",
      updatedAt:
        typeof item.updated_at === "string" &&
        Number.isFinite(Date.parse(item.updated_at))
          ? item.updated_at
          : null,
    });
  }
  return { items, total: value.total };
}
