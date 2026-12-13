import { createHash } from "node:crypto";
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { describe, expect, it, vi } from "vitest";
import {
  inspectPhotoGraphR2PublishedObject,
  removePhotoGraphR2PublishedObject,
  removeReviewedPhotoGraphR2PublishedObject,
} from "@/lib/server/photo-graph-r2";

const key = "photography-images/127.png";
const endpoint =
  "https://9ccb474d564d74115b71265bb22b16ad.r2.cloudflarestorage.com";
const bucket = "dextery-photo-graph";
const original = {
  ETag: '"original-etag"',
  LastModified: new Date("2026-12-13T00:00:00Z"),
  ContentLength: 123,
};
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const scope = hash(["photo-graph-media-v1", "r2", endpoint, bucket, key]);

function fixture() {
  const state: {
    object: Record<string, unknown> | null;
    beforeDelete?: () => void;
    loseAck?: boolean;
    retainAfterDelete?: boolean;
    failHeadAfterDelete?: boolean;
    postDeleteError?: unknown;
    deleteCalls: number;
  } = { object: { ...original }, deleteCalls: 0 };
  const send = vi.fn(async (command: unknown) => {
    if (command instanceof HeadObjectCommand) {
      if (state.postDeleteError && state.deleteCalls)
        throw state.postDeleteError;
      if (state.failHeadAfterDelete && state.deleteCalls)
        throw { $metadata: { httpStatusCode: 403 } };
      if (!state.object)
        throw { name: "NotFound", $metadata: { httpStatusCode: 404 } };
      return state.object;
    }
    if (command instanceof DeleteObjectCommand) {
      state.deleteCalls++;
      state.beforeDelete?.();
      if (
        state.object &&
        command.input.IfMatch !== undefined &&
        command.input.IfMatch !== state.object.ETag
      )
        throw { $metadata: { httpStatusCode: 412 } };
      if (!state.retainAfterDelete) state.object = null;
      if (state.loseAck) throw new Error("Lost DELETE acknowledgement");
      return {};
    }
    throw new Error("Unexpected storage command");
  });
  return { state, send, client: { send } as unknown as S3Client };
}

