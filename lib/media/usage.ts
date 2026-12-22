import type { assetStatuses } from "./projects";

export type MediaUsage = {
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
