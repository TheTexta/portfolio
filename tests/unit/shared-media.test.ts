import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  admin: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({ auth: { getUser: mocks.user } }),
}));
vi.mock("@/lib/server/admin-auth", () => ({ getAdminUser: mocks.admin }));

import {
  GET as ownerGet,
  POST as ownerPost,
} from "@/app/api/admin/media-owner/[project]/[...path]/route";
import {
  GET as editorGet,
  POST as editorPost,
} from "@/app/api/admin/dextery-media/[...path]/route";
import { POST as setPublication } from "@/app/api/admin/write-up-media/route";
import { GET as play } from "@/app/api/write-up-media/[reference]/route";
import { isMediaOwner } from "@/lib/server/media-auth";
import { GET as storage } from "@/app/api/admin/media-owner/storage/route";
import {
  publishedWriteUpVideo,
  writeUpVideos,
} from "@/lib/server/write-up-media";
import type { Asset } from "@/lib/dextery-media/dextery-media";

const origin = "https://portfolio.test";
const mediaOrigin = "https://video.test";
const owner = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const operator = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const id = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const generation = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const reference = "write-up:example:demo:v1";
const placement = { assetId: id, label: "Demo", reference } as const;
const stream = `${mediaOrigin}/public/portfolio/${id}/${generation}/master.m3u8`;
const asset: Asset = {
  id,
  project: "portfolio",
  kind: "video",
  filename: "demo.mp4",
  contentType: "video/mp4",
  size: 128,
  status: "published",
  partSize: 16,
  references: [reference],
  playbackUrl: stream,
};

const ownerBase = "/api/admin/media-owner";
const editorBase = "/api/admin/dextery-media";
const context = (project: string, ...path: string[]) => ({
  params: Promise.resolve({ project, path }),
});
const post = (path: string, json: unknown = {}, requestOrigin = origin) =>
  new Request(origin + path, {
    method: "POST",
    headers: { Origin: requestOrigin, "Content-Type": "application/json" },
    body: JSON.stringify(json),
  });
const upstream = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("DEXTERY_MEDIA_OWNER_USER_IDS", owner);
  vi.stubEnv("CMS_OPERATOR_USER_ID", operator);
  vi.stubEnv("DEXTERY_MEDIA_ENABLED", "true");
  vi.stubEnv("DEXTERY_MEDIA_ORIGIN", mediaOrigin);
  vi.stubEnv("DEXTERY_MEDIA_TOKEN", "portfolio-edit-token");
  vi.stubEnv(
    "DEXTERY_MEDIA_OWNER_TOKENS_JSON",
    JSON.stringify({
      mybrain: "mybrain-token",
      portfolio: "portfolio-owner-token",
    }),
  );
  mocks.user.mockResolvedValue({ data: { user: { id: owner } }, error: null });
  mocks.admin.mockResolvedValue(null);
  vi.stubGlobal("fetch", upstream);
});

