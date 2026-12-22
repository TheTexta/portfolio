import type { assetStatuses, MediaProject } from "./projects";

export type StorageReport = Partial<
  Record<MediaProject, { bytes: number; asOf: string }>
>;

export type MediaUsage = {
  inventory: { legacy: number; overlap: number; unique: number } | null;
  assets: number;
  references: number;
  declaredBytes: number | null;
  originalBytes: number | null;
  generatedBytes: number | null;
  statuses: Record<(typeof assetStatuses)[number], number>;
  jobs: {
    queued: number | null;
    running: number | null;
    failed: number | null;
  };
};
