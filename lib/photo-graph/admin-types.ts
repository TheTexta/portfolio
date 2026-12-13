import type {
  GraphFeature,
  GraphImageDimensions,
  PhotoGraphEdgeGenerationConfig,
  PhotoGraphRuntimeControls,
} from "./types";

export type PhotoGraphUploadResponse = {
  ok: boolean;
  createdIds: string[];
  nodeCount: number;
  edgeCount: number;
  edgeGenerationConfig: PhotoGraphEdgeGenerationConfig;
  error?: string;
  warning?: string;
};

export type PhotoGraphUploadUrlResponse = {
  ok: boolean;
  bucket: string;
  objectPath: string;
  /** Present only for legacy Supabase signed uploads. */
  token?: string;
  signedUrl: string;
  expiresInSeconds: number;
  storageProvider?: "r2";
  headers?: Record<string, string>;
  error?: string;
};

export type AdminPhotoGraphNode = {
  id: string;
  scale?: number;
  colour?: string;
  storagePath?: string;
  storageProvider?: "r2";
  url?: string;
  previewUrl?: string;
  correlations: Record<string, number>;
  feature?: GraphFeature;
  dimensions?: GraphImageDimensions;
};

export type AdminPhotoGraphResponse = {
  source: "database" | "static";
  nodes: AdminPhotoGraphNode[];
  writesEnabled: boolean;
  defaultEdgeGeneration: PhotoGraphEdgeGenerationConfig;
  defaultGraphControls: PhotoGraphRuntimeControls;
  error?: string;
};

export type SaveEdgeDefaultsResponse = {
  ok: boolean;
  source: "database" | "static";
  edgeCount: number;
  config: PhotoGraphEdgeGenerationConfig;
  error?: string;
};

export type SaveGraphDefaultsResponse = {
  ok: boolean;
  controls: PhotoGraphRuntimeControls;
  error?: string;
};

export type DeletePhotoGraphResponse = {
  ok: boolean;
  deletedId: string;
  nodeCount: number;
  warning?: string;
  error?: string;
};

export type PhotoGraphMediaObject = {
  /** Server-computed provider/key scope plus observed object-version digest. */
  fingerprint: string;
} & (
  | { exists: false }
  | { exists: true; etag: string; lastModified: string; size: number }
);

export type PhotoGraphCleanupAsset = {
  id: number;
  nodeId: number;
  storagePath: string;
  status: "unused" | "in-use" | "protected" | "uncertain";
  reason: string;
  object?: PhotoGraphMediaObject;
};

export type PhotoGraphMediaResponse = {
  assets: PhotoGraphCleanupAsset[];
  hasMore: boolean;
  deleteEnabled: boolean;
};

export type PhotoGraphUploadRegistration = {
  storagePath: string;
  /** Absent in legacy recovery/journal payloads. */
  storageProvider?: "r2";
  sourceSha256?: string;
  sourceSize?: number;
  contentType?: string;
  feature: GraphFeature;
  dimensions: GraphImageDimensions;
};
