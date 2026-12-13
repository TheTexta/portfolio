import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  is: vi.fn(),
  contains: vi.fn(),
  limit: vi.fn(),
  not: vi.fn(),
  order: vi.fn(),
  range: vi.fn(),
}));
vi.mock("@/lib/server/supabase", () => ({
  getServiceRoleSupabase: () => mocks,
}));

import {
  photoGraphNodeHasActiveUpload,
  photoGraphR2PathIsReferenced,
} from "@/lib/photo-graph/database";

beforeEach(() => {
  vi.resetAllMocks();
  for (const method of [
    "from",
    "select",
    "eq",
    "is",
    "contains",
    "not",
    "order",
  ] as const)
    mocks[method].mockReturnValue(mocks);
  mocks.limit.mockResolvedValue({ data: [], error: null });
  mocks.range.mockResolvedValue({ data: [], error: null });
});

describe("Media reference checks", () => {
  it("protects unfinished reservations rather than relying on browser recovery", async () => {
    mocks.limit.mockResolvedValueOnce({ data: [{ id: "batch" }], error: null });
    expect(await photoGraphNodeHasActiveUpload(127)).toBe(true);
    expect(mocks.from).toHaveBeenCalledWith("photo_graph_uploads");
    expect(mocks.is).toHaveBeenCalledWith("result", null);
    expect(mocks.contains).toHaveBeenCalledWith("node_ids", [127]);
  });

  it("does not interpret journal or reference lookup failure as absence", async () => {
    mocks.limit.mockResolvedValue({
      data: null,
      error: { message: "offline" },
    });
    await expect(photoGraphNodeHasActiveUpload(127)).rejects.toThrow();
    await expect(
      photoGraphR2PathIsReferenced("photography-images/127.png"),
    ).rejects.toThrow();
  });

  it("checks provider-qualified current rows before external aliases", async () => {
    mocks.limit.mockResolvedValueOnce({ data: [{ id: 127 }], error: null });
    expect(
      await photoGraphR2PathIsReferenced("photography-images/127.png"),
    ).toBe(true);
    expect(mocks.eq).toHaveBeenCalledWith("storage_provider", "r2");
    expect(mocks.eq).toHaveBeenCalledWith(
      "storage_path",
      "photography-images/127.png",
    );
    expect(mocks.range).not.toHaveBeenCalled();
  });

  it.each([
    "https://media.dextery.dev/photo-graph/photography-images/127.png",
    "https://images.dextery.dev/photo-graph/photography-images/%31%32%37.png?width=640",
    "malformed reference",
    "https://example.test/%GG",
  ])(
    "retains externally referenced or uncertain originals: %s",
    async (external_url) => {
      mocks.range.mockResolvedValueOnce({
        data: [{ external_url }],
        error: null,
      });
      expect(
        await photoGraphR2PathIsReferenced("photography-images/127.png"),
      ).toBe(true);
    },
  );

  it("accepts absence only after every external-reference page succeeds", async () => {
    mocks.range.mockResolvedValueOnce({
      data: Array.from({ length: 1000 }, () => ({
        external_url: "https://example.test/other.png",
      })),
      error: null,
    });
    expect(
      await photoGraphR2PathIsReferenced("photography-images/127.png"),
    ).toBe(false);
    expect(mocks.range).toHaveBeenNthCalledWith(2, 1000, 1999);
    mocks.range.mockResolvedValueOnce({
      data: null,
      error: { message: "offline" },
    });
    await expect(
      photoGraphR2PathIsReferenced("photography-images/127.png"),
    ).rejects.toThrow();
  });
});
