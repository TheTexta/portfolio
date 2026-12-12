"use client";

import {
  ChangeEvent,
  DragEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";

import PhotoGraphCanvas from "@/app/components/projects/photo-graph/PhotoGraphCanvas";
import GraphSliderField from "@/app/components/projects/photo-graph/GraphSliderField";
import {
  GRAPH_COLLISION_SLIDERS,
  GRAPH_CONTROL_SLIDERS,
} from "@/app/components/projects/photo-graph/config";
import { ControlButton, ControlLabel } from "@/app/components/ui/control";
import { Action, Review, Transfer, Workspace } from "@/lib/shared-cms/react";
import type {
  AdminPhotoGraphNode,
  AdminPhotoGraphResponse,
  DeletePhotoGraphResponse,
  SaveEdgeDefaultsResponse,
  SaveGraphDefaultsResponse,
} from "@/lib/photo-graph/admin-types";
import { extractPhotoGraphColorFeatureV1 } from "@/lib/photo-graph/color-features";
import {
  DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
  PHOTO_GRAPH_RUNTIME_CONTROL_LIMITS,
} from "@/lib/photo-graph/graph-controls";
import { uploadPhotoGraphFiles } from "@/lib/photo-graph/browser-upload";
import { featureFromRgb, rgbToHex } from "@/lib/photo-graph/feature-extraction";
import { measureMeanRgb } from "@/lib/photo-graph/mean-rgb";
import {
  DEFAULT_SPARSE_EDGE_GENERATION_CONFIG,
  SPARSE_EDGE_GENERATION_LIMITS,
} from "@/lib/photo-graph/sparse-edge-generation";
import { PHOTO_GRAPH_SIMILARITY_MODELS } from "@/lib/photo-graph/similarity-models";
import type {
  GraphFeature,
  GraphImageDimensions,
  PhotoGraphEdgeGenerationConfig,
  PhotoGraphRuntimeControls,
  PhotoGraphSimilarityModelId,
} from "@/lib/photo-graph/types";
import { getBrowserSupabaseClient } from "@/lib/supabase/browser";
import {
  PHOTO_GRAPH_UPLOAD_RECOVERY_KEY,
  readPhotoGraphUploadRecovery,
  type PhotoGraphUploadRecovery,
} from "@/lib/photo-graph/upload-recovery";

type ComputedFeaturePayload = GraphFeature & {
  dimensions: GraphImageDimensions;
  colour: string;
};

type VerboseLogLevel = "info" | "success" | "warn" | "error";

type VerboseLogEntry = {
  id: number;
  createdAt: number;
  level: VerboseLogLevel;
  message: string;
};

type FetchGraphNodesOptions = {
  silent?: boolean;
  syncGraphControls?: boolean;
  syncPreviewParams?: boolean;
};

const PREVIEW_UPDATE_DEBOUNCE_MS = 250;

function bytesToMb(size: number) {
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function formatLogTimestamp(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour12: false,
  });
}

function formatModelDistance(value: number) {
  return value >= 2 ? value.toFixed(1) : value.toFixed(3);
}

function compareNodeIds(leftId: string, rightId: string) {
  const leftNumber = Number(leftId);
  const rightNumber = Number(rightId);

  if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
    return leftNumber - rightNumber;
  }

  return leftId.localeCompare(rightId);
}

function areEdgeConfigsEqual(
  left: PhotoGraphEdgeGenerationConfig,
  right: PhotoGraphEdgeGenerationConfig,
) {
  return (
    left.model === right.model &&
    left.neighborsPerNode === right.neighborsPerNode &&
    Math.abs(left.maxDistance - right.maxDistance) < 1e-9
  );
}

function areGraphControlsEqual(
  left: PhotoGraphRuntimeControls,
  right: PhotoGraphRuntimeControls,
) {
  return (
    left.hideConnections === right.hideConnections &&
    Math.abs(left.chargeMult - right.chargeMult) < 1e-9 &&
    Math.abs(left.collideBoxScale - right.collideBoxScale) < 1e-9 &&
    Math.abs(left.collideIterations - right.collideIterations) < 1e-9 &&
    Math.abs(left.collidePad - right.collidePad) < 1e-9 &&
    Math.abs(left.collideStrength - right.collideStrength) < 1e-9 &&
    Math.abs(left.distMinMult - right.distMinMult) < 1e-9 &&
    Math.abs(left.distMaxMult - right.distMaxMult) < 1e-9
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function countAdminGraphEdges(nodes: AdminPhotoGraphNode[]) {
  let count = 0;

  for (const node of nodes) {
    for (const [targetId, correlation] of Object.entries(
      node.correlations ?? {},
    )) {
      if (
        !Number.isFinite(correlation) ||
        correlation <= 0 ||
        compareNodeIds(node.id, targetId) >= 0
      ) {
        continue;
      }

      count += 1;
    }
  }

  return count;
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const text = await response.text();

  try {
    return JSON.parse(text) as T;
  } catch {
    const fallback =
      text.trim() || `Request failed with status ${response.status}.`;
    throw new Error(fallback);
  }
}

function sortNodesById(nodes: AdminPhotoGraphNode[]) {
  return [...nodes].sort((left, right) => compareNodeIds(left.id, right.id));
}

function nodeConnectionIds(node: AdminPhotoGraphNode) {
  return Object.entries(node.correlations ?? {})
    .filter(
      ([targetId, value]) =>
        targetId !== node.id && Number.isFinite(value) && value > 0,
    )
    .map(([targetId]) => targetId)
    .sort(compareNodeIds);
}

async function loadImage(file: File) {
  const objectUrl = URL.createObjectURL(file);

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();

      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(new Error(`Failed to load image: ${file.name}`));
      element.src = objectUrl;
    });

    return image;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function computeFeaturePayload(
  file: File,
): Promise<ComputedFeaturePayload> {
  const image = await loadImage(file);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) {
    throw new Error(`Image has invalid dimensions: ${file.name}`);
  }

  const normalizedWidth = Math.max(1, Math.round(width));
  const normalizedHeight = Math.max(1, Math.round(height));
  const longSide = Math.max(1, Math.max(width, height));

  const ratio = longSide > 1024 ? 1024 / longSide : 1;
  const targetWidth = Math.max(1, Math.round(width * ratio));
  const targetHeight = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    throw new Error("Unable to extract image data.");
  }

  context.drawImage(image, 0, 0, targetWidth, targetHeight);

  const imageData = context.getImageData(0, 0, targetWidth, targetHeight);
  const { data } = imageData;

  const { rgb } = measureMeanRgb({ data });

  const feature = featureFromRgb(rgb, longSide);
  feature.colorV1 = extractPhotoGraphColorFeatureV1(imageData);

  return {
    rgb: feature.rgb,
    lab: feature.lab,
    hue: feature.hue,
    longSide: feature.longSide,
    colorV1: feature.colorV1,
    dimensions: {
      width: normalizedWidth,
      height: normalizedHeight,
      aspectRatio: normalizedWidth / normalizedHeight,
    },
    colour: rgbToHex(feature.rgb),
  };
}

