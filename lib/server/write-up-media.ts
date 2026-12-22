import "server-only";

import { uuid } from "@/lib/operations";
import type { Asset } from "@/lib/dextery-media/dextery-media";
import { portfolioMediaServer } from "./portfolio-media";

type Placement = {
  reference: `write-up:${string}`;
  assetId: string;
  label: string;
};

// Each entry authorizes one public placement of one video. Keep an entry
// available until its reference has been revoked. Never recycle a reference.
export const writeUpVideos: readonly Placement[] = [];

export function writeUpPlacement(reference: string) {
  if (!/^write-up:[A-Za-z0-9:_./-]{1,191}$/.test(reference)) return undefined;
  const matches = writeUpVideos.filter(
    (entry) => entry.reference === reference,
  );
  const [placement] = matches;
  if (
    matches.length !== 1 ||
    !uuid.test(placement.assetId) ||
    !placement.label.trim()
  )
    return undefined;
  return placement;
}

export function publishedWriteUpVideo(asset: Asset, placement: Placement) {
  if (
    asset.project !== "portfolio" ||
    asset.id !== placement.assetId ||
    asset.kind !== "video" ||
    asset.status !== "published" ||
    !asset.references?.includes(placement.reference) ||
    !asset.playbackUrl
  )
    return null;

  const playback = publicMediaUrl(asset.playbackUrl, asset.id, "master.m3u8");
  if (!playback) return null;
  return {
    playbackUrl: playback,
    posterUrl: asset.posterUrl
      ? publicMediaUrl(asset.posterUrl, asset.id, "poster.jpg")
      : undefined,
  };
}

function publicMediaUrl(value: string, id: string, expected: string) {
  try {
    const url = new URL(value);
    const escapedFile = expected.replace(".", "\\.");
    const path = new RegExp(
      `^/public/portfolio/${id}/([a-f0-9-]{36})/${escapedFile}$`,
      "i",
    );
    const match = path.exec(url.pathname);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      match &&
      uuid.test(match[1])
    )
      return url.href;
  } catch {
    // Malformed or signed URLs never enter public markup or JSON.
  }
  return undefined;
}

export async function readPublishedWriteUpVideo(reference: string) {
  const placement = writeUpPlacement(reference);
  if (!placement) return null;
  try {
    const server = portfolioMediaServer();
    if (!server) return null;
    return publishedWriteUpVideo(
      await server.get(placement.assetId),
      placement,
    );
  } catch {
    return null;
  }
}
