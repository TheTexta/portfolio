"use client";

import { type RefObject, useCallback, useEffect, useRef } from "react";

import {
  getPhotoGraphLinkValue,
  normalizePhotoGraphAspectRatio,
  sizePhotoGraphNode,
} from "@/lib/photo-graph/force-graph";
import {
  buildOptimizedImageCandidates,
  computeTargetImageWidth,
  shouldUpgradeWidth,
} from "@/app/components/projects/photo-graph/imageOptimizer";

import {
  GRAPH_CONFIG,
  PHOTO_GRAPH_INSPECT_PREVIEW_QUALITY,
  PHOTO_GRAPH_INSPECT_PREVIEW_WIDTH,
} from "./config";
import { createPhotoGraphImageQueue } from "./image-request-queue";
import type {
  GraphTransform,
  PhotoGraphInstance,
  PhotoGraphLink,
  PhotoGraphNode,
} from "./types";
import { getCurrentDevicePixelRatio, isAbortError, loadImage } from "./utils";
import type { PhotoGraphViewSnapshot } from "./view-state";
import type { InspectFrame } from "./inspect-view";

type UsePhotoGraphImagesArgs = {
  activeDarkMode: boolean;
  dimensions: { width: number; height: number };
  fgRef: RefObject<PhotoGraphInstance | undefined>;
  hideConnections: boolean;
  hovered: PhotoGraphNode | null;
  nodes: PhotoGraphNode[];
  onNodeMutation: (resortNodes?: boolean) => void;
  initialView?: PhotoGraphViewSnapshot | null;
};

type InFlightImageRequest = {
  controller: AbortController;
  width: number;
};