afterEach(() => {
  (writeUpVideos as (typeof placement)[]).length = 0;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("separate media authorization", () => {
  it("does not infer owner access from the operations operator or portfolio editor", async () => {
    mocks.user.mockResolvedValue({
      data: { user: { id: operator } },
      error: null,
    });
    mocks.admin.mockResolvedValue({ id: operator });
    const response = await ownerGet(
      new Request(`${origin}${ownerBase}/mybrain/assets`),
      context("mybrain", "assets"),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(upstream).not.toHaveBeenCalled();
    vi.stubEnv("DEXTERY_MEDIA_OWNER_USER_IDS", "");
    expect(isMediaOwner({ id: owner })).toBe(false);
    vi.stubEnv("DEXTERY_MEDIA_OWNER_USER_IDS", `${owner},malformed`);
    expect(isMediaOwner({ id: owner })).toBe(false);
  });

  it("does not grant write-up editing to a fleet owner", async () => {
    expect(
      (await editorGet(new Request(`${origin}${editorBase}/assets`))).status,
    ).toBe(403);
    expect(
      (
        await setPublication(
          post("/api/admin/write-up-media", { action: "publish", reference }),
        )
      ).status,
    ).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("uses only the selected server credential and disallows owner upload and generic publish", async () => {
    upstream.mockImplementation(async () =>
      Response.json({ items: [], total: 0 }),
    );
    const response = await ownerGet(
      new Request(`${origin}${ownerBase}/mybrain/assets?kind=video`),
      context("mybrain", "assets"),
    );
    expect(response.status).toBe(200);
    expect(upstream).toHaveBeenLastCalledWith(
      `${mediaOrigin}/assets?kind=video`,
      expect.objectContaining({
        headers: expect.any(Headers),
        redirect: "error",
      }),
    );
    expect(
      new Headers(upstream.mock.calls[0][1]?.headers).get("Authorization"),
    ).toBe("Bearer mybrain-token");
    expect(
      (
        await ownerPost(
          post(`${ownerBase}/mybrain/assets`),
          context("mybrain", "assets"),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await ownerPost(
          post(`${ownerBase}/mybrain/assets/${id}/publish`),
          context("mybrain", "assets", id, "publish"),
        )
      ).status,
    ).toBe(404);
    mocks.admin.mockResolvedValue({ id: operator });
    expect(
      (await editorPost(post(`${editorBase}/assets/${id}/publish`))).status,
    ).toBe(404);
    expect(
      (await editorGet(new Request(`${origin}${editorBase}/assets`))).status,
    ).toBe(200);
    expect(
      new Headers(upstream.mock.calls.at(-1)?.[1]?.headers).get(
        "Authorization",
      ),
    ).toBe("Bearer portfolio-edit-token");
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("rejects cross-origin retry and never falls back to other credentials", async () => {
    const path = `${ownerBase}/mybrain/assets/${id}/retry`;
    expect(
      (
        await ownerPost(
          post(path, {}, "https://other.test"),
          context("mybrain", "assets", id, "retry"),
        )
      ).status,
    ).toBe(403);
    vi.stubEnv(
      "DEXTERY_MEDIA_OWNER_TOKENS_JSON",
      JSON.stringify({ portfolio: "portfolio-owner-token" }),
    );
    expect(
      (await ownerPost(post(path), context("mybrain", "assets", id, "retry")))
        .status,
    ).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });
});

describe("legacy inventory", () => {
  it("has independent availability, strips native identifiers and private paths, and has no actions", async () => {
    upstream.mockImplementation(async () =>
      Response.json({
        total: 1,
        items: [
          {
            project: "mybrain",
            kind: "image",
            native_id: "private-native-123",
            filename: "_pending/original-photos/visible.jpg",
            content_type: "image/jpeg",
            size: null,
            status: "ready",
            updated_at: "2026-12-01T00:00:00Z",
            storage_path: "_pending/private-original.jpg",
          },
        ],
      }),
    );
    const path = `${ownerBase}/mybrain/legacy-assets`;
    const args = context("mybrain", "legacy-assets");
    const success = await ownerGet(
      new Request(`${origin}${path}?kind=image&limit=12&offset=0&q=vis`),
      args,
    );
    expect(success.status).toBe(200);
    const result = await success.text();
    expect(result).toContain("visible.jpg");
    expect(result).not.toMatch(
      /private-native|_pending|storage_path|original-photos/,
    );
    const request = upstream.mock.calls[0];
    expect(String(request[0])).toBe(
      `${mediaOrigin}/legacy-assets?kind=image&limit=12&offset=0&q=vis`,
    );
    expect(new Headers(request[1]?.headers).get("Authorization")).toBe(
      "Bearer mybrain-token",
    );
    expect(
      (await ownerGet(new Request(`${origin}${path}?limit=101`), args)).status,
    ).toBe(400);
    expect((await ownerPost(post(path), args)).status).toBe(404);
    expect(upstream).toHaveBeenCalledTimes(1);
    upstream.mockImplementation(
      async () => new Response(null, { status: 503 }),
    );
    expect((await ownerGet(new Request(`${origin}${path}`), args)).status).toBe(
      503,
    );
  });
});

describe("owner storage", () => {
  const sample = (bucketName: string, payloadSize: number, age = 1000) => ({
    dimensions: {
      bucketName,
      datetime: new Date(Date.now() - age).toISOString(),
    },
    max: { payloadSize },
  });
  function result(rows: unknown[], errors?: unknown[]) {
    return Response.json({
      errors,
      data: { viewer: { accounts: [{ r2StorageAdaptiveGroups: rows }] } },
    });
  }
  beforeEach(() => {
    vi.stubEnv("DEXTERY_MEDIA_CF_ACCOUNT_ID", "a".repeat(32));
    vi.stubEnv("DEXTERY_MEDIA_ANALYTICS_TOKEN", "test-analytics");
  });
  it("denies non-owners before contacting Cloudflare", async () => {
    mocks.user.mockResolvedValue({
      data: { user: { id: operator } },
      error: null,
    });
    expect((await storage()).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("sums each configured bucket once and keeps incomplete projects unavailable", async () => {
    upstream.mockResolvedValue(
      result([
        sample("dextery-photo-graph", 125),
        sample("dextery-photo-graph-staging", 12),
        sample("dextery-media-portfolio", 0),
        sample("mybrainisagoldmine", 55),
        sample("dextery-photo-graph", 500, 60000),
        sample("unrelated", 1000),
      ]),
    );
    const response = await storage();
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      portfolio: { bytes: 137, asOf: expect.any(String) },
    });
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe("https://api.cloudflare.com/client/v4/graphql");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-analytics",
    );
    expect(init?.redirect).toBe("error");
    expect(JSON.parse(String(init?.body)).variables.names).toHaveLength(5);
  });
  it("rejects stale or invalid samples, provider errors and absent credentials", async () => {
    const good = sample("mybrainisagoldmine", 10);
    const recent = sample("dextery-media-mybrain", 0);
    upstream
      .mockResolvedValueOnce(
        result([good, sample("dextery-media-mybrain", 1, 7200001)]),
      )
      .mockResolvedValueOnce(
        result([good, sample("dextery-media-mybrain", -1), recent]),
      )
      .mockResolvedValueOnce(result([good, recent], [{ message: "private" }]));
    for (let i = 0; i < 3; i++) {
      const response = await storage();
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain("private");
    }
    vi.stubEnv("DEXTERY_MEDIA_ANALYTICS_TOKEN", "");
    expect((await storage()).status).toBe(503);
    expect(upstream).toHaveBeenCalledTimes(3);
  });
});

describe("managed usage", () => {
  const path = `${ownerBase}/portfolio/usage`;
  const request = () =>
    ownerGet(new Request(`${origin}${path}`), context("portfolio", "usage"));

  it("reports historical assets even when there are no managed files", async () => {
    upstream.mockImplementation(async (url) =>
      Response.json(
        String(url).endsWith("/usage")
          ? {
              assets: 0,
              references: 0,
              originalBytes: 0,
              generatedBytes: 0,
              jobs: { queued: 0, running: 0, failed: 0 },
              statuses: {
                uploading: 0,
                processing: 0,
                ready: 0,
                published: 0,
                failed: 0,
              },
            }
          : {
              total: 103,
              items: Array.from({ length: 100 }, () => ({
                project: "portfolio",
                kind: "image",
              })),
            },
      ),
    );
    expect(await (await request()).json()).toMatchObject({
      assets: 0,
      inventory: { unique: 103, overlap: 0, legacy: 103 },
    });
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("matches later pages and declines inconsistent snapshots without dropping usage", async () => {
    const legacy = Array.from({ length: 100 }, (_, i) => ({
      native_id: String(i),
      project: "portfolio",
      kind: "video",
    }));
    let total = 101;
    upstream.mockImplementation(async (url) => {
      const { pathname, searchParams } = new URL(String(url));
      if (pathname === "/usage")
        return Response.json({
          assets: 1,
          references: 1,
          originalBytes: 128,
          generatedBytes: 256,
          jobs: { queued: 0, running: 0, failed: 0 },
          statuses: {
            uploading: 0,
            processing: 0,
            ready: 0,
            published: 1,
            failed: 0,
          },
        });
      if (pathname === "/assets")
        return Response.json({ items: [asset], total: 1 });
      return Response.json(
        searchParams.get("offset") === "100"
          ? { items: [{ ...legacy[0], native_id: id }], total }
          : { items: legacy, total: 101 },
      );
    });
    expect(await (await request()).json()).toMatchObject({
      inventory: { unique: 101, legacy: 101, overlap: 1 },
    });
    total = 102;
    expect(await (await request()).json()).toMatchObject({
      inventory: null,
      assets: 1,
      generatedBytes: 256,
    });
  });

  it("counts matching project, kind and native ID once, regardless of filename", async () => {
    const legacy = [
      {
        project: "portfolio",
        kind: "video",
        native_id: id,
        filename: "old.mp4",
      },
      { project: "portfolio", kind: "image", native_id: id },
      {
        project: "portfolio",
        kind: "video",
        native_id: "other",
        filename: asset.filename,
      },
    ];
    upstream.mockImplementation(async (url) => {
      const { pathname } = new URL(String(url));
      if (pathname === "/usage") return new Response(null, { status: 404 });
      const items = pathname === "/legacy-assets" ? legacy : [asset];
      return Response.json({ items, total: items.length });
    });
    const result = await (await request()).json();
    expect(result).toMatchObject({
      assets: 1,
      inventory: { legacy: 3, overlap: 1, unique: 3 },
    });
    expect(JSON.stringify(result)).not.toContain(id);
    legacy[0].project = "elliot";
    expect(await (await request()).json()).toMatchObject({
      assets: 1,
      inventory: null,
    });
  });

  it("returns scoped numeric measurements without passing upstream fields through", async () => {
    upstream.mockImplementation(async () =>
      Response.json({
        assets: 1,
        references: 1,
        originalBytes: 128,
        generatedBytes: 256,
        jobs: { queued: 0, running: 0, failed: 0, secret: "private" },
        statuses: {
          uploading: 0,
          processing: 0,
          ready: 0,
          published: 1,
          failed: 0,
        },
        storageOwner: "private-provider-data",
      }),
    );
    const response = await request();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toMatchObject({
      assets: 1,
      originalBytes: 128,
      generatedBytes: 256,
    });
    expect(JSON.stringify(data)).not.toContain("private");
  });

  it("labels catalogue-only counts distinctly and leaves unknown storage and jobs unavailable", async () => {
    upstream.mockImplementation(async (input) =>
      String(input) === `${mediaOrigin}/usage`
        ? new Response(null, { status: 404 })
        : Response.json({ items: [asset], total: 1 }),
    );
    const response = await request();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      assets: 1,
      references: 1,
      declaredBytes: 128,
      originalBytes: null,
      generatedBytes: null,
      statuses: { published: 1 },
      jobs: { queued: null, running: null, failed: null },
    });
    upstream.mockImplementation(async (input) =>
      String(input) === `${mediaOrigin}/usage`
        ? new Response(null, { status: 404 })
        : Response.json({ items: [asset], total: 2 }),
    );
    expect((await request()).status).toBe(503);
  });
});

describe("write-up placement publication", () => {
  it("publishes only declared video placements and checks origin before sending changes", async () => {
    mocks.admin.mockResolvedValue({ id: operator });
    const path = "/api/admin/write-up-media";
    expect(
      (await setPublication(post(path, { action: "publish", reference })))
        .status,
    ).toBe(404);
    (writeUpVideos as (typeof placement)[]).push(placement);
    expect(
      (
        await setPublication(
          post(path, { action: "publish", reference }, "https://other.test"),
        )
      ).status,
    ).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
    upstream.mockImplementation(async () =>
      Response.json({ ...asset, project: "mybrain" }),
    );
    expect(
      (await setPublication(post(path, { action: "publish", reference })))
        .status,
    ).toBe(409);
    expect(upstream).toHaveBeenCalledTimes(1);
    upstream.mockImplementation(async () => Response.json(asset));
    const published = await setPublication(
      post(path, { action: "publish", reference }),
    );
    expect(await published.json()).toEqual({ published: true });
    expect(upstream).toHaveBeenLastCalledWith(
      `${mediaOrigin}/assets/${id}/publish`,
      expect.objectContaining({
        body: JSON.stringify({ reference }),
      }),
    );
  });

  it("fails closed after this placement is revoked even if another placement still publishes the asset", async () => {
    (writeUpVideos as (typeof placement)[]).push(placement);
    const args = { params: Promise.resolve({ reference }) };
    const request = new Request(
      `${origin}/api/write-up-media/${encodeURIComponent(reference)}`,
    );
    upstream.mockImplementation(async () => Response.json(asset));
    const response = await play(request, args);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ playbackUrl: stream });
    mocks.admin.mockResolvedValue({ id: operator });
    upstream.mockImplementation(async () =>
      Response.json({ ...asset, references: ["write-up:other:v2"] }),
    );
    const revoked = await setPublication(
      post("/api/admin/write-up-media", { action: "unpublish", reference }),
    );
    expect(await revoked.json()).toEqual({ published: false });
    expect(upstream).toHaveBeenLastCalledWith(
      `${mediaOrigin}/assets/${id}/unpublish`,
      expect.objectContaining({
        body: JSON.stringify({ reference }),
      }),
    );
    expect((await play(request, args)).status).toBe(404);
    expect(
      publishedWriteUpVideo(
        { ...asset, playbackUrl: `${stream}?signature=x` },
        placement,
      ),
    ).toBeNull();
    expect(
      publishedWriteUpVideo({ ...asset, status: "ready" }, placement),
    ).toBeNull();
  });
});