describe("reviewed Media R2 object identity", () => {
  it("fingerprints the approved provider/account, bucket, path, ETag, modification time and size", async () => {
    const f = fixture();
    const object = await inspectPhotoGraphR2PublishedObject(key, f.client);
    expect(object).toEqual({
      exists: true,
      etag: original.ETag,
      lastModified: original.LastModified.toISOString(),
      size: original.ContentLength,
      fingerprint: `${scope}:${hash([scope, original.ETag, original.LastModified.toISOString(), original.ContentLength])}`,
    });
    expect(f.send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
    expect((f.send.mock.calls[0][0] as HeadObjectCommand).input).toEqual({
      Bucket: bucket,
      Key: key,
    });
  });

  it.each([
    { ETag: undefined },
    { ETag: "" },
    { ETag: '""' },
    { ETag: '" "' },
    { ETag: '"\t"' },
    { ETag: "*" },
    { ETag: 'W/"weak"' },
    { LastModified: undefined },
    { LastModified: new Date("invalid") },
    { ContentLength: undefined },
    { ContentLength: -1 },
    { ContentLength: NaN },
    { ContentLength: Number.MAX_SAFE_INTEGER + 1 },
  ])(
    "fails closed on missing or invalid identity metadata: %j",
    async (patch) => {
      const f = fixture();
      f.state.object = { ...original, ...patch };
      await expect(
        inspectPhotoGraphR2PublishedObject(key, f.client),
      ).rejects.toThrow("identity is incomplete");
      await expect(
        removeReviewedPhotoGraphR2PublishedObject(
          key,
          `${scope}:${"b".repeat(64)}`,
          { client: f.client },
        ),
      ).rejects.toThrow("identity is incomplete");
      expect(f.state.deleteCalls).toBe(0);
    },
  );

  it("accepts measured zero bytes rather than confusing them with missing metadata", async () => {
    const f = fixture();
    f.state.object!.ContentLength = 0;
    expect(
      await inspectPhotoGraphR2PublishedObject(key, f.client),
    ).toMatchObject({ exists: true, size: 0 });
  });

  it.each([403, 500])(
    "never treats HEAD HTTP %s as absence",
    async (status) => {
      const send = vi.fn(async () => {
        throw { $metadata: { httpStatusCode: status } };
      });
      const client = { send } as unknown as S3Client;
      await expect(
        inspectPhotoGraphR2PublishedObject(key, client),
      ).rejects.toBeDefined();
      await expect(
        removeReviewedPhotoGraphR2PublishedObject(
          key,
          `${scope}:${"b".repeat(64)}`,
          { client },
        ),
      ).rejects.toBeDefined();
      expect(send.mock.calls).toHaveLength(2);
    },
  );

  it.each(["NotFound", "NoSuchKey"])(
    "accepts only an HTTP 404 with the object-not-found name %s",
    async (name) => {
      const send = vi.fn(async (command: unknown) => {
        expect(command).toBeInstanceOf(HeadObjectCommand);
        throw { name, $metadata: { httpStatusCode: 404 } };
      });
      const client = { send } as unknown as S3Client;
      expect(
        await inspectPhotoGraphR2PublishedObject(key, client),
      ).toMatchObject({ exists: false });
      expect(
        await removeReviewedPhotoGraphR2PublishedObject(
          key,
          `${scope}:${"b".repeat(64)}`,
          { client },
        ),
      ).toEqual({ alreadyAbsent: true });
      expect(
        send.mock.calls.every(
          ([command]) => command instanceof HeadObjectCommand,
        ),
      ).toBe(true);
    },
  );

  it.each([
    { $metadata: { httpStatusCode: 404 } },
    { name: "NoSuchBucket", $metadata: { httpStatusCode: 404 } },
    {
      name: "NoSuchBucket",
      Code: "NoSuchKey",
      $metadata: { httpStatusCode: 404 },
    },
    { name: "UnknownError", $metadata: { httpStatusCode: 404 } },
    { name: "NotFound", $metadata: { httpStatusCode: 403 } },
    { name: "NoSuchKey", $metadata: { httpStatusCode: 500 } },
  ])(
    "never reconciles ambiguous or non-object-not-found HEAD errors: %j",
    async (error) => {
      const send = vi.fn(async (command: unknown) => {
        expect(command).toBeInstanceOf(HeadObjectCommand);
        throw error;
      });
      const client = { send } as unknown as S3Client;
      await expect(
        inspectPhotoGraphR2PublishedObject(key, client),
      ).rejects.toBe(error);
      await expect(
        removeReviewedPhotoGraphR2PublishedObject(
          key,
          `${scope}:${"b".repeat(64)}`,
          { client },
        ),
      ).rejects.toBe(error);
      expect(
        send.mock.calls.every(
          ([command]) => command instanceof HeadObjectCommand,
        ),
      ).toBe(true);
    },
  );

  it("uses IfMatch and verifies a fresh HEAD 404 before reporting removal", async () => {
    const f = fixture();
    const reviewed = await inspectPhotoGraphR2PublishedObject(key, f.client);
    f.send.mockClear();
    expect(
      await removeReviewedPhotoGraphR2PublishedObject(
        key,
        reviewed.fingerprint,
        { client: f.client },
      ),
    ).toEqual({ alreadyAbsent: false });
    expect(
      f.send.mock.calls.map(([command]) =>
        command instanceof HeadObjectCommand
          ? "HEAD"
          : command instanceof DeleteObjectCommand
            ? "DELETE"
            : "OTHER",
      ),
    ).toEqual(["HEAD", "DELETE", "HEAD"]);
    expect((f.send.mock.calls[1][0] as DeleteObjectCommand).input).toEqual({
      Bucket: bucket,
      Key: key,
      IfMatch: original.ETag,
    });
  });

  it.each([
    { ETag: '"replacement"' },
    { LastModified: new Date("2026-12-13T00:01:00Z") },
    { ContentLength: 124 },
  ])(
    "rechecks every observed object field before DELETE: %j",
    async (patch) => {
      const f = fixture();
      const reviewed = await inspectPhotoGraphR2PublishedObject(key, f.client);
      f.state.object = { ...original, ...patch };
      await expect(
        removeReviewedPhotoGraphR2PublishedObject(key, reviewed.fingerprint, {
          client: f.client,
        }),
      ).rejects.toThrow("original changed");
      expect(f.state.deleteCalls).toBe(0);
    },
  );

  it("rejects another account, bucket or key scope even when the original is absent", async () => {
    const f = fixture();
    f.state.object = null;
    for (const foreignScope of [
      hash([
        "photo-graph-media-v1",
        "r2",
        "https://another-account.example",
        bucket,
        key,
      ]),
      hash(["photo-graph-media-v1", "r2", endpoint, "another-bucket", key]),
      hash([
        "photo-graph-media-v1",
        "r2",
        endpoint,
        bucket,
        "photography-images/128.png",
      ]),
    ]) {
      await expect(
        removeReviewedPhotoGraphR2PublishedObject(
          key,
          `${foreignScope}:${"b".repeat(64)}`,
          { client: f.client },
        ),
      ).rejects.toThrow("provider identity changed");
    }
    expect(f.send).not.toHaveBeenCalled();
  });

  it("retains a replacement arriving between HEAD and DELETE, with no unconditional fallback", async () => {
    const f = fixture();
    const reviewed = await inspectPhotoGraphR2PublishedObject(key, f.client);
    f.state.beforeDelete = () => {
      f.state.object = { ...original, ETag: '"replacement"' };
    };
    await expect(
      removeReviewedPhotoGraphR2PublishedObject(key, reviewed.fingerprint, {
        client: f.client,
      }),
    ).rejects.toThrow("absence was not verified");
    expect(f.state.object?.ETag).toBe('"replacement"');
    expect(f.state.deleteCalls).toBe(1);
    const deletes = f.send.mock.calls
      .map(([command]) => command)
      .filter((command) => command instanceof DeleteObjectCommand);
    expect(deletes).toHaveLength(1);
    expect(deletes[0].input.IfMatch).toBe(original.ETag);
  });

  it("reconciles a lost DELETE acknowledgement only after observing absence", async () => {
    const f = fixture();
    const reviewed = await inspectPhotoGraphR2PublishedObject(key, f.client);
    f.state.loseAck = true;
    expect(
      await removeReviewedPhotoGraphR2PublishedObject(
        key,
        reviewed.fingerprint,
        { client: f.client },
      ),
    ).toEqual({ alreadyAbsent: false });
    expect(f.state.deleteCalls).toBe(1);
    // A later retry after a lost job-completion acknowledgement never deletes again.
    expect(
      await removeReviewedPhotoGraphR2PublishedObject(
        key,
        reviewed.fingerprint,
        { client: f.client },
      ),
    ).toEqual({ alreadyAbsent: true });
    expect(f.state.deleteCalls).toBe(1);
  });

  it("does not complete when DELETE acknowledges but the original is still present", async () => {
    const f = fixture();
    const reviewed = await inspectPhotoGraphR2PublishedObject(key, f.client);
    f.state.retainAfterDelete = true;
    await expect(
      removeReviewedPhotoGraphR2PublishedObject(key, reviewed.fingerprint, {
        client: f.client,
      }),
    ).rejects.toThrow("absence was not verified");
    expect(f.state.deleteCalls).toBe(1);
  });

  it("does not complete on uncertain post-delete HEAD status", async () => {
    const f = fixture();
    const reviewed = await inspectPhotoGraphR2PublishedObject(key, f.client);
    f.state.failHeadAfterDelete = true;
    await expect(
      removeReviewedPhotoGraphR2PublishedObject(key, reviewed.fingerprint, {
        client: f.client,
      }),
    ).rejects.toBeDefined();
    expect(f.state.deleteCalls).toBe(1);
  });

  it.each([
    { $metadata: { httpStatusCode: 404 } },
    { name: "NoSuchBucket", $metadata: { httpStatusCode: 404 } },
  ])(
    "does not reconcile a lost DELETE acknowledgement using an ambiguous 404: %j",
    async (error) => {
      const f = fixture();
      const reviewed = await inspectPhotoGraphR2PublishedObject(key, f.client);
      f.state.loseAck = true;
      f.state.postDeleteError = error;
      await expect(
        removeReviewedPhotoGraphR2PublishedObject(key, reviewed.fingerprint, {
          client: f.client,
        }),
      ).rejects.toBe(error);
      expect(f.state.deleteCalls).toBe(1);
    },
  );

  it("reviews confirmed absence without deletion and retains a newly appearing replacement", async () => {
    const f = fixture();
    f.state.object = null;
    const reviewed = await inspectPhotoGraphR2PublishedObject(key, f.client);
    expect(reviewed).toMatchObject({ exists: false });
    expect(
      await removeReviewedPhotoGraphR2PublishedObject(
        key,
        reviewed.fingerprint,
        { client: f.client },
      ),
    ).toEqual({ alreadyAbsent: true });
    f.state.object = { ...original };
    await expect(
      removeReviewedPhotoGraphR2PublishedObject(key, reviewed.fingerprint, {
        client: f.client,
      }),
    ).rejects.toThrow("original changed");
    expect(f.state.deleteCalls).toBe(0);
  });

  it("never deletes a present original for an already-completed job, even with a matching fingerprint", async () => {
    const f = fixture();
    const reviewed = await inspectPhotoGraphR2PublishedObject(key, f.client);
    await expect(
      removeReviewedPhotoGraphR2PublishedObject(key, reviewed.fingerprint, {
        client: f.client,
        reconcileOnly: true,
      }),
    ).rejects.toThrow("original changed");
    expect(f.state.deleteCalls).toBe(0);
  });

  it("serializes IfMatch into the real SDK DELETE header without any network I/O", async () => {
    let stored = true;
    const requests: { method: string; headers: Record<string, string> }[] = [];
    const client = new S3Client({
      endpoint,
      region: "auto",
      credentials: { accessKeyId: "test-only", secretAccessKey: "test-only" },
      maxAttempts: 1,
      requestHandler: {
        handle: async (request: {
          method: string;
          headers: Record<string, string>;
        }) => {
          requests.push({
            method: request.method,
            headers: { ...request.headers },
          });
          if (request.method === "HEAD") {
            return {
              response: {
                statusCode: stored ? 200 : 404,
                headers: stored
                  ? {
                      etag: original.ETag,
                      "last-modified": original.LastModified.toUTCString(),
                      "content-length": String(original.ContentLength),
                    }
                  : {},
                body: new Uint8Array(),
              },
            };
          }
          if (request.method === "DELETE") {
            stored = false;
            return {
              response: {
                statusCode: 204,
                headers: {},
                body: new Uint8Array(),
              },
            };
          }
          throw new Error("Unexpected offline SDK request");
        },
      },
    });
    try {
      const reviewed = await inspectPhotoGraphR2PublishedObject(key, client);
      await removeReviewedPhotoGraphR2PublishedObject(
        key,
        reviewed.fingerprint,
        { client },
      );
      expect(requests.map(({ method }) => method)).toEqual([
        "HEAD",
        "HEAD",
        "DELETE",
        "HEAD",
      ]);
      expect(
        requests.find(({ method }) => method === "DELETE")?.headers["if-match"],
      ).toBe(original.ETag);
    } finally {
      client.destroy();
    }
  });

  it("leaves the separate Photos removal helper unchanged", async () => {
    const f = fixture();
    await removePhotoGraphR2PublishedObject(key, f.client);
    expect(f.send).toHaveBeenCalledOnce();
    expect((f.send.mock.calls[0][0] as DeleteObjectCommand).input).toEqual({
      Bucket: bucket,
      Key: key,
    });
  });

  it("uses a dedicated single-attempt Media client without changing Photos' retry configuration", async () => {
    vi.resetModules();
    vi.stubEnv("PHOTO_GRAPH_R2_S3_ENDPOINT", endpoint);
    vi.stubEnv("PHOTO_GRAPH_R2_ACCESS_KEY_ID", "test-only");
    vi.stubEnv("PHOTO_GRAPH_R2_SECRET_ACCESS_KEY", "test-only");
    vi.stubEnv("AWS_MAX_ATTEMPTS", "4");
    let stored = true;
    const clients: S3Client[] = [];
    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockImplementation(async function (this: S3Client, command: unknown) {
        clients.push(this);
        if (command instanceof HeadObjectCommand) {
          if (!stored)
            throw { name: "NoSuchKey", $metadata: { httpStatusCode: 404 } };
          return original;
        }
        if (command instanceof DeleteObjectCommand) {
          stored = false;
          throw new Error("Lost DELETE acknowledgement");
        }
        throw new Error("Unexpected offline storage command");
      });
    try {
      const fresh = await import("@/lib/server/photo-graph-r2");
      const reviewed = await fresh.inspectPhotoGraphR2PublishedObject(key);
      expect(
        await fresh.removeReviewedPhotoGraphR2PublishedObject(
          key,
          reviewed.fingerprint,
        ),
      ).toEqual({ alreadyAbsent: false });
      const media = clients[0];
      expect(clients.every((client) => client === media)).toBe(true);
      expect(await media.config.maxAttempts()).toBe(1);
      await expect(
        fresh.removePhotoGraphR2PublishedObject(key),
      ).rejects.toThrow("Lost DELETE acknowledgement");
      const photos = clients[clients.length - 1];
      expect(photos).not.toBe(media);
      expect(await photos.config.maxAttempts()).toBe(4);
    } finally {
      send.mockRestore();
      vi.unstubAllEnvs();
      for (const client of new Set(clients)) client.destroy();
    }
  });
});
