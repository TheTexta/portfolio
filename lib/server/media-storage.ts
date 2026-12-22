import "server-only";

import { mediaProjectIds, type MediaProject } from "@/lib/media/projects";
import type { StorageReport } from "@/lib/media/usage";
import { ownerMediaCredentials } from "./owner-media";

// Dedicated media buckets, including private originals and staging.
const buckets: Record<MediaProject, string[]> = {
  portfolio: [
    "dextery-photo-graph",
    "dextery-photo-graph-staging",
    "dextery-media-portfolio",
  ],
  anya: ["anya-portfolio", "anya-portfolio-staging", "anya-private-videos"],
  arnaud: ["arnaudbelec", "arnaudbelec-staging", "dextery-media-arnaud"],
  elliot: ["elliotmairet", "elliotmairet-staging", "dextery-media-elliot"],
  bur1alrites: ["bur1alrites", "dextery-media-bur1alrites"],
  mybrain: ["mybrainisagoldmine", "dextery-media-mybrain"],
};

const query = `query Media($id:string!, $start:Time!, $names:[string!]!) {
  viewer {
    accounts(filter:{accountTag:$id}) {
      r2StorageAdaptiveGroups(limit:5000, filter:{datetime_geq:$start,bucketName_in:$names}, orderBy:[datetime_DESC]) {
        dimensions { datetime bucketName }
        max { payloadSize }
      }
    }
  }
}`;

type Reading = {
  dimensions: { datetime: string; bucketName: string };
  max: { payloadSize: number };
};

export async function mediaStorage(): Promise<StorageReport | null> {
  const id = process.env.DEXTERY_MEDIA_CF_ACCOUNT_ID;
  const token = process.env.DEXTERY_MEDIA_ANALYTICS_TOKEN;
  const projects = mediaProjectIds.filter((project) =>
    ownerMediaCredentials(project),
  );
  if (!id || !/^[a-f0-9]{32}$/.test(id) || !token || !projects.length)
    return null;

  const names = projects.flatMap((project) => buckets[project]);
  const now = Date.now();
  const since = now - 2 * 60 * 60 * 1000;
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      variables: { id, names, start: new Date(since).toISOString() },
    }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const body = await response.json();
  const accounts = body.data?.viewer?.accounts;
  if (body.errors?.length || !Array.isArray(accounts) || accounts.length !== 1)
    return null;
  const rows: Reading[] = accounts[0].r2StorageAdaptiveGroups;
  if (!Array.isArray(rows)) return null;

  // Storage is a gauge. Only the newest sample for each bucket contributes.
  const report: StorageReport = {};
  for (const project of projects) {
    let bytes = 0;
    let oldest = now;
    const complete = buckets[project].every((name) => {
      const sample = rows.find((row) => row.dimensions?.bucketName === name);
      if (!sample) return false;
      const time = Date.parse(sample.dimensions.datetime);
      const size = sample.max?.payloadSize;
      if (
        !(time >= since && time <= now) ||
        !Number.isSafeInteger(size) ||
        size < 0
      )
        return false;
      bytes += size;
      oldest = Math.min(time, oldest);
      return Number.isSafeInteger(bytes);
    });
    if (complete)
      report[project] = { bytes, asOf: new Date(oldest).toISOString() };
  }
  return Object.keys(report).length ? report : null;
}