function buildPreviewGraphUrl(
  config: PhotoGraphEdgeGenerationConfig,
  revision: number,
) {
  const searchParams = new URLSearchParams({
    model: config.model,
    neighborsPerNode: config.neighborsPerNode.toString(),
    maxDistance: config.maxDistance.toString(),
    revision: revision.toString(),
  });

  return `/api/admin/photo-graph/graph-preview?${searchParams.toString()}`;
}

export default function PhotoGraphAdminClient({
  operator = false,
}: {
  operator?: boolean;
}) {
  const [reviewNode, setReviewNode] = useState<AdminPhotoGraphNode | null>(
    null,
  );
  const router = useRouter();
  const previewRoot = useRef<HTMLDivElement>(null);
  const [previewDark, setPreviewDark] = useState<boolean>();
  useEffect(() => {
    // Canvas drawing needs an explicit colour scheme; the public site theme
    // and editor preference are independent, including in system mode.
    const root = previewRoot.current?.closest<HTMLElement>(".cms");
    if (!root) return;
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const theme = root.dataset.cmsTheme;
      setPreviewDark(theme === "dark" || (theme !== "light" && system.matches));
    };
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["data-cms-theme"],
    });
    system.addEventListener("change", sync);
    sync();
    return () => {
      observer.disconnect();
      system.removeEventListener("change", sync);
    };
  }, []);

  const [files, setFiles] = useState<File[]>([]);
  const [pendingUpload, setPendingUpload] =
    useState<PhotoGraphUploadRecovery | null>(null);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isSavingEdgeDefaults, setIsSavingEdgeDefaults] = useState(false);
  const [isSavingGraphDefaults, setIsSavingGraphDefaults] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdIds, setCreatedIds] = useState<string[]>([]);
  const [graphNodes, setGraphNodes] = useState<AdminPhotoGraphNode[]>([]);
  const nodesById = useMemo(
    () => new Map(graphNodes.map((node) => [node.id, node])),
    [graphNodes],
  );
  const [graphSource, setGraphSource] = useState<"database" | "static" | null>(
    null,
  );
  const [writesEnabled, setWritesEnabled] = useState(false);
  const [loadingGraphNodes, setLoadingGraphNodes] = useState(true);
  const [graphLoadError, setGraphLoadError] = useState<string | null>(null);
  const [deletingNodeId, setDeletingNodeId] = useState<string | null>(null);
  const [isCleaningR2, setIsCleaningR2] = useState(false);
  const [isCheckingR2, setIsCheckingR2] = useState(false);
  const [r2DiagnosticMessage, setR2DiagnosticMessage] = useState<string | null>(
    null,
  );
  const [manageQuery, setManageQuery] = useState("");
  const [verbosePanelOpen, setVerbosePanelOpen] = useState(true);
  const [verboseLogs, setVerboseLogs] = useState<VerboseLogEntry[]>([]);
  const nextVerboseLogId = useRef(0);
  const [savedEdgeGeneration, setSavedEdgeGeneration] =
    useState<PhotoGraphEdgeGenerationConfig>(
      DEFAULT_SPARSE_EDGE_GENERATION_CONFIG,
    );
  const [savedGraphControls, setSavedGraphControls] =
    useState<PhotoGraphRuntimeControls>(DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS);
  const [previewConfig, setPreviewConfig] =
    useState<PhotoGraphEdgeGenerationConfig>(
      DEFAULT_SPARSE_EDGE_GENERATION_CONFIG,
    );
  const [debouncedPreviewConfig, setDebouncedPreviewConfig] =
    useState<PhotoGraphEdgeGenerationConfig>(
      DEFAULT_SPARSE_EDGE_GENERATION_CONFIG,
    );
  const [previewGraphControls, setPreviewGraphControls] =
    useState<PhotoGraphRuntimeControls>(DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS);
  const [previewRevision, setPreviewRevision] = useState(0);

  useEffect(() => {
    const syncRecovery = () => {
      try {
        if (!navigator.locks) throw new Error("Web Locks unavailable");
        setPendingUpload(readPhotoGraphUploadRecovery(localStorage));
        setRecoveryReady(true);
        setRecoveryError(null);
      } catch {
        setRecoveryReady(false);
        setRecoveryError(
          "Upload recovery could not be read. Check browser storage and Web Locks support, and preserve saved recovery data before clearing it.",
        );
      }
    };
    syncRecovery();
    const onStorage = (event: StorageEvent) => {
      if (event.key === PHOTO_GRAPH_UPLOAD_RECOVERY_KEY) syncRecovery();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const totalBytes = useMemo(
    () => files.reduce((sum, file) => sum + file.size, 0),
    [files],
  );

  const filteredGraphNodes = useMemo(() => {
    const query = manageQuery.trim().toLowerCase();
    const sortedNodes = sortNodesById(graphNodes);

    if (!query) {
      return sortedNodes;
    }

    return sortedNodes.filter((node) => {
      return (
        node.id.toLowerCase().includes(query) ||
        (node.storagePath ?? "").toLowerCase().includes(query)
      );
    });
  }, [graphNodes, manageQuery]);

  const persistedEdgeCount = useMemo(
    () => countAdminGraphEdges(graphNodes),
    [graphNodes],
  );

  const previewMatchesSavedDefaults = useMemo(
    () => areEdgeConfigsEqual(previewConfig, savedEdgeGeneration),
    [previewConfig, savedEdgeGeneration],
  );
  const graphControlsMatchSavedDefaults = useMemo(
    () => areGraphControlsEqual(previewGraphControls, savedGraphControls),
    [previewGraphControls, savedGraphControls],
  );

  const previewIsUpdating = useMemo(
    () => !areEdgeConfigsEqual(previewConfig, debouncedPreviewConfig),
    [debouncedPreviewConfig, previewConfig],
  );

  const previewGraphUrl = useMemo(
    () => buildPreviewGraphUrl(debouncedPreviewConfig, previewRevision),
    [debouncedPreviewConfig, previewRevision],
  );
  const persistenceUnavailable = !writesEnabled;
  const previewStatusLabel = useMemo(() => {
    if (previewIsUpdating) {
      return "Updating model preview...";
    }

    if (!previewMatchesSavedDefaults && !graphControlsMatchSavedDefaults) {
      return "Unsaved model + graph defaults";
    }

    if (!previewMatchesSavedDefaults) {
      return "Unsaved model defaults";
    }

    if (!graphControlsMatchSavedDefaults) {
      return "Unsaved graph defaults";
    }

    return "Matches saved defaults";
  }, [
    graphControlsMatchSavedDefaults,
    previewIsUpdating,
    previewMatchesSavedDefaults,
  ]);

  const appendVerboseLog = useCallback(
    (message: string, level: VerboseLogLevel = "info") => {
      const nextEntry: VerboseLogEntry = {
        id: ++nextVerboseLogId.current,
        createdAt: Date.now(),
        level,
        message,
      };

      setVerboseLogs((current) => {
        const next = [...current, nextEntry];
        return next.length > 500 ? next.slice(next.length - 500) : next;
      });
    },
    [],
  );

  const setStatusWithLog = useCallback(
    (message: string, level: VerboseLogLevel = "info") => {
      setStatusMessage(message);
      appendVerboseLog(message, level);
    },
    [appendVerboseLog],
  );

  const clearVerboseLogs = useCallback(() => {
    setVerboseLogs([]);
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedPreviewConfig(previewConfig);
    }, PREVIEW_UPDATE_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [previewConfig]);

  const fetchGraphNodes = useCallback(
    async ({
      silent = false,
      syncGraphControls = false,
      syncPreviewParams = false,
    }: FetchGraphNodesOptions = {}) => {
      if (!silent) {
        setStatusWithLog("Loading graph nodes for admin panel...");
      }

      setLoadingGraphNodes(true);

      try {
        const response = await fetch("/api/admin/photo-graph/graph", {
          method: "GET",
          cache: "no-store",
        });

        const body = await parseJsonOrThrow<AdminPhotoGraphResponse>(response);

        if (!response.ok || !Array.isArray(body.nodes)) {
          throw new Error(body.error ?? "Failed to load graph metadata.");
        }

        setGraphNodes(body.nodes);
        setGraphSource(body.source);
        setWritesEnabled(body.writesEnabled);
        setGraphLoadError(null);
        setSavedEdgeGeneration(body.defaultEdgeGeneration);
        setSavedGraphControls(body.defaultGraphControls);

        if (syncPreviewParams) {
          setPreviewConfig(body.defaultEdgeGeneration);
          setDebouncedPreviewConfig(body.defaultEdgeGeneration);
        }
        if (syncGraphControls) {
          setPreviewGraphControls(body.defaultGraphControls);
        }

        setPreviewRevision((current) => current + 1);
        appendVerboseLog(
          `Admin panel refreshed (${body.nodes.length} node(s), ${countAdminGraphEdges(body.nodes)} persisted edge(s), source: ${body.source}).`,
          "success",
        );
        if (!body.writesEnabled) {
          appendVerboseLog(
            "Supabase photo graph persistence is unavailable. Admin preview stays live, but save, upload, and delete actions are disabled.",
            "warn",
          );
        }
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Failed to load graph nodes.";
        setGraphLoadError(message);
        setWritesEnabled(false);
        appendVerboseLog(`Admin panel refresh failed: ${message}`, "error");
      } finally {
        setLoadingGraphNodes(false);
      }
    },
    [appendVerboseLog, setStatusWithLog],
  );

  useEffect(() => {
    void fetchGraphNodes({
      silent: true,
      syncGraphControls: true,
      syncPreviewParams: true,
    });
  }, [fetchGraphNodes]);

  const addFiles = useCallback(
    (incomingFiles: FileList | File[]) => {
      if (isProcessing || !recoveryReady) return;
      const list = Array.from(incomingFiles);

      setFiles((current) => {
        const map = new Map(
          current.map((file) => [
            `${file.name}:${file.size}:${file.lastModified}`,
            file,
          ]),
        );

        for (const file of list) {
          map.set(`${file.name}:${file.size}:${file.lastModified}`, file);
        }

        return Array.from(map.values());
      });
    },
    [isProcessing, recoveryReady],
  );

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files?.length) {
      return;
    }

    addFiles(event.target.files);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();

    if (!event.dataTransfer.files.length) {
      return;
    }

    addFiles(event.dataTransfer.files);
  };

  const handleModelChange = useCallback(
    (model: PhotoGraphSimilarityModelId) => {
      const definition = PHOTO_GRAPH_SIMILARITY_MODELS.find(
        (entry) => entry.id === model,
      );
      setPreviewConfig((current) => ({
        ...current,
        model,
        maxDistance: definition?.defaultMaxDistance ?? current.maxDistance,
      }));
    },
    [],
  );

  const handleNeighborsChange = useCallback((value: number) => {
    setPreviewConfig((current) => ({
      ...current,
      neighborsPerNode: Math.round(clamp(value, 1, 12)),
    }));
  }, []);

  const handleMaxDistanceChange = useCallback((value: number) => {
    setPreviewConfig((current) => {
      const definition = PHOTO_GRAPH_SIMILARITY_MODELS.find(
        (entry) => entry.id === current.model,
      );
      return {
        ...current,
        maxDistance: clamp(
          value,
          SPARSE_EDGE_GENERATION_LIMITS.maxDistance.min,
          definition?.maxDistanceLimit ?? 1,
        ),
      };
    });
  }, []);

  const handleGraphControlChange = useCallback(
    (key: keyof PhotoGraphRuntimeControls, value: boolean | number) => {
      setPreviewGraphControls((current) => {
        const nextValue =
          key === "hideConnections"
            ? Boolean(value)
            : (() => {
                const limits = PHOTO_GRAPH_RUNTIME_CONTROL_LIMITS[key];
                const normalizedValue = clamp(
                  Number(value),
                  limits.min,
                  limits.max,
                );

                return limits.integer
                  ? Math.round(normalizedValue)
                  : normalizedValue;
              })();

        if (current[key] === nextValue) {
          return current;
        }

        return {
          ...current,
          [key]: nextValue,
        };
      });
    },
    [],
  );

  const handleResetPreview = useCallback(() => {
    setPreviewConfig(savedEdgeGeneration);
    setDebouncedPreviewConfig(savedEdgeGeneration);
    setStatusWithLog("Preview reset to the saved model defaults.", "info");
  }, [savedEdgeGeneration, setStatusWithLog]);

  const handleResetGraphControls = useCallback(() => {
    setPreviewGraphControls(savedGraphControls);
    setStatusWithLog("Graph controls reset to the saved defaults.", "info");
  }, [savedGraphControls, setStatusWithLog]);

  const handleSaveEdgeDefaults = useCallback(async () => {
    if (
      persistenceUnavailable ||
      isSavingEdgeDefaults ||
      previewMatchesSavedDefaults
    ) {
      return;
    }

    setIsSavingEdgeDefaults(true);
    setErrorMessage(null);
    setStatusWithLog("Saving similarity model defaults on the server...");

    try {
      const response = await fetch("/api/admin/photo-graph/edge-defaults", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({ config: previewConfig }),
      });

      const body = await parseJsonOrThrow<SaveEdgeDefaultsResponse>(response);
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to save edge defaults.");
      }

      setSavedEdgeGeneration(body.config);
      setPreviewConfig(body.config);
      setDebouncedPreviewConfig(body.config);
      await fetchGraphNodes({
        silent: true,
        syncPreviewParams: false,
      });

      setStatusWithLog(
        `Saved ${body.config.model} defaults (${body.edgeCount} persisted edges, ${body.config.neighborsPerNode} neighbors, max distance ${formatModelDistance(body.config.maxDistance)}).`,
        "success",
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Saving model defaults failed unexpectedly.";
      setErrorMessage(message);
      appendVerboseLog(`Saving model defaults failed: ${message}`, "error");
    } finally {
      setIsSavingEdgeDefaults(false);
    }
  }, [
    appendVerboseLog,
    fetchGraphNodes,
    isSavingEdgeDefaults,
    persistenceUnavailable,
    previewMatchesSavedDefaults,
    previewConfig,
    setStatusWithLog,
  ]);

  const handleSaveGraphDefaults = useCallback(async () => {
    if (
      persistenceUnavailable ||
      isSavingGraphDefaults ||
      graphControlsMatchSavedDefaults
    ) {
      return;
    }

    setIsSavingGraphDefaults(true);
    setErrorMessage(null);
    setStatusWithLog("Saving graph runtime defaults on the server...");

    try {
      const response = await fetch("/api/admin/photo-graph/graph-defaults", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          controls: previewGraphControls,
        }),
      });

      const body = await parseJsonOrThrow<SaveGraphDefaultsResponse>(response);
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to save graph defaults.");
      }

      setSavedGraphControls(body.controls);
      setPreviewGraphControls(body.controls);
      setStatusWithLog(
        `Saved graph defaults (lines ${body.controls.hideConnections ? "hidden" : "shown"}, repel ${body.controls.chargeMult.toFixed(1)}x, collision ${body.controls.collideStrength.toFixed(1)}x).`,
        "success",
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Saving graph defaults failed unexpectedly.";
      setErrorMessage(message);
      appendVerboseLog(`Saving graph defaults failed: ${message}`, "error");
    } finally {
      setIsSavingGraphDefaults(false);
    }
  }, [
    appendVerboseLog,
    graphControlsMatchSavedDefaults,
    isSavingGraphDefaults,
    persistenceUnavailable,
    previewGraphControls,
    setStatusWithLog,
  ]);

  const handleDeleteNode = useCallback(
    async (node: AdminPhotoGraphNode) => {
      if (persistenceUnavailable) {
        return;
      }

      setDeletingNodeId(node.id);
      setErrorMessage(null);
      setStatusWithLog(`Deleting node ${node.id}...`, "warn");

      try {
        const response = await fetch("/api/admin/photo-graph/delete", {
          method: "POST",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify({ nodeId: node.id }),
        });

        const body = await parseJsonOrThrow<DeletePhotoGraphResponse>(response);

        if (!response.ok || !body.ok) {
          throw new Error(body.error ?? "Failed to delete node.");
        }

        appendVerboseLog(
          `Deleted node ${body.deletedId}. Remaining nodes: ${body.nodeCount}.`,
          "success",
        );
        if (body.warning) appendVerboseLog(body.warning, "warn");

        setCreatedIds((current) => current.filter((id) => id !== node.id));
        await fetchGraphNodes({
          silent: true,
        });
        setStatusWithLog(
          body.warning ?? `Node ${body.deletedId} deleted.`,
          body.warning ? "warn" : "success",
        );
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Delete failed unexpectedly.";
        setErrorMessage(message);
        appendVerboseLog(
          `Delete failed for node ${node.id}: ${message}`,
          "error",
        );
      } finally {
        setDeletingNodeId(null);
        setReviewNode(null);
      }
    },
    [
      appendVerboseLog,
      fetchGraphNodes,
      persistenceUnavailable,
      setStatusWithLog,
    ],
  );

  const handleRetryR2Cleanup = async () => {
    setIsCleaningR2(true);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/admin/photo-graph/cleanup", {
        method: "POST",
      });
      const body = await parseJsonOrThrow<{
        ok?: boolean;
        attempted?: number;
        resolved?: number;
        failed?: number;
        error?: string;
      }>(response);
      if (!response.ok)
        throw new Error(body.error ?? "Unable to inspect R2 cleanup jobs.");
      const message = `R2 cleanup: ${body.resolved ?? 0} completed, ${body.failed ?? 0} still pending.`;
      setStatusWithLog(message, body.failed ? "warn" : "success");
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "R2 cleanup failed.",
      );
    } finally {
      setIsCleaningR2(false);
    }
  };

  const handleCheckR2Access = async () => {
    setIsCheckingR2(true);
    setR2DiagnosticMessage(null);
    try {
      const response = await fetch("/api/admin/photo-graph/r2-diagnostic", {
        method: "POST",
      });
      const body = await parseJsonOrThrow<{
        ok?: boolean;
        stage?: string;
        upstreamStatus?: number | null;
        cleanupPending?: boolean;
      }>(response);
      const message = body.ok
        ? "R2 published read and private staging write/read/cleanup passed."
        : `R2 check failed at ${body.stage ?? "unknown stage"}${body.upstreamStatus ? ` (HTTP ${body.upstreamStatus})` : ""}.${body.cleanupPending ? " Private test-object cleanup needs review." : " No photo was registered."}`;
      setR2DiagnosticMessage(message);
      setStatusWithLog(message, body.ok ? "success" : "warn");
    } catch {
      setR2DiagnosticMessage(
        "R2 access check unavailable. No photo was registered.",
      );
    } finally {
      setIsCheckingR2(false);
    }
  };

  const handleUpload = async () => {
    if (
      (!files.length && !pendingUpload) ||
      isProcessing ||
      persistenceUnavailable ||
      !recoveryReady
    ) {
      return;
    }

    const supabase = getBrowserSupabaseClient();
    setIsProcessing(true);
    setErrorMessage(null);
    setStatusWithLog("Starting upload pipeline...", "info");

    try {
      const registerBody = await uploadPhotoGraphFiles(files, {
        storage: localStorage,
        locks: navigator.locks,
        supabase,
        computeFeatures: computeFeaturePayload,
        onRecovery: setPendingUpload,
        onProgress: ({ message, level = "info", logOnly }) => {
          if (logOnly) appendVerboseLog(message, level);
          else setStatusWithLog(message, level);
        },
      });
      setCreatedIds(registerBody.createdIds);
      setFiles([]);
      if (registerBody.warning) {
        setErrorMessage(registerBody.warning);
      }

      appendVerboseLog(
        `Registered ${registerBody.createdIds.length} new node(s): ${registerBody.createdIds.join(", ")}.`,
        "success",
      );
      appendVerboseLog(
        `Server generated ${registerBody.edgeCount} persisted edge(s) using ${registerBody.edgeGenerationConfig.model}, ${registerBody.edgeGenerationConfig.neighborsPerNode} neighbors, and max distance ${formatModelDistance(registerBody.edgeGenerationConfig.maxDistance)}.`,
        "success",
      );

      await fetchGraphNodes({
        silent: true,
      });

      setStatusWithLog(
        `Done. Added ${registerBody.createdIds.length} image(s) and updated the ${registerBody.edgeCount}-edge public snapshot.`,
        "success",
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Upload failed unexpectedly.";
      setErrorMessage(message);
      setStatusMessage(null);
      appendVerboseLog(`Pipeline failed: ${message}`, "error");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleLogout = async () => {
    setIsSigningOut(true);
    try {
      const response = await fetch("/api/admin/photo-graph/logout", {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("Unable to sign out. Try again.");
      }

      router.refresh();
    } catch {
      setErrorMessage("Unable to sign out. Try again.");
      appendVerboseLog("Sign-out failed. Try again.", "error");
    } finally {
      setIsSigningOut(false);
    }
  };

  const uploadDisabled =
    (!files.length && !pendingUpload) ||
    !recoveryReady ||
    isProcessing ||
    isSavingGraphDefaults ||
    isSavingEdgeDefaults ||
    isCleaningR2 ||
    isCheckingR2 ||
    persistenceUnavailable;
  const adminBusy =
    isProcessing ||
    isSavingGraphDefaults ||
    isSavingEdgeDefaults ||
    loadingGraphNodes ||
    isCleaningR2 ||
    isCheckingR2 ||
    deletingNodeId !== null;

  return (
    <Workspace
      title="Dexter Young"
      className="dy-admin"
      navigation={
        <>
          <a href="#graph">Graph preview</a>
          <a href="#uploads">Uploads{pendingUpload ? " · Recovery" : ""}</a>
          <a href="#photos">Photos</a>
          {operator && (
            <a
              href="/admin/operations"
              target="_blank"
              rel="noopener noreferrer"
            >
              Operations
            </a>
          )}
        </>
      }
      account={
        <button
          type="button"
          onClick={handleLogout}
          disabled={isSigningOut || adminBusy}
        >
          {isSigningOut ? "Signing out..." : "Log Out"}
        </button>
      }
    >
      <main className="cms-body">
        <div className="cms-row mb-6">
          <h1 className="cms-title">Photo Graph</h1>
          <a href="#uploads" className="cms-action" data-tone="primary">
            Add photos
          </a>
        </div>
        <section
          id="graph"
          aria-label="Graph preview"
          className="overflow-hidden border-y border-ink py-5"
        >
          <div className="grid gap-5 xl:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]">
            <div className="flex flex-col gap-4">
              <div className="border border-ink bg-canvas p-4">
                <div className="flex items-center justify-between gap-3 text-[11px] tracking-[0.22em] uppercase opacity-60">
                  <span>Similarity Model</span>
                  <span>
                    {graphSource ??
                      (loadingGraphNodes ? "Loading" : "Unavailable")}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-6 opacity-75">
                  Compare versioned color models using direct graph semantics,
                  then save the selected model and sparse neighborhood policy.
                </p>
                {persistenceUnavailable && !loadingGraphNodes && (
                  <p className="mt-3 border border-warning bg-canvas px-3 py-2 text-xs leading-5 text-warning">
                    {graphLoadError
                      ? "Graph metadata could not be refreshed. Writes are disabled until a successful refresh."
                      : "Supabase photo graph persistence is currently unavailable. Preview still works, but saving defaults, uploading, and deleting are disabled until the database connection is restored."}
                  </p>
                )}

                <div className="mt-5 space-y-4">
                  <div className="space-y-2">
                    <label
                      htmlFor="photo-graph-model"
                      className="text-sm font-medium"
                    >
                      Color model
                    </label>
                    <select
                      id="photo-graph-model"
                      value={previewConfig.model}
                      onChange={(event) =>
                        handleModelChange(
                          event.target.value as PhotoGraphSimilarityModelId,
                        )
                      }
                      className="min-h-11 w-full border border-ink bg-surface px-3 text-sm"
                    >
                      {PHOTO_GRAPH_SIMILARITY_MODELS.map((model) => (
                        <option key={model.id} value={model.id}>
                          {model.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs leading-5 opacity-60">
                      Mean models are baselines; distribution and palette models
                      use the versioned Oklab feature.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-end justify-between gap-3">
                      <label
                        htmlFor="photo-graph-neighbors"
                        className="text-sm font-medium"
                      >
                        Neighbors per photo
                      </label>
                      <output
                        htmlFor="photo-graph-neighbors"
                        className="text-sm opacity-70"
                      >
                        {previewConfig.neighborsPerNode}
                      </output>
                    </div>
                    <input
                      id="photo-graph-neighbors"
                      type="range"
                      min={1}
                      max={12}
                      step={1}
                      value={Math.min(12, previewConfig.neighborsPerNode)}
                      onChange={(event) =>
                        handleNeighborsChange(Number(event.target.value))
                      }
                      className="range-sm h-2 w-full border-none bg-surface accent-ink"
                    />
                    <p className="text-xs leading-5 opacity-60">
                      Caps each directed neighborhood before links are merged.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-end justify-between gap-3">
                      <label
                        htmlFor="photo-graph-max-distance"
                        className="text-sm font-medium"
                      >
                        Maximum color distance
                      </label>
                      <output
                        htmlFor="photo-graph-max-distance"
                        className="text-sm opacity-70"
                      >
                        {formatModelDistance(previewConfig.maxDistance)}
                      </output>
                    </div>
                    <input
                      id="photo-graph-max-distance"
                      type="range"
                      min={SPARSE_EDGE_GENERATION_LIMITS.maxDistance.min}
                      max={
                        PHOTO_GRAPH_SIMILARITY_MODELS.find(
                          (model) => model.id === previewConfig.model,
                        )?.maxDistanceLimit ?? 1
                      }
                      step={previewConfig.maxDistance >= 2 ? 0.5 : 0.005}
                      value={previewConfig.maxDistance}
                      onChange={(event) =>
                        handleMaxDistanceChange(Number(event.target.value))
                      }
                      className="range-sm h-2 w-full border-none bg-surface accent-ink"
                    />
                    <p className="text-xs leading-5 opacity-60">
                      Rejects visually distant candidates even when fewer than
                      the requested neighbors remain.
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <ControlButton
                    onClick={() => void handleSaveEdgeDefaults()}
                    disabled={
                      adminBusy ||
                      previewMatchesSavedDefaults ||
                      persistenceUnavailable
                    }
                    layout="action"
                    size="sm"
                  >
                    {isSavingEdgeDefaults ? "Saving..." : "Save as Default"}
                  </ControlButton>
                  <ControlButton
                    onClick={handleResetPreview}
                    disabled={adminBusy || previewMatchesSavedDefaults}
                    layout="action"
                    size="sm"
                  >
                    Reset to Saved Defaults
                  </ControlButton>
                  <ControlButton
                    onClick={() =>
                      void fetchGraphNodes({
                        syncPreviewParams: false,
                      })
                    }
                    disabled={adminBusy}
                    layout="action"
                    size="sm"
                  >
                    {loadingGraphNodes ? "Refreshing..." : "Refresh Graph"}
                  </ControlButton>
                </div>
              </div>

              <div className="border border-ink bg-canvas p-4">
                <div className="flex items-center justify-between gap-3 text-[11px] tracking-[0.22em] uppercase opacity-60">
                  <span>Graph Defaults</span>
                  <span>Runtime + Collision</span>
                </div>
                <p className="mt-3 text-sm leading-6 opacity-75">
                  These values seed the public graph controls at load time.
                  Visitors can still change the visible controls locally after
                  the graph loads. Collision tuning stays admin-only.
                </p>

                <div className="mt-5 space-y-4">
                  <div className="space-y-4">
                    <div className="text-[11px] font-medium tracking-[0.18em] uppercase opacity-55">
                      Public Runtime Controls
                    </div>

                    <label className="flex min-h-8 items-center justify-between gap-3 text-sm font-medium">
                      <span>Show connecting lines</span>
                      <input
                        type="checkbox"
                        checked={!previewGraphControls.hideConnections}
                        onChange={(event) =>
                          handleGraphControlChange(
                            "hideConnections",
                            !event.target.checked,
                          )
                        }
                        className="m-0 size-4 shrink-0 accent-ink"
                      />
                    </label>

                    {GRAPH_CONTROL_SLIDERS.map((config) => (
                      <GraphSliderField
                        key={config.key}
                        config={config}
                        controls={previewGraphControls}
                        idPrefix="photo-graph-default"
                        onChange={handleGraphControlChange}
                      />
                    ))}
                  </div>

                  <div className="border-t border-ink pt-4">
                    <div className="text-[11px] font-medium tracking-[0.18em] uppercase opacity-55">
                      Admin Collision Tuning
                    </div>
                    <p className="mt-2 text-xs leading-5 opacity-60">
                      These values affect the layout solver directly and apply
                      to the public graph when you save them as defaults.
                    </p>
                  </div>

                  {GRAPH_COLLISION_SLIDERS.map((config) => (
                    <GraphSliderField
                      key={config.key}
                      config={config}
                      controls={previewGraphControls}
                      idPrefix="photo-graph-default"
                      onChange={handleGraphControlChange}
                    />
                  ))}
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <ControlButton
                    onClick={() => void handleSaveGraphDefaults()}
                    disabled={
                      adminBusy ||
                      graphControlsMatchSavedDefaults ||
                      persistenceUnavailable
                    }
                    layout="action"
                    size="sm"
                  >
                    {isSavingGraphDefaults ? "Saving..." : "Save as Default"}
                  </ControlButton>
                  <ControlButton
                    onClick={handleResetGraphControls}
                    disabled={adminBusy || graphControlsMatchSavedDefaults}
                    layout="action"
                    size="sm"
                  >
                    Reset to Saved Defaults
                  </ControlButton>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                <div className="border border-ink bg-canvas p-3">
                  <p className="text-[11px] tracking-[0.18em] uppercase opacity-55">
                    Loaded Graph
                  </p>
                  <p className="mt-2 text-2xl font-semibold">
                    {graphSource ? persistedEdgeCount : "—"}
                  </p>
                  <p className="mt-1 text-xs opacity-65">
                    {graphSource
                      ? `${graphSource === "database" ? "saved" : "snapshot"} edge(s) across ${graphNodes.length} node(s)`
                      : "Graph metadata not loaded"}
                  </p>
                </div>

                <div className="border border-ink bg-canvas p-3">
                  <p className="text-[11px] tracking-[0.18em] uppercase opacity-55">
                    Saved Model Defaults
                  </p>
                  <p className="mt-2 text-sm font-medium">
                    {savedEdgeGeneration.model}
                  </p>
                  <p className="mt-1 text-xs opacity-65">
                    {savedEdgeGeneration.neighborsPerNode} neighbors, max{" "}
                    {formatModelDistance(savedEdgeGeneration.maxDistance)}
                  </p>
                </div>

                <div className="border border-ink bg-canvas p-3">
                  <p className="text-[11px] tracking-[0.18em] uppercase opacity-55">
                    Saved Graph Defaults
                  </p>
                  <p className="mt-2 text-sm font-medium">
                    {savedGraphControls.hideConnections
                      ? "Lines hidden"
                      : "Lines shown"}
                  </p>
                  <p className="mt-1 text-xs opacity-65">
                    repel {savedGraphControls.chargeMult.toFixed(1)}x, min{" "}
                    {savedGraphControls.distMinMult.toFixed(1)}x, max{" "}
                    {savedGraphControls.distMaxMult.toFixed(1)}x
                  </p>
                  <p className="mt-1 text-xs opacity-65">
                    collision {savedGraphControls.collideStrength.toFixed(1)}x,
                    box {savedGraphControls.collideBoxScale.toFixed(2)}x, pad{" "}
                    {savedGraphControls.collidePad.toFixed(0)} px, passes{" "}
                    {savedGraphControls.collideIterations.toFixed(0)}
                  </p>
                </div>

                <div className="border border-ink bg-canvas p-3">
                  <p className="text-[11px] tracking-[0.18em] uppercase opacity-55">
                    Preview Status
                  </p>
                  <p className="mt-2 text-sm font-medium">
                    {previewStatusLabel}
                  </p>
                  <p className="mt-1 text-xs opacity-65">
                    Model preview refresh is debounced by{" "}
                    {PREVIEW_UPDATE_DEBOUNCE_MS} ms. Graph and collision
                    controls apply live.
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-hidden border border-ink bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink px-4 py-3 text-xs">
                <div>
                  <p className="font-medium">Server Preview Graph</p>
                  <p className="mt-1 opacity-65">
                    Generated from the selected model without touching the
                    persisted public snapshot until you save.
                  </p>
                </div>
                <div className="border border-ink px-3 py-1 text-[11px] tracking-[0.18em] uppercase opacity-70">
                  {previewIsUpdating
                    ? "Updating"
                    : previewMatchesSavedDefaults &&
                        graphControlsMatchSavedDefaults
                      ? "Saved Default View"
                      : "Preview Only"}
                </div>
              </div>

              <div
                ref={previewRoot}
                className="h-[min(42rem,70vh)] min-h-[22rem]"
              >
                <PhotoGraphCanvas
                  forcedDarkMode={previewDark}
                  controls={previewGraphControls}
                  graphUrl={previewGraphUrl}
                  fitToCanvas
                  showControls={false}
                  showNavigation={false}
                />
              </div>
            </div>
          </div>
        </section>

        <section id="uploads" className="mt-8 border-b border-ink pb-6">
          <h2 className="text-2xl font-semibold">Uploads</h2>
          <p className="cms-note my-3">
            PNG, JPEG or WebP. Registering adds photos to the public graph and
            recalculates connections. Keep this page open until registration
            finishes.
          </p>
          {isProcessing && (
            <Transfer
              name="Photo Graph"
              stage={
                pendingUpload?.phase === "registering"
                  ? "confirming"
                  : "uploading"
              }
              detail={statusMessage ?? undefined}
            />
          )}
          <div
            onDrop={handleDrop}
            onDragOver={(event) => event.preventDefault()}
            className="cms-drop text-center focus-within:outline-2"
          >
            <p className="text-sm">Drag and drop images here</p>
            <p className="my-2 text-xs opacity-70">or</p>
            <ControlLabel layout="action">
              Select Files
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                disabled={isProcessing || !recoveryReady}
                onChange={handleInputChange}
                className="sr-only"
              />
            </ControlLabel>
          </div>

          {recoveryError ? (
            <p role="alert" className="mt-4 text-sm text-danger">
              {recoveryError}
            </p>
          ) : recoveryReady ? (
            <div role="status" className="mt-4 space-y-2 text-sm leading-6">
              <p>
                {pendingUpload
                  ? `Recovery metadata for ${pendingUpload.uploads.length} image(s) retained in this browser. ${pendingUpload.phase === "registering" ? "Registration was started." : pendingUpload.phase === "uploading" ? "Upload was in progress when saved." : "Upload phase was not recorded."} Saved intent does not confirm publication.`
                  : "No pending upload recorded in this browser."}
              </p>
              {pendingUpload && (
                <p>
                  Retry registration after a reload or lost response. Files
                  already received will not be uploaded again. If prompted,
                  reselect the original missing files. Other tabs cannot
                  register a batch while it is being uploaded.
                </p>
              )}
              <p className="text-xs text-muted">
                Server recovery journals are not queried here.
              </p>
            </div>
          ) : (
            <p role="status" className="mt-4 text-sm">
              Reading this browser&apos;s upload recovery metadata…
            </p>
          )}

          <div className="mt-4 flex items-center justify-between text-sm">
            <p>{files.length} file(s) selected</p>
            <p>{bytesToMb(totalBytes)}</p>
          </div>

          {files.length > 0 && (
            <ul className="mt-3 max-h-56 overflow-y-auto border border-ink p-3 text-sm">
              {files.map((file, index) => (
                <li
                  key={`${file.name}-${file.size}-${file.lastModified}`}
                  className="cms-row py-1"
                >
                  <span>
                    {file.name} ({bytesToMb(file.size)})
                  </span>
                  <Action
                    tone="quiet"
                    disabled={isProcessing}
                    aria-label={`Deselect ${file.name}`}
                    onClick={() =>
                      setFiles((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
                  >
                    Deselect
                  </Action>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <ControlButton
              onClick={handleUpload}
              disabled={uploadDisabled}
              layout="action"
              size="lg"
              className="font-medium"
            >
              {isProcessing
                ? "Processing..."
                : pendingUpload
                  ? "Retry registration"
                  : "Upload + Update Graph"}
            </ControlButton>

            {files.length > 0 && (
              <ControlButton
                onClick={() => setFiles([])}
                disabled={isProcessing}
                layout="action"
              >
                Clear
              </ControlButton>
            )}

            <ControlButton
              onClick={() => setVerbosePanelOpen((current) => !current)}
              layout="action"
            >
              {verbosePanelOpen ? "Hide Verbose Panel" : "Show Verbose Panel"}
            </ControlButton>

            <ControlButton onClick={clearVerboseLogs} layout="action">
              Clear Logs
            </ControlButton>
          </div>

          {statusMessage && !isProcessing && (
            <p role="status" className="mt-4 text-sm text-ink">
              {statusMessage}
            </p>
          )}
          {errorMessage && (
            <p role="alert" className="mt-2 text-sm text-danger">
              {errorMessage}
            </p>
          )}

          {createdIds.length > 0 && (
            <p className="mt-2 text-xs opacity-70">
              Created node IDs: {createdIds.join(", ")}
            </p>
          )}
        </section>

        <section
          id="photos"
          aria-labelledby="manage-photos-heading"
          aria-busy={loadingGraphNodes}
          className="mt-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="manage-photos-heading" className="text-2xl font-semibold">
              Manage Photos
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="opacity-70">
                {graphNodes.length} total node(s)
              </span>
              <ControlButton
                onClick={() =>
                  void fetchGraphNodes({
                    syncPreviewParams: false,
                  })
                }
                disabled={adminBusy}
                layout="action"
                size="sm"
              >
                {loadingGraphNodes ? "Refreshing..." : "Refresh"}
              </ControlButton>
              <ControlButton
                onClick={() => void handleRetryR2Cleanup()}
                disabled={adminBusy || persistenceUnavailable}
                layout="action"
                size="sm"
              >
                {isCleaningR2 ? "Cleaning..." : "Retry R2 Cleanup"}
              </ControlButton>
              <ControlButton
                onClick={() => void handleCheckR2Access()}
                disabled={adminBusy || persistenceUnavailable}
                layout="action"
                size="sm"
              >
                {isCheckingR2 ? "Checking..." : "Check R2 Access"}
              </ControlButton>
            </div>
          </div>

          <p className="mt-3 text-xs leading-5 text-muted">
            {graphSource === "database"
              ? "Last loaded database graph."
              : graphSource === "static"
                ? "Static fallback, not the full live catalogue."
                : "Graph metadata has not loaded."}{" "}
            Connections below describe this snapshot, not the unsaved preview.
            Original availability and usage outside Photo Graph are not checked.
          </p>
          {graphLoadError && (
            <p role="alert" className="mt-3 text-sm text-danger">
              Graph refresh failed: {graphLoadError}{" "}
              {graphSource ? "Previous metadata is still shown. " : ""}
              Writes are disabled. Refresh to retry.
            </p>
          )}

          {r2DiagnosticMessage && (
            <p role="status" className="mt-3 text-xs">
              {r2DiagnosticMessage}
            </p>
          )}

          <div className="mt-3">
            <input
              type="text"
              aria-label="Filter photos by node ID or storage path"
              value={manageQuery}
              onChange={(event) => setManageQuery(event.target.value)}
              placeholder="Filter by node ID or storage path..."
              className="w-full border border-ink bg-transparent px-3 py-2 text-sm outline-none focus-visible:outline-2 focus-visible:outline-ink"
            />
          </div>

          <div className="mt-3 max-h-[32rem] overflow-y-auto border border-ink p-2 text-xs sm:max-h-96">
            {filteredGraphNodes.length === 0 ? (
              <p className="p-2 text-muted">
                {loadingGraphNodes
                  ? "Loading graph metadata…"
                  : graphLoadError && !graphSource
                    ? "Photo metadata is unavailable. Refresh to retry."
                    : graphNodes.length === 0
                      ? "No photos in the loaded graph."
                      : "No nodes match your filter."}
              </p>
            ) : (
              <ul className="space-y-1">
                {filteredGraphNodes.map((node) => {
                  const isDeleting = deletingNodeId === node.id;
                  const connectionIds = nodeConnectionIds(node);
                  const connectionLabel =
                    connectionIds.length === 1 ? "connection" : "connections";
                  return (
                    <li
                      key={node.id}
                      className="flex flex-col gap-2 border border-ink p-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-2">
                          {node.previewUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element -- This preview intentionally uses the Supabase render URL directly to bypass Vercel image transforms.
                            <img
                              src={node.previewUrl}
                              alt={`Node ${node.id}`}
                              width={44}
                              height={44}
                              className="size-11 object-cover"
                            />
                          ) : (
                            <div className="size-11 border border-ink" />
                          )}

                          <div className="min-w-0 font-mono text-[11px]">
                            <div>
                              <span className="font-semibold">
                                ID {node.id}
                              </span>{" "}
                              <span className="opacity-70">
                                ({connectionIds.length} {connectionLabel})
                              </span>
                            </div>
                            {node.storagePath && (
                              <p className="mt-1 font-mono text-[10px] break-all opacity-70">
                                {node.storagePath}
                              </p>
                            )}
                          </div>
                        </div>
                        <ControlButton
                          onClick={() => setReviewNode(node)}
                          disabled={
                            persistenceUnavailable ||
                            isProcessing ||
                            isSavingEdgeDefaults ||
                            loadingGraphNodes ||
                            deletingNodeId !== null
                          }
                          layout="action"
                          size="sm"
                          tone="danger"
                        >
                          {isDeleting ? "Deleting..." : "Delete"}
                        </ControlButton>
                      </div>
                      <details className="border-t border-ink">
                        <summary className="min-h-9 cursor-pointer py-2 font-medium focus-visible:outline-2 focus-visible:outline-ink">
                          Usage &amp; source for node {node.id}
                        </summary>
                        <dl className="grid gap-3 py-2 text-xs leading-5 sm:grid-cols-2">
                          <div>
                            <dt className="font-medium">Source reference</dt>
                            <dd className="text-muted">
                              {node.storagePath
                                ? node.storageProvider === "r2"
                                  ? "R2 original"
                                  : "Supabase original (legacy provider default)"
                                : node.url
                                  ? "External URL"
                                  : "No source recorded"}
                            </dd>
                            {!node.storagePath && node.url && (
                              <dd className="font-mono break-all text-muted">
                                {node.url}
                              </dd>
                            )}
                          </div>
                          <div>
                            <dt className="font-medium">Graph visibility</dt>
                            <dd className="text-muted">
                              {graphSource === "database"
                                ? "Included in the public database graph."
                                : "Included in the static fallback; live catalogue membership unconfirmed."}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-medium">Graph relationships</dt>
                            <dd className="break-words text-muted">
                              {connectionIds.length
                                ? `${connectionIds.length} ${connectionLabel} · node IDs ${connectionIds.join(", ")}`
                                : "No connections in this snapshot."}
                              <div className="mt-2 flex flex-wrap gap-2">
                                {connectionIds.map((id) => {
                                  const neighbor = nodesById.get(id);
                                  return neighbor?.previewUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element -- Worker thumbnails are already transformed.
                                    <img
                                      key={id}
                                      src={neighbor.previewUrl}
                                      alt={`Connected photo ${id}`}
                                      loading="lazy"
                                      width={64}
                                      height={64}
                                      className="size-16 object-cover"
                                    />
                                  ) : null;
                                })}
                              </div>
                            </dd>
                          </div>
                          <div>
                            <dt className="font-medium">Processing metadata</dt>
                            <dd className="text-muted">
                              {node.feature
                                ? "Mean colour recorded."
                                : "Mean colour not recorded."}{" "}
                              {node.feature?.colorV1
                                ? `Oklab v${node.feature.colorV1.version} recorded.`
                                : "Oklab v1 not recorded."}
                            </dd>
                            <dd className="text-muted">
                              {node.dimensions
                                ? `${node.dimensions.width} × ${node.dimensions.height} px`
                                : "Dimensions not recorded."}
                            </dd>
                          </div>
                        </dl>
                      </details>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section className="mt-6 border border-ink p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Verbose Activity</h2>
            <p className="text-xs opacity-70">
              {verboseLogs.length} log entries
            </p>
          </div>

          {verbosePanelOpen ? (
            <div className="mt-3 max-h-64 overflow-y-auto border border-ink bg-surface p-3 text-xs">
              {verboseLogs.length === 0 ? (
                <p className="opacity-70">No activity yet.</p>
              ) : (
                <ul className="space-y-1">
                  {verboseLogs.map((entry) => (
                    <li key={entry.id} className="font-mono leading-relaxed">
                      <span className="opacity-70">
                        [{formatLogTimestamp(entry.createdAt)}]
                      </span>{" "}
                      <span
                        className={
                          entry.level === "error"
                            ? "text-danger"
                            : entry.level === "warn"
                              ? "text-warning"
                              : entry.level === "success"
                                ? "text-success"
                                : "text-ink"
                        }
                      >
                        {entry.level.toUpperCase()}
                      </span>{" "}
                      {entry.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs opacity-70">Panel hidden.</p>
          )}
        </section>
        {reviewNode && (
          <Review
            title={`Delete photo ${reviewNode.id}?`}
            confirm="Delete photo"
            destructive
            busy={deletingNodeId !== null}
            onCancel={() => setReviewNode(null)}
            onConfirm={() => void handleDeleteNode(reviewNode)}
          >
            <p>
              This removes the public photo and its graph connections. Original
              file cleanup may finish later. You cannot undo this here.
            </p>
            <p className="cms-note">
              Connected photos:{" "}
              {nodeConnectionIds(reviewNode).join(", ") || "None"}. These photos
              will be kept.
            </p>
          </Review>
        )}
      </main>
    </Workspace>
  );
}
