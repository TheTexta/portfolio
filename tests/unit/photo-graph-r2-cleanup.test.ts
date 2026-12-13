import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  load: vi.fn(),
  referenced: vi.fn(),
  remove: vi.fn(),
  complete: vi.fn(),
  list: vi.fn(),
  active: vi.fn(),
  fallback: vi.fn(),
  object: vi.fn(),
  reviewedRemove: vi.fn(),
}));
vi.mock("@/lib/server/admin-auth", () => ({ getAdminUser: mocks.admin }));
vi.mock("@/lib/photo-graph/database", () => ({
  loadPhotoGraphR2CleanupJob: mocks.load,
  photoGraphR2PathIsReferenced: mocks.referenced,
  completePhotoGraphR2CleanupJob: mocks.complete,
  listPendingPhotoGraphR2CleanupJobs: mocks.list,
  photoGraphNodeHasActiveUpload: mocks.active,
}));
vi.mock("@/lib/photo-graph/graph-store", () => ({
  readStaticGraph: mocks.fallback,
}));
vi.mock("@/lib/server/photo-graph-r2", () => ({
  removePhotoGraphR2PublishedObject: mocks.remove,
  inspectPhotoGraphR2PublishedObject: mocks.object,
  removeReviewedPhotoGraphR2PublishedObject: mocks.reviewedRemove,
}));

import {
  processPhotoGraphR2CleanupJob,
  retryPhotoGraphR2CleanupJobs,
  inspectPhotoGraphR2CleanupJobs,
  processReviewedPhotoGraphR2CleanupJob,
} from "@/lib/server/photo-graph-r2-cleanup";
import { GET, POST } from "@/app/api/admin/photo-graph/cleanup/route";

const path = "photography-images/127.png";
const fingerprint = `${"a".repeat(64)}:${"b".repeat(64)}`;
const object = {
  exists: true,
  fingerprint,
  etag: '"original"',
  size: 123,
  lastModified: "2026-12-13T00:00:00.000Z",
};
const job = {
  id: 3,
  node_id: 127,
  storage_provider: "r2",
  storage_path: path,
  completed_at: null,
};
function request(
  payload: unknown = {
    id: 3,
    storagePath: path,
    fingerprint,
    confirmation: "PERMANENTLY DELETE UNUSED",
  },
  origin = "http://localhost",
) {
  return new Request("http://localhost/api/admin/photo-graph/cleanup", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  // Existing removal fixtures opt in explicitly; production/default remains off.
  vi.stubEnv("CMS_MEDIA_DELETE_ENABLED", "true");
  mocks.admin.mockResolvedValue({ id: "admin" });
  mocks.load.mockResolvedValue(job);
  mocks.referenced.mockResolvedValue(false);
  mocks.list.mockResolvedValue([job]);
  mocks.active.mockResolvedValue(false);
  mocks.fallback.mockResolvedValue([]);
  mocks.object.mockResolvedValue(object);
  mocks.reviewedRemove.mockResolvedValue({ alreadyAbsent: false });
});
afterEach(() => vi.unstubAllEnvs());

