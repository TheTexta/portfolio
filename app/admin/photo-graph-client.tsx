"use client";

import {
  ChangeEvent,
  type CSSProperties,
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
import { ControlLabel } from "@/app/components/ui/control";
import {
  Action,
  Field,
  GalleryFilters,
  Review,
  Select,
  Transfer,
} from "@/lib/shared-cms/react";
import AdminWorkspace from "./admin-workspace";
import PhotoGraphMedia from "./photo-graph-media";
import {
  PhotoGraphAdminDialog,
  PhotoGraphAdminPhotoDetail,
  PhotoGraphGallery,
} from "./photo-graph-admin-media";
import "./photo-graph-admin.css";
import type {
  AdminPhotoGraphNode,
  AdminPhotoGraphResponse,
  DeletePhotoGraphResponse,
  SaveEdgeDefaultsResponse,
  SaveGraphDefaultsResponse,
} from "@/lib/photo-graph/admin-types";
import { extractPhotoGraphColorFeatureV1 } from "@/lib/photo-graph/color-features";
import {
  compareNodeIds,
  countGraphEdges,
} from "@/lib/photo-graph/edge-generation";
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
  previousDefaults?: {
    config: PhotoGraphEdgeGenerationConfig;
    controls: PhotoGraphRuntimeControls;
  };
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
  fleetMedia = false,
  writeUpMedia = false,
}: {
  operator?: boolean;
  fleetMedia?: boolean;
  writeUpMedia?: boolean;
}) {
  const [reviewNode, setReviewNode] = useState<AdminPhotoGraphNode | null>(
    null,
  );
  const [activeSection, setActiveSection] = useState("graph");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [enlargedPreview, setEnlargedPreview] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const syncSection = () => {
      const section = window.location.hash.slice(1);
      setActiveSection(
        section === "uploads" || section === "photos" || section === "media"
          ? section
          : "graph",
      );
    };
    syncSection();
    window.addEventListener("hashchange", syncSection);
    window.addEventListener("popstate", syncSection);
    return () => {
      window.removeEventListener("hashchange", syncSection);
      window.removeEventListener("popstate", syncSection);
    };
  }, []);
  const navigateTo = (section: "graph" | "uploads" | "photos" | "media") => {
    if (isManagingMedia) return;
    setActiveSection(section);
    if (window.location.hash !== `#${section}`)
      window.history.pushState(null, "", `#${section}`);
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const router = useRouter();
  const previewRoot = useRef<HTMLDivElement>(null);
  const [previewDark, setPreviewDark] = useState<boolean>();
  useEffect(() => {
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
  const graphActionPending = useRef(false);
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
  const [isManagingMedia, setIsManagingMedia] = useState(false);
  const [isCheckingR2, setIsCheckingR2] = useState(false);
  const [r2DiagnosticMessage, setR2DiagnosticMessage] = useState<string | null>(
    null,
  );
  const [manageQuery, setManageQuery] = useState("");
  const [photoFilter, setPhotoFilter] = useState("all");
  const [verbosePanelOpen, setVerbosePanelOpen] = useState(false);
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

    if (!query && photoFilter === "all") {
      return sortedNodes;
    }

    return sortedNodes.filter((node) => {
      if (photoFilter === "missing" && node.dimensions) return false;
      if (photoFilter === "isolated" && nodeConnectionIds(node).length)
        return false;
      return (
        node.id.toLowerCase().includes(query) ||
        (node.storagePath ?? "").toLowerCase().includes(query)
      );
    });
  }, [graphNodes, manageQuery, photoFilter]);

  const persistedEdgeCount = useMemo(
    () => countGraphEdges(graphNodes),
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

  const appliedConfig = previewMatchesSavedDefaults
    ? previewConfig
    : debouncedPreviewConfig;
  const previewIsUpdating = !areEdgeConfigsEqual(previewConfig, appliedConfig);

  const previewGraphUrl = useMemo(
    () => buildPreviewGraphUrl(appliedConfig, previewRevision),
    [appliedConfig, previewRevision],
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

  const graphRequest = useRef<AbortController | null>(null);
  const fetchGraphNodes = useCallback(
    async ({
      silent = false,
      previousDefaults,
    }: FetchGraphNodesOptions = {}) => {
      if (!silent) {
        setStatusWithLog("Loading graph nodes for admin panel...");
      }

      graphRequest.current?.abort();
      const request = new AbortController();
      graphRequest.current = request;
      setLoadingGraphNodes(true);

      try {
        const response = await fetch("/api/admin/photo-graph/graph", {
          method: "GET",
          cache: "no-store",
          signal: request.signal,
        });

        const body = await parseJsonOrThrow<AdminPhotoGraphResponse>(response);
        if (request.signal.aborted) return;

        if (!response.ok || !Array.isArray(body.nodes)) {
          throw new Error(body.error ?? "Failed to load graph metadata.");
        }

        setGraphNodes(body.nodes);
        setGraphSource(body.source);
        setWritesEnabled(body.writesEnabled);
        setGraphLoadError(null);
        setSavedEdgeGeneration(body.defaultEdgeGeneration);
        setSavedGraphControls(body.defaultGraphControls);

        if (previousDefaults) {
          setPreviewConfig((current) =>
            areEdgeConfigsEqual(current, previousDefaults.config)
              ? body.defaultEdgeGeneration
              : current,
          );
          setPreviewGraphControls((current) =>
            areGraphControlsEqual(current, previousDefaults.controls)
              ? body.defaultGraphControls
              : current,
          );
        }

        setPreviewRevision((current) => current + 1);
        appendVerboseLog(
          `Admin panel refreshed (${body.nodes.length} node(s), ${countGraphEdges(body.nodes)} persisted edge(s), source: ${body.source}).`,
          "success",
        );
        if (!body.writesEnabled) {
          appendVerboseLog(
            "Supabase photo graph persistence is unavailable. Admin preview stays live, but save, upload, and delete actions are disabled.",
            "warn",
          );
        }
      } catch (error) {
        if (request.signal.aborted) return;
        const message =
          error instanceof Error
            ? error.message
            : "Failed to load graph nodes.";
        setGraphLoadError(message);
        setWritesEnabled(false);
        appendVerboseLog(`Admin panel refresh failed: ${message}`, "error");
      } finally {
        if (!request.signal.aborted) {
          graphRequest.current = null;
          if (!silent) setStatusMessage(null);
          setLoadingGraphNodes(false);
        }
      }
    },
    [appendVerboseLog, setStatusWithLog],
  );

  useEffect(() => {
    void fetchGraphNodes({
      silent: true,
      previousDefaults: {
        config: DEFAULT_SPARSE_EDGE_GENERATION_CONFIG,
        controls: DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
      },
    });
    return () => graphRequest.current?.abort();
  }, [fetchGraphNodes]);

  const refreshGraph = () =>
    fetchGraphNodes({
      previousDefaults: {
        config: savedEdgeGeneration,
        controls: savedGraphControls,
      },
    });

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
    [isProcessing, recoveryReady, setFiles],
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
      // A newer local preview may already exist when the save returns.
      setPreviewConfig((current) =>
        current === previewConfig ? body.config : current,
      );
      await fetchGraphNodes({ silent: true });

      setStatusWithLog(
        `Saved ${body.config.model} defaults (${body.edgeCount} persisted edges, ${body.config.neighborsPerNode} neighbors, max distance ${formatModelDistance(body.config.maxDistance)}).`,
        "success",
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Saving model defaults failed unexpectedly.";
      setStatusMessage(null);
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
      setPreviewGraphControls((current) =>
        current === previewGraphControls ? body.controls : current,
      );
      setStatusWithLog(
        `Saved graph defaults (lines ${body.controls.hideConnections ? "hidden" : "shown"}, repel ${body.controls.chargeMult.toFixed(1)}x, collision ${body.controls.collideStrength.toFixed(1)}x).`,
        "success",
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Saving graph defaults failed unexpectedly.";
      setStatusMessage(null);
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
        setSelectedNodeId(null);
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
        setStatusMessage(null);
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
      loadingGraphNodes ||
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
    loadingGraphNodes ||
    !recoveryReady ||
    isProcessing ||
    isSavingGraphDefaults ||
    isSavingEdgeDefaults ||
    isManagingMedia ||
    isCheckingR2 ||
    persistenceUnavailable;
  const graphBusy =
    isProcessing ||
    isSavingGraphDefaults ||
    isSavingEdgeDefaults ||
    loadingGraphNodes ||
    isCheckingR2 ||
    deletingNodeId !== null;
  const adminBusy = graphBusy || isManagingMedia;
  const announcedInPhotos =
    activeSection === "photos" && statusMessage === r2DiagnosticMessage;

  // Two commands can be activated before React commits the disabled state.
  async function runGraphAction(action: () => Promise<void>) {
    if (adminBusy || graphActionPending.current) return;
    graphActionPending.current = true;
    try {
      await action();
    } finally {
      graphActionPending.current = false;
    }
  }

  return (
    <AdminWorkspace
      navigation={
        <>
          {(["graph", "uploads", "photos", "media"] as const).map((section) => (
            <a
              key={section}
              href={`#${section}`}
              aria-current={activeSection === section ? "page" : undefined}
              onClick={(event) => {
                event.preventDefault();
                navigateTo(section);
              }}
            >
              {section === "graph" ? (
                "Graph preview"
              ) : section === "uploads" && pendingUpload ? (
                <>
                  <span className="max-[22rem]:sr-only">Uploads ·&nbsp;</span>
                  Recovery
                </>
              ) : section === "uploads" ? (
                "Uploads"
              ) : section === "photos" ? (
                "Photos"
              ) : (
                "Media"
              )}
            </a>
          ))}
        </>
      }
      account={
        <>
          {writeUpMedia && <a href="/admin/write-up-media">Write-up media</a>}
          {fleetMedia && <a href="/admin/media">Fleet media</a>}
          <button
            type="button"
            onClick={handleLogout}
            disabled={isSigningOut || adminBusy}
          >
            {isSigningOut ? "Signing out..." : "Log Out"}
          </button>
        </>
      }
    >
      <main className="cms-body pg-admin">
        <h1 className="sr-only" ref={heading} tabIndex={-1}>
          {activeSection === "uploads"
            ? "Uploads"
            : activeSection === "photos"
              ? "Manage photos"
              : activeSection === "media"
                ? "Media"
                : "Photo Graph"}
        </h1>
        <div className="pg-tools">
          {operator ? (
            <a
              href="/admin/operations"
              className="cms-link"
              target="_blank"
              rel="noopener noreferrer"
            >
              Operations
            </a>
          ) : (
            <span />
          )}
          {activeSection === "uploads" ? (
            <a
              href="#photos"
              className="cms-link"
              onClick={(event) => {
                event.preventDefault();
                navigateTo("photos");
              }}
            >
              Manage photos
            </a>
          ) : (
            <Action tone="primary" onClick={() => navigateTo("uploads")}>
              Add photos
            </Action>
          )}
        </div>
        {statusMessage && !isProcessing && (
          <p
            role={announcedInPhotos ? undefined : "status"}
            className="pg-message"
          >
            {statusMessage}
          </p>
        )}
        {errorMessage && (
          <p role="alert" className="pg-message text-danger">
            {errorMessage}
          </p>
        )}
        {persistenceUnavailable && !loadingGraphNodes && (
          <div role="alert" className="pg-message">
            <p>
              {graphLoadError
                ? `Graph refresh failed: ${graphLoadError} ${graphSource ? "Previous metadata is still shown. " : ""}Writes are disabled. Refresh to retry.`
                : "Database unavailable. Preview works; saving defaults, uploads and deletion are disabled. Refresh to retry."}
            </p>
            <button
              type="button"
              className="cms-link"
              disabled={adminBusy}
              onClick={() => void runGraphAction(refreshGraph)}
            >
              {loadingGraphNodes ? "Refreshing..." : "Refresh graph"}
            </button>
          </div>
        )}
        <section
          id="graph"
          aria-label="Graph preview"
          hidden={activeSection !== "graph"}
        >
          <div className="pg-graph-layout">
            <div className="pg-preview">
              <div className="pg-section-label">
                <h2 className="sr-only">Graph preview</h2>
                <span className="pg-caption">
                  {graphSource
                    ? `${graphNodes.length} photos`
                    : loadingGraphNodes
                      ? "Loading…"
                      : "Unavailable"}
                </span>
              </div>
              <div ref={previewRoot} className="pg-preview-canvas">
                <PhotoGraphCanvas
                  forcedDarkMode={previewDark}
                  controls={previewGraphControls}
                  graphUrl={previewGraphUrl}
                  fitToCanvas
                  showControls={false}
                  showNavigation={false}
                />
              </div>
              <div className="pg-preview-footer">
                <p className="pg-caption" role="status">
                  {previewIsUpdating
                    ? "Updating preview…"
                    : previewMatchesSavedDefaults &&
                        graphControlsMatchSavedDefaults
                      ? "Saved default view"
                      : "Unsaved preview"}
                </p>
                <button
                  type="button"
                  className="cms-link"
                  onClick={() => setEnlargedPreview(true)}
                >
                  Enlarge
                </button>
              </div>
            </div>
            <div className="pg-controls">
              <div className="pg-model">
                <div className="pg-section-label">
                  <h2>Similarity model</h2>
                  <span className="pg-caption pg-source">
                    {graphSource ??
                      (loadingGraphNodes ? "Loading" : "Unavailable")}
                  </span>
                </div>
                <div className="pg-model-fields">
                  <Field id="photo-graph-model" label="Color model">
                    {(binding) => (
                      <Select
                        {...binding}
                        value={previewConfig.model}
                        onChange={(event) =>
                          handleModelChange(
                            event.target.value as PhotoGraphSimilarityModelId,
                          )
                        }
                      >
                        {PHOTO_GRAPH_SIMILARITY_MODELS.map((model) => (
                          <option key={model.id} value={model.id}>
                            {model.label}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>

                  <div className="pg-range-field">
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
                      style={
                        {
                          "--pg-range-progress": `${((Math.min(12, previewConfig.neighborsPerNode) - 1) / 11) * 100}%`,
                        } as CSSProperties
                      }
                      onChange={(event) =>
                        handleNeighborsChange(Number(event.target.value))
                      }
                      className="range-sm h-2 w-full border-none bg-surface accent-ink"
                    />
                  </div>

                  <div className="pg-range-field">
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
                      style={
                        {
                          "--pg-range-progress": `${(previewConfig.maxDistance / (PHOTO_GRAPH_SIMILARITY_MODELS.find((model) => model.id === previewConfig.model)?.maxDistanceLimit ?? 1)) * 100}%`,
                        } as CSSProperties
                      }
                      onChange={(event) =>
                        handleMaxDistanceChange(Number(event.target.value))
                      }
                      className="range-sm h-2 w-full border-none bg-surface accent-ink"
                    />
                  </div>
                </div>
                <p className="pg-note">
                  Preview changes here before saving them to the public graph.
                </p>
                <div className="pg-actions">
                  <Action
                    tone="primary"
                    onClick={() => void runGraphAction(handleSaveEdgeDefaults)}
                    loading={isSavingEdgeDefaults}
                    loadingLabel="Saving..."
                    disabled={
                      adminBusy ||
                      previewMatchesSavedDefaults ||
                      persistenceUnavailable
                    }
                  >
                    Save as Default
                  </Action>
                  <Action
                    onClick={handleResetPreview}
                    disabled={adminBusy || previewMatchesSavedDefaults}
                  >
                    Reset
                  </Action>
                </div>
              </div>

              <details className="pg-defaults">
                <summary>
                  <span>Graph defaults</span>
                  <span className="pg-caption">Layout &amp; collision</span>
                </summary>
                <p className="pg-note">
                  Sets the public graph&apos;s initial controls. Visitors can
                  adjust them locally; collision tuning is admin-only.
                </p>

                <div className="mt-5 space-y-4">
                  <div className="space-y-4">
                    <div className="admin-label">Public Runtime Controls</div>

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
                    <div className="admin-label">Admin Collision Tuning</div>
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

                <div className="pg-actions">
                  <Action
                    tone="primary"
                    onClick={() => void runGraphAction(handleSaveGraphDefaults)}
                    loading={isSavingGraphDefaults}
                    loadingLabel="Saving..."
                    disabled={
                      adminBusy ||
                      graphControlsMatchSavedDefaults ||
                      persistenceUnavailable
                    }
                  >
                    Save as Default
                  </Action>
                  <Action
                    onClick={handleResetGraphControls}
                    disabled={adminBusy || graphControlsMatchSavedDefaults}
                  >
                    Reset
                  </Action>
                </div>
                <div className="pg-saved-defaults">
                  <div className="p-3">
                    <p className="admin-label">Loaded Graph</p>
                    <p className="mt-2 text-2xl font-semibold">
                      {graphSource ? persistedEdgeCount : "—"}
                    </p>
                    <p className="mt-1 text-xs opacity-65">
                      {graphSource
                        ? `${graphSource === "database" ? "saved" : "snapshot"} edge(s) across ${graphNodes.length} node(s)`
                        : "Graph metadata not loaded"}
                    </p>
                  </div>

                  <div className="p-3">
                    <p className="admin-label">Saved Model Defaults</p>
                    <p className="mt-2 text-sm font-medium">
                      {savedEdgeGeneration.model}
                    </p>
                    <p className="mt-1 text-xs opacity-65">
                      {savedEdgeGeneration.neighborsPerNode} neighbors, max{" "}
                      {formatModelDistance(savedEdgeGeneration.maxDistance)}
                    </p>
                  </div>

                  <div className="p-3">
                    <p className="admin-label">Saved Graph Defaults</p>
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
                      collision {savedGraphControls.collideStrength.toFixed(1)}
                      x, box {savedGraphControls.collideBoxScale.toFixed(2)}x,
                      pad {savedGraphControls.collidePad.toFixed(0)} px, passes{" "}
                      {savedGraphControls.collideIterations.toFixed(0)}
                    </p>
                  </div>

                  <div className="p-3">
                    <p className="admin-label">Preview Status</p>
                    <p className="mt-2 text-sm font-medium">
                      {previewStatusLabel}
                    </p>
                  </div>
                </div>
              </details>
            </div>
          </div>
          <div className="pg-photo-strip-heading pg-section-label">
            <h2>Photos</h2>
            <a
              href="#photos"
              className="cms-link"
              onClick={(event) => {
                event.preventDefault();
                navigateTo("photos");
              }}
            >
              Manage photos
            </a>
          </div>
          {graphNodes.length > 0 ? (
            <PhotoGraphGallery
              label="Photo Graph preview photographs"
              strip
              nodes={graphNodes.slice(0, 6)}
              onOpen={(id) => {
                navigateTo("photos");
                setSelectedNodeId(id);
              }}
            />
          ) : (
            <p className="pg-note">
              {loadingGraphNodes
                ? "Loading photos…"
                : graphLoadError
                  ? "Photo metadata is unavailable. Refresh to retry."
                  : "No photos in the loaded graph."}
            </p>
          )}
        </section>

        <section
          id="uploads"
          aria-label="Uploads"
          className="pg-uploads"
          hidden={activeSection !== "uploads"}
        >
          <p>
            Choose PNG, JPEG or WebP images. Registering adds them to the public
            graph and recalculates connections.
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
            className="cms-drop pg-drop"
          >
            <p>Drag photos here or choose them from your device.</p>
            <ControlLabel
              layout="action"
              className="cms-action"
              aria-disabled={isProcessing || !recoveryReady}
            >
              Choose files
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
            <div role="status" className="pg-recovery">
              <p>
                {pendingUpload
                  ? `Recovery metadata for ${pendingUpload.uploads.length} image(s) retained in this browser. ${pendingUpload.phase === "registering" ? "Registration was started." : pendingUpload.phase === "uploading" ? "Upload was in progress when saved." : "Upload phase was not recorded."} Saved intent does not confirm publication.`
                  : "No pending upload on this device."}
              </p>
              {pendingUpload && (
                <p>
                  Retry registration after a reload or lost response. Files
                  already received will not be uploaded again. If prompted,
                  reselect the original missing files. Other tabs cannot
                  register a batch while it is being uploaded.
                </p>
              )}
              {pendingUpload && (
                <p className="pg-note">
                  Server recovery journals are not queried here.
                </p>
              )}
            </div>
          ) : (
            <p role="status" className="mt-4 text-sm">
              Reading this browser&apos;s upload recovery metadata…
            </p>
          )}

          {(files.length > 0 || pendingUpload) && (
            <div className="pg-upload-selection">
              <p className="pg-note">
                Keep this page open until registration finishes.
              </p>
              <div className="cms-row">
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
                <Action
                  tone="primary"
                  onClick={handleUpload}
                  disabled={uploadDisabled}
                >
                  {isProcessing
                    ? "Processing..."
                    : pendingUpload
                      ? "Retry registration"
                      : "Upload + Update Graph"}
                </Action>

                {files.length > 0 && (
                  <Action onClick={() => setFiles([])} disabled={isProcessing}>
                    Clear
                  </Action>
                )}
              </div>
            </div>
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
          className="pg-photos"
          hidden={activeSection !== "photos"}
        >
          <h2 id="manage-photos-heading" className="sr-only">
            Manage Photos
          </h2>
          <GalleryFilters>
            <input
              id="graph-photo-search"
              type="search"
              value={manageQuery}
              onChange={(event) => setManageQuery(event.target.value)}
              placeholder="Node ID or storage path"
            />
            <select
              id="graph-photo-filter"
              value={photoFilter}
              onChange={(event) => setPhotoFilter(event.target.value)}
            >
              <option value="all">All photographs</option>
              <option value="missing">Dimensions missing</option>
              <option value="isolated">No connections</option>
            </select>
          </GalleryFilters>
          <div className="cms-gallery-summary">
            <p role="status">
              {filteredGraphNodes.length !== graphNodes.length &&
                `${filteredGraphNodes.length} of `}
              {graphNodes.length}{" "}
              {graphNodes.length === 1 ? "photograph" : "photographs"}
            </p>
            {(manageQuery || photoFilter !== "all") && (
              <Action
                onClick={() => {
                  setManageQuery("");
                  setPhotoFilter("all");
                }}
              >
                Clear filters
              </Action>
            )}
          </div>

          <div className="pg-photo-library">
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
              <PhotoGraphGallery
                label="Photograph thumbnails"
                nodes={filteredGraphNodes}
                onOpen={setSelectedNodeId}
              />
            )}
          </div>
          <div className="pg-photo-maintenance">
            <p className="pg-note">
              {graphSource === "database"
                ? "Last loaded database graph."
                : graphSource === "static"
                  ? "Static fallback, not the full live catalogue."
                  : "Graph metadata has not loaded."}{" "}
              Connections reflect this snapshot, not the unsaved preview.
              Original availability and usage outside Photo Graph are not
              checked.
            </p>
            <div className="pg-actions">
              <Action
                onClick={() => void runGraphAction(refreshGraph)}
                disabled={adminBusy}
                loading={loadingGraphNodes}
                loadingLabel="Refreshing..."
              >
                Refresh
              </Action>
              <Action
                onClick={() => navigateTo("media")}
                disabled={adminBusy || persistenceUnavailable}
              >
                Review R2 Cleanup
              </Action>
              <Action
                onClick={() => void runGraphAction(handleCheckR2Access)}
                disabled={adminBusy || persistenceUnavailable}
                loading={isCheckingR2}
                loadingLabel="Checking..."
              >
                Check R2 Access
              </Action>
            </div>
            {r2DiagnosticMessage && (
              <p role="status" className="pg-note">
                {r2DiagnosticMessage}
              </p>
            )}
          </div>
        </section>

        {activeSection === "media" && (
          <PhotoGraphMedia
            nodes={graphNodes}
            graphSource={graphSource}
            blocked={graphBusy || persistenceUnavailable}
            recoveryPending={!recoveryReady || pendingUpload !== null}
            onBusyChange={setIsManagingMedia}
            onInspectPhoto={(id) => {
              navigateTo("photos");
              setSelectedNodeId(id);
            }}
          />
        )}

        <section
          className="pg-activity"
          hidden={
            activeSection !== "uploads" ||
            (!files.length && !pendingUpload && !errorMessage && !statusMessage)
          }
        >
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              className="cms-link"
              aria-expanded={verbosePanelOpen}
              aria-controls="photo-graph-activity"
              onClick={() => setVerbosePanelOpen((current) => !current)}
            >
              {verbosePanelOpen ? "Hide activity" : "Show activity"}
            </button>
            <p className="text-xs opacity-70">
              {verboseLogs.length} log entries
            </p>
          </div>

          <div
            id="photo-graph-activity"
            hidden={!verbosePanelOpen}
            className="pg-activity-log"
          >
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
            <button
              type="button"
              className="cms-link"
              onClick={clearVerboseLogs}
            >
              Clear logs
            </button>
          </div>
        </section>
        {selectedNodeId && nodesById.has(selectedNodeId) && (
          <PhotoGraphAdminPhotoDetail
            node={nodesById.get(selectedNodeId)!}
            graphSource={graphSource}
            nodesById={nodesById}
            connectionIds={nodeConnectionIds(nodesById.get(selectedNodeId)!)}
            onClose={() => setSelectedNodeId(null)}
            onDelete={() => setReviewNode(nodesById.get(selectedNodeId)!)}
            deleteDisabled={persistenceUnavailable || adminBusy}
            error={errorMessage}
          />
        )}
        {enlargedPreview && (
          <PhotoGraphAdminDialog
            title="Photo Graph"
            wide
            onClose={() => setEnlargedPreview(false)}
          >
            <div className="pg-enlarged-canvas">
              <PhotoGraphCanvas
                forcedDarkMode={previewDark}
                controls={previewGraphControls}
                graphUrl={previewGraphUrl}
                fitToCanvas
                showControls={false}
                showNavigation={false}
              />
            </div>
            <p className="pg-note">{previewStatusLabel}</p>
          </PhotoGraphAdminDialog>
        )}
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
    </AdminWorkspace>
  );
}
