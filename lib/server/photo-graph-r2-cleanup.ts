import {
  completePhotoGraphR2CleanupJob,
  listPendingPhotoGraphR2CleanupJobs,
  loadPhotoGraphR2CleanupJob,
  photoGraphNodeHasActiveUpload,
  photoGraphR2PathIsReferenced,
} from "@/lib/photo-graph/database";
import type { PhotoGraphCleanupAsset } from "@/lib/photo-graph/admin-types";
import { readStaticGraph } from "@/lib/photo-graph/graph-store";
import { isPhotoGraphR2PublishedKey } from "@/lib/photo-graph/r2-paths";
import {
  inspectPhotoGraphR2PublishedObject,
  removePhotoGraphR2PublishedObject,
  removeReviewedPhotoGraphR2PublishedObject,
} from "@/lib/server/photo-graph-r2";

type CleanupJob = {
  id: number;
  node_id: number;
  storage_provider: string;
  storage_path: string;
};

async function inspectTarget(
  job: CleanupJob,
  fallbackPaths?: Set<string | undefined>,
): Promise<PhotoGraphCleanupAsset> {
  const asset = {
    id: job.id,
    nodeId: job.node_id,
    storagePath: job.storage_path,
  };
  if (
    job.storage_provider !== "r2" ||
    !isPhotoGraphR2PublishedKey(job.storage_path) ||
    !Number.isSafeInteger(job.node_id) ||
    job.node_id < 1 ||
    job.storage_path.split("/")[1].split(".")[0] !== String(job.node_id)
  ) {
    return {
      ...asset,
      status: "protected",
      reason: "Invalid R2 cleanup target; retained for review.",
    };
  }
  // Check reservations before current nodes: a batch that commits between the
  // reads is then caught by the catalogue lookup, not mistaken for unused.
  if (await photoGraphNodeHasActiveUpload(job.node_id)) {
    return {
      ...asset,
      status: "protected",
      reason: "Reserved by an unfinished upload; keep recovery originals.",
    };
  }
  const staticPaths =
    fallbackPaths ??
    new Set((await readStaticGraph()).map((node) => node.storagePath));
  if (staticPaths.has(job.storage_path)) {
    return {
      ...asset,
      status: "in-use",
      reason: "Still referenced by the checked-in static fallback.",
    };
  }
  if (await photoGraphR2PathIsReferenced(job.storage_path)) {
    return {
      ...asset,
      status: "in-use",
      reason: "Still referenced by a catalogue photo.",
    };
  }
  return {
    ...asset,
    status: "unused",
    reason:
      "Withdrawn upload; no catalogue, static fallback or active upload reference.",
  };
}

export async function inspectPhotoGraphR2CleanupJobs() {
  const [jobs, fallback] = await Promise.all([
    listPendingPhotoGraphR2CleanupJobs(101),
    readStaticGraph(),
  ]);
  const fallbackPaths = new Set(fallback.map((node) => node.storagePath));
  const assets: PhotoGraphCleanupAsset[] = [];
  // Bound service reads, and never interpret an inspection failure as unused.
  for (let index = 0; index < Math.min(jobs.length, 100); index += 5) {
    assets.push(
      ...(await Promise.all(
        jobs.slice(index, Math.min(index + 5, 100)).map(async (job) => {
          try {
            const asset = await inspectTarget(job, fallbackPaths);
            if (asset.status !== "unused") return asset;
            const object = await inspectPhotoGraphR2PublishedObject(
              job.storage_path,
            );
            return {
              ...asset,
              object,
              reason: object.exists
                ? asset.reason
                : "Original is already absent from R2. Confirm reconciliation without deleting anything.",
            };
          } catch {
            return {
              id: job.id,
              nodeId: job.node_id,
              storagePath: job.storage_path,
              status: "uncertain" as const,
              reason:
                "References or original identity could not be verified. Refresh before reviewing cleanup.",
            };
          }
        }),
      )),
    );
  }
  return { assets, hasMore: jobs.length > 100 };
}

/** A job retains the immutable provider/key even after its graph node is gone. */
export async function processPhotoGraphR2CleanupJob(
  id: number,
  expectedPath?: string,
) {
  if (!Number.isSafeInteger(id) || id < 1)
    throw new Error("Invalid cleanup ID.");
  const job = await loadPhotoGraphR2CleanupJob(id);
  if (expectedPath !== undefined && job.storage_path !== expectedPath) {
    throw new Error(
      "Cleanup target changed. Refresh Media before reviewing it.",
    );
  }
  if (job.completed_at) return;
  const asset = await inspectTarget(job);
  if (asset.status !== "unused") throw new Error(asset.reason);
  await removePhotoGraphR2PublishedObject(job.storage_path);
  await completePhotoGraphR2CleanupJob(job.id);
}

/** Media has its own version-bound deletion contract; Photos remains unchanged. */
export async function processReviewedPhotoGraphR2CleanupJob(
  id: number,
  expectedPath: string,
  fingerprint: string,
) {
  if (!Number.isSafeInteger(id) || id < 1)
    throw new Error("Invalid cleanup ID.");
  const job = await loadPhotoGraphR2CleanupJob(id);
  if (job.storage_path !== expectedPath)
    throw new Error("Cleanup target changed. Refresh Media.");
  const asset = await inspectTarget(job);
  if (asset.status !== "unused") throw new Error(asset.reason);
  const result = await removeReviewedPhotoGraphR2PublishedObject(
    job.storage_path,
    fingerprint,
    { reconcileOnly: Boolean(job.completed_at) },
  );
  if (!job.completed_at) await completePhotoGraphR2CleanupJob(job.id);
  return result;
}

export async function retryPhotoGraphR2CleanupJobs() {
  const jobs = await listPendingPhotoGraphR2CleanupJobs(20);
  let resolved = 0;
  let failed = 0;
  for (const job of jobs) {
    try {
      await processPhotoGraphR2CleanupJob(job.id);
      resolved++;
    } catch {
      failed++;
    }
  }
  return { attempted: jobs.length, resolved, failed };
}