describe("R2 Photo Graph deletion cleanup", () => {
  it("removes only unreferenced canonical objects and records completion afterward", async () => {
    await processPhotoGraphR2CleanupJob(3);
    expect(mocks.remove).toHaveBeenCalledWith(path);
    expect(mocks.complete).toHaveBeenCalledWith(3);
    expect(mocks.complete.mock.invocationCallOrder[0]).toBeGreaterThan(
      mocks.remove.mock.invocationCallOrder[0],
    );
  });

  it("retains a referenced or invalid target", async () => {
    mocks.referenced.mockResolvedValueOnce(true);
    await expect(processPhotoGraphR2CleanupJob(3)).rejects.toThrow(
      "Still referenced",
    );
    mocks.load.mockResolvedValueOnce({
      ...job,
      storage_path: "staging/private.png",
    });
    await expect(processPhotoGraphR2CleanupJob(3)).rejects.toThrow(
      "Invalid R2 cleanup target",
    );
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("leaves failed removals pending for later explicit review", async () => {
    mocks.remove.mockRejectedValueOnce(new Error("R2 unavailable"));
    expect(await retryPhotoGraphR2CleanupJobs()).toEqual({
      attempted: 1,
      resolved: 0,
      failed: 1,
    });
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("protects fallback and unfinished-upload references even on a direct cleanup request", async () => {
    mocks.fallback.mockResolvedValueOnce([{ storagePath: path }]);
    await expect(processPhotoGraphR2CleanupJob(3)).rejects.toThrow(
      "static fallback",
    );
    mocks.active.mockResolvedValueOnce(true);
    await expect(processPhotoGraphR2CleanupJob(3)).rejects.toThrow(
      "unfinished upload",
    );
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("fails closed on unknown references, mismatched identity, paths or providers", async () => {
    mocks.active.mockRejectedValueOnce(new Error("offline"));
    await expect(processPhotoGraphR2CleanupJob(3)).rejects.toThrow();
    await expect(
      processPhotoGraphR2CleanupJob(3, "photography-images/999.jpg"),
    ).rejects.toThrow("target changed");
    for (const patch of [
      { storage_provider: "supabase" },
      { node_id: 5 },
      { storage_path: "photography-images/_pending/127.png" },
      { storage_path: "photography-images/%31%32%37.png" },
      { storage_path: "photography-images/../127.png" },
    ]) {
      mocks.load.mockResolvedValueOnce({ ...job, ...patch });
      await expect(processPhotoGraphR2CleanupJob(3)).rejects.toThrow(
        "Invalid R2 cleanup target",
      );
    }
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("inspects without deleting, marks failed checks uncertain and discloses bounded lists", async () => {
    mocks.referenced.mockRejectedValueOnce(new Error("offline"));
    expect((await inspectPhotoGraphR2CleanupJobs()).assets[0].status).toBe(
      "uncertain",
    );
    expect(mocks.remove).not.toHaveBeenCalled();
    mocks.list.mockResolvedValueOnce(
      Array.from({ length: 101 }, (_, index) => ({ ...job, id: index + 1 })),
    );
    const result = await inspectPhotoGraphR2CleanupJobs();
    expect(result.assets).toHaveLength(100);
    expect(result.hasMore).toBe(true);
  });

  it("authorizes reads and selected writes before listing or deleting objects", async () => {
    mocks.admin.mockResolvedValueOnce(null);
    expect((await GET()).status).toBe(401);
    expect(mocks.list).not.toHaveBeenCalled();
    const read = await GET();
    expect(read.headers.get("cache-control")).toBe("private, no-store");
    expect(await read.json()).toMatchObject({
      assets: [{ status: "unused", storagePath: path }],
      deleteEnabled: true,
    });
    expect(mocks.remove).not.toHaveBeenCalled();
    mocks.admin.mockResolvedValueOnce(null);
    expect((await POST(request())).status).toBe(401);
    expect(mocks.remove).not.toHaveBeenCalled();
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      id: 3,
      alreadyAbsent: false,
    });
    expect(mocks.reviewedRemove).toHaveBeenCalledWith(path, fingerprint, {
      reconcileOnly: false,
    });
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("rejects bulk cleanup, foreign origins, missing confirmation and forged paths", async () => {
    expect((await POST(request({}, "https://evil.test"))).status).toBe(403);
    for (const payload of [
      {},
      { id: 3, storagePath: path },
      { id: 3, storagePath: path, confirmation: "PERMANENTLY DELETE UNUSED" },
      {
        id: 3,
        storagePath: "staging/private.png",
        confirmation: "PERMANENTLY DELETE UNUSED",
      },
    ]) {
      expect((await POST(request(payload))).status).toBe(400);
    }
    expect(mocks.load).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.reviewedRemove).not.toHaveBeenCalled();
  });

  it("rechecks a now-used original rather than trusting its earlier unused reading", async () => {
    await GET();
    mocks.referenced.mockResolvedValueOnce(true);
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.reviewedRemove).not.toHaveBeenCalled();
  });

  it("does not claim confirmed cleanup or retry after a lost completion response", async () => {
    mocks.complete.mockRejectedValueOnce(new Error("lost response"));
    expect((await POST(request())).status).toBe(409);
    expect(mocks.reviewedRemove).toHaveBeenCalledOnce();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("does nothing for a completed job and validates IDs before any lookup", async () => {
    await expect(processPhotoGraphR2CleanupJob(-1)).rejects.toThrow();
    expect(mocks.load).not.toHaveBeenCalled();
    mocks.load.mockResolvedValueOnce({ ...job, completed_at: "done" });
    await processPhotoGraphR2CleanupJob(3, path);
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("marks missing object metadata uncertain, not deletable, without affecting Photos cleanup", async () => {
    mocks.object.mockRejectedValueOnce(new Error("Missing ETag"));
    expect((await inspectPhotoGraphR2CleanupJobs()).assets[0]).toMatchObject({
      status: "uncertain",
    });
    await processPhotoGraphR2CleanupJob(3);
    expect(mocks.remove).toHaveBeenCalledOnce();
    expect(mocks.reviewedRemove).not.toHaveBeenCalled();
  });

  it("returns the server identity for reviewed originals and confirmed absence", async () => {
    expect((await inspectPhotoGraphR2CleanupJobs()).assets[0].object).toEqual(
      object,
    );
    mocks.object.mockResolvedValueOnce({ exists: false, fingerprint });
    expect((await inspectPhotoGraphR2CleanupJobs()).assets[0]).toMatchObject({
      status: "unused",
      object: { exists: false, fingerprint },
    });
  });

  it("completes Media jobs only after conditional removal and confirmed absence", async () => {
    await processReviewedPhotoGraphR2CleanupJob(3, path, fingerprint);
    expect(mocks.complete.mock.invocationCallOrder[0]).toBeGreaterThan(
      mocks.reviewedRemove.mock.invocationCallOrder[0],
    );
    mocks.complete.mockClear();
    mocks.reviewedRemove.mockRejectedValueOnce(
      new Error("Changed version or unknown absence"),
    );
    await expect(
      processReviewedPhotoGraphR2CleanupJob(3, path, fingerprint),
    ).rejects.toThrow();
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("allows absent-object reconciliation but never repeats deletion for completed jobs", async () => {
    mocks.load.mockResolvedValueOnce({ ...job, completed_at: "done" });
    mocks.reviewedRemove.mockResolvedValueOnce({ alreadyAbsent: true });
    expect(
      await processReviewedPhotoGraphR2CleanupJob(3, path, fingerprint),
    ).toEqual({ alreadyAbsent: true });
    expect(mocks.reviewedRemove).toHaveBeenCalledWith(path, fingerprint, {
      reconcileOnly: true,
    });
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "false", "1", "TRUE", " true "])(
    "keeps Media inspection-only unless explicitly enabled: %s",
    async (value) => {
      vi.stubEnv("CMS_MEDIA_DELETE_ENABLED", value);
      const read = await GET();
      expect(read.status).toBe(200);
      expect(await read.json()).toMatchObject({
        deleteEnabled: false,
        assets: [{ storagePath: path, object }],
      });
      const response = await POST(request());
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({
        error: expect.stringContaining("inspection-only"),
      });
      expect(mocks.load).not.toHaveBeenCalled();
      expect(mocks.reviewedRemove).not.toHaveBeenCalled();
      expect(mocks.remove).not.toHaveBeenCalled();
      expect(mocks.complete).not.toHaveBeenCalled();
    },
  );

  it("rechecks the server flag after an earlier enabled inspection", async () => {
    expect(await (await GET()).json()).toMatchObject({ deleteEnabled: true });
    vi.stubEnv("CMS_MEDIA_DELETE_ENABLED", undefined);
    expect((await POST(request())).status).toBe(403);
    expect(mocks.load).not.toHaveBeenCalled();
    expect(mocks.reviewedRemove).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("does not gate pre-existing Photos cleanup when Media removal is disabled", async () => {
    vi.stubEnv("CMS_MEDIA_DELETE_ENABLED", undefined);
    await processPhotoGraphR2CleanupJob(3);
    expect(mocks.remove).toHaveBeenCalledWith(path);
    expect(mocks.complete).toHaveBeenCalledWith(3);
    expect(mocks.reviewedRemove).not.toHaveBeenCalled();
  });
});