export function usePhotoGraphImages({
  activeDarkMode,
  dimensions,
  fgRef,
  hideConnections,
  hovered,
  nodes,
  onNodeMutation,
  initialView,
}: UsePhotoGraphImagesArgs) {
  const errorLogRef = useRef<Set<string>>(new Set());
  const inFlightRef = useRef<Map<string, InFlightImageRequest>>(new Map());
  const initialViewAppliedRef = useRef(false);
  const initialPhaseRef = useRef<"waiting" | "loading" | "ready">("waiting");
  const imageQueueRef = useRef<ReturnType<
    typeof createPhotoGraphImageQueue
  > | null>(null);
  const dimensionsRef = useRef(dimensions);
  const inspection = useRef<{
    frame: InspectFrame;
    x: number;
    y: number;
    id: string;
    invalidate: () => void;
  } | null>(null);
  const hoverRef = useRef<PhotoGraphNode | null>(null);
  // Keep just the latest eager preview. Moving across the archive shouldn't
  // permanently promote every node's resident thumbnail to 1280px.
  const hoverPreview = useRef<{
    node: PhotoGraphNode;
    image: HTMLImageElement;
  } | null>(null);
  const transformRef = useRef<GraphTransform>({
    k: GRAPH_CONFIG.initialZoom,
    x: 0,
    y: 0,
  });

  const getNodeTargetWidth = useCallback(
    (node: PhotoGraphNode) =>
      node === hoverRef.current
        ? PHOTO_GRAPH_INSPECT_PREVIEW_WIDTH
        : computeTargetImageWidth(
            node,
            inspection.current?.frame.scale ?? transformRef.current.k,
            getCurrentDevicePixelRatio(),
          ),
    [],
  );

  const getInitialNodeTargetWidth = useCallback(
    (node: PhotoGraphNode) =>
      Math.min(getNodeTargetWidth(node), GRAPH_CONFIG.initialImageMaxWidth),
    [getNodeTargetWidth],
  );

  const logNodeImageError = useCallback(
    (node: PhotoGraphNode, error: unknown) => {
      if (errorLogRef.current.has(node.id)) {
        return;
      }

      errorLogRef.current.add(node.id);
      console.error(`Failed to load image for node ${node.id}`, error);
    },
    [],
  );

  const applyLoadedImage = useCallback(
    (node: PhotoGraphNode, image: HTMLImageElement, loadedWidth: number) => {
      if (!shouldUpgradeWidth(node.loadedWidth, loadedWidth)) {
        return;
      }

      let resortNodes = false;
      if (!node.hasKnownAspectRatio) {
        const width = image.naturalWidth || image.width;
        const height = image.naturalHeight || image.height;

        if (width && height) {
          node.aspectRatio = normalizePhotoGraphAspectRatio(width / height);
          sizePhotoGraphNode(node);
          node.hasKnownAspectRatio = true;
          resortNodes = true;
        }
      }

      node.image = image;
      node.loadedWidth = loadedWidth;
      onNodeMutation(resortNodes);
      inspection.current?.invalidate();
    },
    [onNodeMutation],
  );

  const loadNodeImage = useCallback(
    async (node: PhotoGraphNode, targetWidth: number) => {
      if (!shouldUpgradeWidth(node.loadedWidth, targetWidth)) {
        return;
      }

      const currentRequest = inFlightRef.current.get(node.id);
      if (currentRequest) {
        if (currentRequest.width >= targetWidth) {
          return;
        }

        currentRequest.controller.abort();
      }

      const preview =
        node === hoverRef.current &&
        targetWidth === PHOTO_GRAPH_INSPECT_PREVIEW_WIDTH;
      if (preview && hoverPreview.current?.node === node) return;
      const candidateUrls = buildOptimizedImageCandidates(
        node.storagePath,
        node.sourceUrl,
        targetWidth,
        preview ? PHOTO_GRAPH_INSPECT_PREVIEW_QUALITY : undefined,
        node.storageProvider,
      );
      if (candidateUrls.length === 0) {
        logNodeImageError(
          node,
          new Error(`Missing image URL for photo graph node ${node.id}.`),
        );
        return;
      }

      const controller = new AbortController();
      inFlightRef.current.set(node.id, {
        controller,
        width: targetWidth,
      });

      try {
        let image: HTMLImageElement | null = null;
        let lastError: unknown = null;

        for (const candidateUrl of preview
          ? candidateUrls.slice(0, 1)
          : candidateUrls) {
          try {
            image = await loadImage(candidateUrl, controller.signal);
            break;
          } catch (error) {
            if (isAbortError(error)) {
              throw error;
            }

            lastError = error;
          }
        }

        if (controller.signal.aborted) {
          return;
        }

        if (!image) {
          throw (
            lastError ?? new Error(`Failed to load image for node ${node.id}.`)
          );
        }

        const activeRequest = inFlightRef.current.get(node.id);
        if (!activeRequest || activeRequest.controller !== controller) {
          return;
        }

        if (preview) {
          if (hoverRef.current === node) hoverPreview.current = { node, image };
        } else {
          applyLoadedImage(node, image, targetWidth);
        }
      } catch (error) {
        if (!isAbortError(error)) {
          logNodeImageError(node, error);
        }
      } finally {
        const activeRequest = inFlightRef.current.get(node.id);
        if (activeRequest?.controller === controller) {
          inFlightRef.current.delete(node.id);
        }
      }
    },
    [applyLoadedImage, logNodeImageError],
  );

  const isNodeVisible = useCallback(
    (node: PhotoGraphNode) => {
      const graph = fgRef.current;
      const view = inspection.current;
      // The selected image is already loaded by the inspector itself.
      if (view?.id === node.id) return false;
      const dimensions = view?.frame ?? dimensionsRef.current;
      if (!graph || !dimensions.width || !dimensions.height) {
        return true;
      }

      const scale = view?.frame.scale ?? transformRef.current.k;
      const { x, y } = view
        ? {
            x: view.frame.x + ((node.x ?? 0) - view.x) * scale,
            y: view.frame.y + ((node.y ?? 0) - view.y) * scale,
          }
        : graph.graph2ScreenCoords(node.x ?? 0, node.y ?? 0);
      const bufferX = dimensions.width * GRAPH_CONFIG.viewportBufferRatio;
      const bufferY = dimensions.height * GRAPH_CONFIG.viewportBufferRatio;
      const halfWidth = (node.w * scale) / 2;
      const halfHeight = (node.h * scale) / 2;

      return (
        x + halfWidth >= -bufferX &&
        x - halfWidth <= dimensions.width + bufferX &&
        y + halfHeight >= -bufferY &&
        y - halfHeight <= dimensions.height + bufferY
      );
    },
    [fgRef],
  );

  const loadQueuedImage = useCallback(
    async (node: PhotoGraphNode, requestedWidth: number) => {
      const queue = imageQueueRef.current;
      if (!queue) return;
      const upgrading = initialPhaseRef.current === "ready";
      if (upgrading && !isNodeVisible(node)) return;
      const targetWidth = upgrading ? getNodeTargetWidth(node) : requestedWidth;
      if (!node.image) {
        await loadNodeImage(
          node,
          Math.min(targetWidth, GRAPH_CONFIG.initialImageMaxWidth),
        );
      }
      // Recheck demand after the thumbnail resolves: zoom/visibility may change
      // while this slot is waiting on the network.
      if (
        imageQueueRef.current === queue &&
        initialPhaseRef.current === "ready" &&
        node.image &&
        isNodeVisible(node)
      ) {
        await loadNodeImage(node, getNodeTargetWidth(node));
      }
    },
    [getNodeTargetWidth, isNodeVisible, loadNodeImage],
  );

  const queueNodes = useCallback(
    (
      nextNodes: PhotoGraphNode[],
      resolveWidth: (node: PhotoGraphNode) => number,
    ) => {
      const queue = imageQueueRef.current;
      return queue
        ? nextNodes.map((node) => queue.enqueue(node, resolveWidth(node)))
        : [];
    },
    [],
  );

  const queueVisibleImages = useCallback(() => {
    if (initialPhaseRef.current !== "ready") return;
    void queueNodes(nodes.filter(isNodeVisible), getNodeTargetWidth);
  }, [getNodeTargetWidth, isNodeVisible, nodes, queueNodes]);

  useEffect(() => {
    const node =
      hovered?.storagePath && nodes.includes(hovered) ? hovered : null;
    hoverRef.current = node;
    if (node && initialPhaseRef.current === "ready") {
      void queueNodes([node], getNodeTargetWidth);
    }
  }, [hovered, nodes, queueNodes, getNodeTargetWidth]);

  const getInitialLoadQueue = useCallback(() => {
    const graph = fgRef.current;
    const dimensions = dimensionsRef.current;
    if (!graph || !dimensions.width || !dimensions.height) {
      return nodes.slice(0, GRAPH_CONFIG.initialImageFallbackCount);
    }

    const center = graph.centerAt();
    const visibleNodes: { node: PhotoGraphNode; distance: number }[] = [];

    for (const node of nodes) {
      if (!isNodeVisible(node)) {
        continue;
      }

      const deltaX = (node.x ?? 0) - center.x;
      const deltaY = (node.y ?? 0) - center.y;
      visibleNodes.push({
        node,
        distance: Math.hypot(deltaX, deltaY),
      });
    }

    visibleNodes.sort((left, right) => left.distance - right.distance);

    const prioritizedVisibleNodes = visibleNodes
      .slice(0, GRAPH_CONFIG.initialVisibleImageCount)
      .map(({ node }) => node);

    return prioritizedVisibleNodes.length
      ? prioritizedVisibleNodes
      : nodes.slice(0, GRAPH_CONFIG.initialImageFallbackCount);
  }, [fgRef, isNodeVisible, nodes]);

  useEffect(() => {
    dimensionsRef.current = dimensions;
  }, [dimensions]);

  useEffect(() => {
    initialViewAppliedRef.current = false;
    initialPhaseRef.current = "waiting";
    hoverPreview.current = null;
    errorLogRef.current = new Set();
    transformRef.current = {
      k: GRAPH_CONFIG.initialZoom,
      x: 0,
      y: 0,
    };

    for (const request of inFlightRef.current.values()) {
      request.controller.abort();
    }
    inFlightRef.current.clear();

    for (const node of nodes) {
      node.image = undefined;
      node.loadedWidth = undefined;
    }

    const queue = createPhotoGraphImageQueue(
      loadQueuedImage,
      GRAPH_CONFIG.imageConcurrency,
    );
    imageQueueRef.current = queue;
    const requests = inFlightRef.current;
    return () => {
      queue.dispose();
      if (imageQueueRef.current === queue) imageQueueRef.current = null;
      for (const request of requests.values()) request.controller.abort();
      requests.clear();
    };
  }, [nodes, loadQueuedImage]);

  useEffect(() => {
    const graph = fgRef.current;
    const queue = imageQueueRef.current;
    if (
      !graph ||
      !queue ||
      !nodes.length ||
      !dimensions.width ||
      !dimensions.height ||
      initialViewAppliedRef.current
    ) {
      return;
    }

    const zoom = initialView?.zoom ?? GRAPH_CONFIG.initialZoom;
    transformRef.current = {
      k: zoom,
      x: 0,
      y: 0,
    };
    // Camera setters emit zoom-end callbacks synchronously. Keep those callbacks
    // behind the initial phase before requesting any larger images.
    graph.centerAt(initialView?.camera.x ?? 0, initialView?.camera.y ?? 0, 0);
    graph.zoom(zoom, 0);

    const frame = window.requestAnimationFrame(() => {
      initialViewAppliedRef.current = true;
      initialPhaseRef.current = "loading";
      void Promise.all(
        queueNodes(getInitialLoadQueue(), getInitialNodeTargetWidth),
      ).then(() => {
        if (imageQueueRef.current !== queue) return;
        initialPhaseRef.current = "ready";
        queueVisibleImages();
      });
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [
    dimensions.height,
    dimensions.width,
    fgRef,
    getInitialLoadQueue,
    getInitialNodeTargetWidth,
    nodes,
    queueNodes,
    queueVisibleImages,
    initialView,
  ]);

  useEffect(() => {
    if (!initialViewAppliedRef.current || !nodes.length) {
      return;
    }

    queueVisibleImages();
  }, [dimensions.height, dimensions.width, nodes, queueVisibleImages]);

  const nodeCanvasObject = useCallback(
    (node: PhotoGraphNode, context: CanvasRenderingContext2D) => {
      const left = (node.x ?? 0) - node.w / 2;
      const top = (node.y ?? 0) - node.h / 2;

      const image =
        hoverPreview.current?.node === node
          ? hoverPreview.current.image
          : node.image;
      if (image) {
        context.drawImage(image, left, top, node.w, node.h);
        return;
      }

      context.fillStyle = activeDarkMode
        ? "rgba(255, 255, 255, 0.12)"
        : "#ffffff46";
      context.fillRect(left, top, node.w, node.h);
    },
    [activeDarkMode],
  );

  const nodePointerAreaPaint = useCallback(
    (
      node: PhotoGraphNode,
      color: string,
      context: CanvasRenderingContext2D,
    ) => {
      context.fillStyle = color;
      context.fillRect(
        (node.x ?? 0) - node.w / 2,
        (node.y ?? 0) - node.h / 2,
        node.w,
        node.h,
      );
    },
    [],
  );

  const linkVisibility = useCallback(
    (link: PhotoGraphLink) =>
      !hideConnections && getPhotoGraphLinkValue(link) > 0,
    [hideConnections],
  );

  const handleZoom = useCallback((transform: GraphTransform) => {
    transformRef.current = transform;
  }, []);

  const handleZoomEnd = useCallback(
    (transform: GraphTransform) => {
      transformRef.current = transform;
      queueVisibleImages();
    },
    [queueVisibleImages],
  );

  const showPointerCursor = useCallback(
    (obj: PhotoGraphNode | PhotoGraphLink | undefined) =>
      Boolean(obj && "sourceUrl" in obj),
    [],
  );

  return {
    inspection,
    handleZoom,
    handleZoomEnd,
    linkVisibility,
    nodeCanvasObject,
    nodePointerAreaPaint,
    queueVisibleImages,
    showPointerCursor,
  };
}
