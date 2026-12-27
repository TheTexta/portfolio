"use client";

import dynamic from "next/dynamic";
import { animate, useMotionValue } from "framer-motion";

import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  useMemo,
  useLayoutEffect,
} from "react";

import { sortPhotoGraphNodesForRender } from "@/lib/photo-graph/force-graph";

import {
  GRAPH_CONFIG,
  PHOTO_GRAPH_ALPHA_DECAY,
  PHOTO_GRAPH_VISIBLE_SETTLE_TICKS,
} from "./config";
import type {
  PhotoGraphData,
  PhotoGraphRendererProps,
  PhotoGraphInstance,
  PhotoGraphLink,
  PhotoGraphNode,
} from "./types";
import { usePhotoGraphForces } from "./usePhotoGraphForces";
import { observeProjectVisibility } from "../observe-project-visibility";
import { usePhotoGraphHover } from "./usePhotoGraphHover";
import { usePhotoGraphZoomInspect } from "./usePhotoGraphZoomInspect";
import { usePhotoGraphImages } from "./usePhotoGraphImages";
import { usePhotoGraphIntro } from "./usePhotoGraphIntro";
import { photoGraphRenderPixelRatio } from "./render-quality";
import {
  createRendererData,
  snapshotPositions,
  type PhotoGraphViewSnapshot,
  photoGraphForceSettingsKey,
} from "./view-state";

const ForceGraph2D = dynamic(
  () =>
    import("react-force-graph-2d").then(
      ({ default: Graph }) => Graph<PhotoGraphNode, PhotoGraphLink>,
    ),
  {
    ssr: false,
    loading: () => <div className="size-full bg-canvas" />,
  },
);

const EMPTY_PHOTO_GRAPH_DATA: PhotoGraphData = { nodes: [], links: [] };
const CONNECTION_INTRO_DURATION = 1.3;

type ConnectionIntroAnchor = {
  node: PhotoGraphNode;
  previousFx: number | undefined;
  previousFy: number | undefined;
  pinnedFx: number;
  pinnedFy: number;
};

function fitGraphToWeightedCenter(
  graph: PhotoGraphInstance,
  nodes: PhotoGraphNode[],
  width: number,
  height: number,
  durationOverride?: number,
) {
  const fitWidth = Math.max(width, GRAPH_CONFIG.fitToCanvasMinWidth);
  const padding = Math.round(
    Math.min(fitWidth, height) * GRAPH_CONFIG.fitToCanvasPaddingRatio,
  );
  const availableHalfWidth = Math.max(1, (fitWidth - padding * 2) / 2);
  const availableHalfHeight = Math.max(1, (height - padding * 2) / 2);

  let totalWeight = 0;
  let weightedX = 0;
  let weightedY = 0;
  let minLeft = Number.POSITIVE_INFINITY;
  let maxRight = Number.NEGATIVE_INFINITY;
  let minTop = Number.POSITIVE_INFINITY;
  let maxBottom = Number.NEGATIVE_INFINITY;

  for (const node of nodes) {
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    const halfWidth = node.w / 2;
    const halfHeight = node.h / 2;
    const weight = Math.max(1, node.renderArea || node.w * node.h || 1);

    totalWeight += weight;
    weightedX += x * weight;
    weightedY += y * weight;

    minLeft = Math.min(minLeft, x - halfWidth);
    maxRight = Math.max(maxRight, x + halfWidth);
    minTop = Math.min(minTop, y - halfHeight);
    maxBottom = Math.max(maxBottom, y + halfHeight);
  }

  if (
    !Number.isFinite(totalWeight) ||
    totalWeight <= 0 ||
    !Number.isFinite(minLeft) ||
    !Number.isFinite(maxRight) ||
    !Number.isFinite(minTop) ||
    !Number.isFinite(maxBottom)
  ) {
    return;
  }

  const centerX = weightedX / totalWeight;
  const centerY = weightedY / totalWeight;
  const extentX = Math.max(centerX - minLeft, maxRight - centerX, 1);
  const extentY = Math.max(centerY - minTop, maxBottom - centerY, 1);
  const zoom = Math.max(
    GRAPH_CONFIG.zoomExtent[0],
    Math.min(
      GRAPH_CONFIG.zoomExtent[1],
      availableHalfWidth / extentX,
      availableHalfHeight / extentY,
    ),
  );

  const duration =
    durationOverride ??
    (window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : GRAPH_CONFIG.fitToCanvasDurationMs);

  graph.centerAt(centerX, centerY, duration);
  graph.zoom(zoom, duration);
}

type Props = PhotoGraphRendererProps & {
  fitToCanvas: boolean;
  browseFocusRequest: { id: string; sequence: number } | null;
  snapshot: PhotoGraphViewSnapshot | null;
  onSaveSnapshot: (snapshot: PhotoGraphViewSnapshot) => void;
  onReady: (data: PhotoGraphData) => void;
};

export default function PhotoGraph2DRenderer({
  controls: activeControls,
  graphData: sourceData,
  activeDarkMode,
  dimensions,
  reducedMotion,
  fitToCanvas = false,
  browseFocusRequest,
  onInspect,
  onZoomInspect,
  inspecting,
  inspectViewRef,
  snapshot,
  onSaveSnapshot,
  resetViewKey,
  onReady,
}: Props) {
  const restoredSnapshot = useMemo(
    () => (snapshot?.data === sourceData ? snapshot : null),
    [snapshot, sourceData],
  );
  const graphData = useMemo(
    () => createRendererData(sourceData, restoredSnapshot),
    [sourceData, restoredSnapshot],
  );

  const fgRef = useRef<PhotoGraphInstance | undefined>(undefined);
  const rootRef = useRef<HTMLDivElement>(null);
  const graphMountedRef = useRef(false);
  const renderActiveRef = useRef(false);
  const preparedGraphDataRef = useRef<PhotoGraphData>(EMPTY_PHOTO_GRAPH_DATA);
  const reportedReadyDataRef = useRef<PhotoGraphData | null>(null);
  const reducedMotionRef = useRef(reducedMotion);
  const connectionIntroStartedRef = useRef(false);
  const connectionIntroRunningRef = useRef(false);
  const connectionIntroAnchorRef = useRef<ConnectionIntroAnchor | null>(null);
  const connectionIntroElapsedRef = useRef(0);
  const connectionRevealAnimationRef = useRef<ReturnType<
    typeof animate
  > | null>(null);
  const fitToCanvasAppliedRef = useRef(false);
  const inspectionSize = useRef<DOMRect | null>(null);
  const resetRef = useRef(resetViewKey);
  const connectionRevealProgress = useMotionValue(0);
  const [redrawing, setRedrawing] = useState(true);
  const dirty = useRef(false);
  const invalidate = useCallback(() => {
    dirty.current = true;
    setRedrawing(true);
  }, []);
  useEffect(
    () => connectionRevealProgress.on("change", invalidate),
    [connectionRevealProgress, invalidate],
  );

  const [graphMounted, setGraphMounted] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const configuredSettingsRef = useRef<string | null>(null);
  const forceSettings = photoGraphForceSettingsKey(activeControls);
  const retainLayout = restoredSnapshot?.forceSettings === forceSettings;
  const [preparedGraphData, setPreparedGraphData] = useState<PhotoGraphData>(
    EMPTY_PHOTO_GRAPH_DATA,
  );
  const lastBrowseSequence = useRef(0);
  useEffect(() => {
    if (
      !browseFocusRequest ||
      browseFocusRequest.sequence === lastBrowseSequence.current ||
      !graphMounted
    )
      return;
    const node = preparedGraphData.nodes.find(
      (candidate) => candidate.id === browseFocusRequest.id,
    );
    if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) return;
    lastBrowseSequence.current = browseFocusRequest.sequence;
    fgRef.current?.centerAt(node.x, node.y, reducedMotion ? 0 : 250);
  }, [
    browseFocusRequest,
    graphMounted,
    preparedGraphData.nodes,
    reducedMotion,
  ]);
  useEffect(() => {
    const graph = fgRef.current;
    if (
      resetRef.current === resetViewKey ||
      !graphMounted ||
      !graph ||
      !preparedGraphData.nodes.length
    )
      return;
    resetRef.current = resetViewKey;
    fitGraphToWeightedCenter(
      graph,
      preparedGraphData.nodes,
      dimensions.width,
      dimensions.height,
      reducedMotion ? 0 : GRAPH_CONFIG.resetViewDurationMs,
    );
  }, [
    resetViewKey,
    graphMounted,
    preparedGraphData.nodes,
    dimensions.width,
    dimensions.height,
    reducedMotion,
  ]);
  const { configureRuntimeForces, reinitializeCollisionForce } =
    usePhotoGraphForces({
      fgRef,
      nodes: graphData.nodes,
      controls: activeControls,
    });

  const releaseConnectionIntroAnchor = useCallback(() => {
    const anchor = connectionIntroAnchorRef.current;
    if (!anchor) {
      return;
    }

    if (
      anchor.node.fx === anchor.pinnedFx &&
      anchor.node.fy === anchor.pinnedFy
    ) {
      anchor.node.fx = anchor.previousFx;
      anchor.node.fy = anchor.previousFy;
    }
    connectionIntroAnchorRef.current = null;
  }, []);

  const handleGraphReady = useCallback(() => {
    const graph = fgRef.current;
    if (!graph || graphMountedRef.current) {
      return;
    }

    graphMountedRef.current = true;
    setGraphMounted(true);
  }, []);

  const suspendConnectionIntro = useCallback(() => {
    const animation = connectionRevealAnimationRef.current;
    if (!animation) return;
    connectionRevealAnimationRef.current = null;
    // Motion's pause freezes time but keeps its RAF driver alive. Stop the
    // driver and retain elapsed time so resuming follows the same easing curve.
    animation.stop();
    connectionIntroElapsedRef.current = animation.time;
  }, []);

  const resumeConnectionIntro = useCallback(() => {
    if (
      !renderActiveRef.current ||
      !connectionIntroRunningRef.current ||
      connectionRevealAnimationRef.current
    )
      return;
    const animation = animate(connectionRevealProgress, [0, 1], {
      duration: CONNECTION_INTRO_DURATION,
      delay: -connectionIntroElapsedRef.current,
      ease: [0.22, 1, 0.36, 1],
    });
    connectionRevealAnimationRef.current = animation;
    void animation.then(() => {
      if (connectionRevealAnimationRef.current !== animation) return;
      releaseConnectionIntroAnchor();
      connectionIntroRunningRef.current = false;
      connectionRevealAnimationRef.current = null;
    });
  }, [connectionRevealProgress, releaseConnectionIntroAnchor]);

  useEffect(() => {
    const graph = fgRef.current;
    const root = rootRef.current;
    if (!graphMounted || !graph || !root) return;
    const syncActivity = (visible: boolean) => {
      const active = visible && !inspecting;
      renderActiveRef.current = active;
      if (active) {
        invalidate();
        resumeConnectionIntro();
        graph.resumeAnimation();
      } else {
        suspendConnectionIntro();
        graph.pauseAnimation();
      }
    };
    const stopObserving = observeProjectVisibility(root, syncActivity);
    // The dynamic graph bootstraps readiness in its first frame. Suspend after
    // that frame, not inside its callback (the library schedules its next RAF
    // after invoking callbacks).
    syncActivity(false);
    return () => {
      // ResizeObserver may deliver the final resize after the dialog closes.
      if (inspecting) inspectionSize.current = root.getBoundingClientRect();
      renderActiveRef.current = false;
      stopObserving();
      suspendConnectionIntro();
      graph.pauseAnimation();
    };
  }, [
    graphMounted,
    inspecting,
    resumeConnectionIntro,
    suspendConnectionIntro,
    invalidate,
  ]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
    if (reducedMotion) {
      connectionRevealAnimationRef.current?.stop();
      connectionRevealAnimationRef.current = null;
      connectionIntroElapsedRef.current = 0;
      releaseConnectionIntroAnchor();
      connectionIntroRunningRef.current = false;
      connectionRevealProgress.set(1);
    }
  }, [reducedMotion, connectionRevealProgress, releaseConnectionIntroAnchor]);

  useLayoutEffect(() => {
    const graph = fgRef.current;
    const root = rootRef.current;
    if (!graphMounted || !graph || !root) return;
    return () => {
      releaseConnectionIntroAnchor();
      if (!graphData.nodes.length) return;
      const saved = {
        data: sourceData,
        positions: snapshotPositions(graphData.nodes),
        camera: graph.centerAt(),
        zoom: graph.zoom(),
        forceSettings,
      };
      queueMicrotask(() => {
        if (!root.isConnected) onSaveSnapshot(saved);
      });
    };
  }, [
    graphMounted,
    graphData,
    sourceData,
    onSaveSnapshot,
    releaseConnectionIntroAnchor,
    forceSettings,
  ]);

  useEffect(() => {
    const graph = fgRef.current;
    if (!graphMounted || !graph) {
      return;
    }

    configureRuntimeForces(graph);
    reinitializeCollisionForce(graphData.nodes);
    const settingsChanged =
      configuredSettingsRef.current !== null &&
      configuredSettingsRef.current !== forceSettings;
    configuredSettingsRef.current = forceSettings;
    if (settingsChanged) queueMicrotask(() => setInteracted(true));

    if (preparedGraphDataRef.current !== graphData) {
      releaseConnectionIntroAnchor();
      preparedGraphDataRef.current = graphData;
      connectionIntroStartedRef.current = Boolean(restoredSnapshot);
      connectionRevealAnimationRef.current?.stop();
      connectionRevealAnimationRef.current = null;
      connectionIntroElapsedRef.current = 0;
      connectionIntroRunningRef.current = false;
      connectionRevealProgress.set(
        reducedMotionRef.current || restoredSnapshot ? 1 : 0,
      );
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) {
          setPreparedGraphData(graphData);
        }
      });

      return () => {
        cancelled = true;
      };
    }

    if (graphData.nodes.length) {
      graph.d3ReheatSimulation();
    }
  }, [
    configureRuntimeForces,
    graphData,
    graphMounted,
    connectionRevealProgress,
    releaseConnectionIntroAnchor,
    reinitializeCollisionForce,
    restoredSnapshot,
    forceSettings,
  ]);

  useEffect(() => {
    return () => {
      connectionRevealAnimationRef.current?.stop();
      connectionRevealAnimationRef.current = null;
    };
  }, []);

  const handleNodeMutation = useCallback(
    (resortNodes = false) => {
      invalidate();
      if (!resortNodes) {
        return;
      }

      sortPhotoGraphNodesForRender(preparedGraphData.nodes);
      reinitializeCollisionForce(preparedGraphData.nodes);
    },
    [preparedGraphData.nodes, reinitializeCollisionForce, invalidate],
  );

  const pickPhoto = (point: { x: number; y: number }) =>
    preparedGraphData.nodes.findLast(
      (item) =>
        item.x != null &&
        item.y != null &&
        Math.abs(point.x - item.x) <= item.w / 2 &&
        Math.abs(point.y - item.y) <= item.h / 2,
    ) ?? null;
  const { touchPreview, onNodeClick } = usePhotoGraphZoomInspect(
    rootRef,
    onZoomInspect,
    onInspect,
    (x, y) => {
      const graph = fgRef.current;
      if (!graph) return null;
      const point = graph.screen2GraphCoords(x, y);
      const node = pickPhoto(point);
      if (!node) return null;
      return {
        node,
        scale: graph.zoom(),
        wheelFactor(event) {
          // Match d3-zoom's wheel units, including trackpad pinch.
          const unit =
            event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002;
          return 2 ** (-event.deltaY * unit * (event.ctrlKey ? 10 : 1));
        },
        pinch(scale, x, y) {
          graph.zoom(scale);
          graph.centerAt(
            point.x + (dimensions.width / 2 - x) / graph.zoom(),
            point.y + (dimensions.height / 2 - y) / graph.zoom(),
          );
        },
        limit: GRAPH_CONFIG.zoomExtent[1],
      };
    },
  );

  const {
    hovered,
    getLinkStops,
    onNodeHover,
    onNodeDrag,
    onNodeDragEnd,
    pointerHandlers,
  } = usePhotoGraphHover(
    preparedGraphData,
    reducedMotion,
    (x, y) => {
      const point = fgRef.current?.screen2GraphCoords(x, y);
      return point && !inspecting ? pickPhoto(point) : null;
    },
    invalidate,
  );
  const {
    inspection,
    handleZoom,
    handleZoomEnd,
    linkVisibility,
    nodeCanvasObject,
    nodePointerAreaPaint,
    queueVisibleImages,
    showPointerCursor,
  } = usePhotoGraphImages({
    activeDarkMode,
    dimensions,
    fgRef,
    hideConnections: activeControls.hideConnections,
    hovered: touchPreview ?? hovered,
    nodes: preparedGraphData.nodes,
    onNodeMutation: handleNodeMutation,
    initialView: retainLayout ? restoredSnapshot : null,
  });

  useEffect(() => {
    fitToCanvasAppliedRef.current = retainLayout;
  }, [preparedGraphData.nodes, fitToCanvas, restoredSnapshot, retainLayout]);

  // A viewport resize during inspection belongs to the temporary camera.
  // Do not refit the user's panned or zoomed graph when it resumes.
  const refitAfterResize = useEffectEvent(() => {
    if (inspecting) return;
    const size = inspectionSize.current;
    inspectionSize.current = null;
    if (
      size &&
      dimensions.width === Math.round(size.width) &&
      dimensions.height === Math.round(size.height)
    )
      return;
    fitToCanvasAppliedRef.current = retainLayout;
  });
  useEffect(() => {
    refitAfterResize();
  }, [dimensions.height, dimensions.width]);

  const { linkCanvasObject } = usePhotoGraphIntro({
    revealProgress: connectionRevealProgress,
    getLinkStops,
    activeDarkMode,
  });

  useImperativeHandle(
    inspectViewRef,
    () => (id, invalidate) => {
      const graph = fgRef.current;
      const bounds = rootRef.current?.getBoundingClientRect();
      const node = preparedGraphData.nodes.find((item) => item.id === id);
      if (!graph || !bounds || node?.x == null || node.y == null) return null;
      const { x, y } = node;
      const point = graph.graph2ScreenCoords(x, y);
      const scale = graph.zoom();
      return {
        refreshImages: queueVisibleImages,
        dispose() {
          inspection.current = null;
          queueVisibleImages();
        },
        origin(width, height) {
          return {
            x: point.x + (width - bounds.width) / 2,
            y: point.y + (height - bounds.height) / 2,
            scale,
          };
        },
        paint(frame, canvas) {
          inspection.current = { id, x, y, frame, invalidate };
          const { width, height, scale } = frame;
          const ratio = photoGraphRenderPixelRatio(
            width,
            height,
            window.devicePixelRatio,
          );
          const w = Math.round(width * ratio);
          const h = Math.round(height * ratio);
          if (canvas.width !== w) canvas.width = w;
          if (canvas.height !== h) canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
          ctx.clearRect(0, 0, width, height);
          ctx.translate(frame.x, frame.y);
          ctx.scale(scale, scale);
          ctx.translate(-x, -y);
          for (const link of preparedGraphData.links) {
            if (linkVisibility(link)) linkCanvasObject(link, ctx, scale);
          }
          for (const photo of preparedGraphData.nodes) {
            nodeCanvasObject(photo, ctx);
          }
        },
      };
    },
    [
      preparedGraphData,
      linkCanvasObject,
      linkVisibility,
      nodeCanvasObject,
      inspection,
      queueVisibleImages,
    ],
  );

  const handleRenderFramePost = useCallback(() => {
    // Hand painting back to the simulation after a frame without external
    // changes. Image batches and hover waves share a single redraw window.
    if (dirty.current) dirty.current = false;
    else if (redrawing) setRedrawing(false);
    if (
      preparedGraphData !== graphData ||
      !preparedGraphData.nodes.length ||
      reportedReadyDataRef.current === sourceData
    )
      return;
    reportedReadyDataRef.current = sourceData;
    onReady(sourceData);
  }, [graphData, preparedGraphData, sourceData, onReady, redrawing]);

  const handleRenderFramePre = useCallback(() => {
    handleGraphReady();
    if (!renderActiveRef.current) return;

    if (fitToCanvas && !fitToCanvasAppliedRef.current && fgRef.current) {
      const positionedNodes = preparedGraphData.nodes.filter(
        (node) => Number.isFinite(node.x) && Number.isFinite(node.y),
      );
      if (positionedNodes.length) {
        fitToCanvasAppliedRef.current = true;
        fitGraphToWeightedCenter(
          fgRef.current,
          positionedNodes,
          dimensions.width,
          dimensions.height,
          0,
        );
      }
    }

    const graph = fgRef.current;
    if (
      !graph ||
      reducedMotionRef.current ||
      connectionIntroStartedRef.current ||
      preparedGraphData.links.length === 0
    ) {
      return;
    }

    const anchorNode = preparedGraphData.nodes.reduce<PhotoGraphNode | null>(
      (closest, node) => {
        if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
          return closest;
        }
        if (!closest) {
          return node;
        }

        const nodePoint = graph.graph2ScreenCoords(node.x ?? 0, node.y ?? 0);
        const closestPoint = graph.graph2ScreenCoords(
          closest.x ?? 0,
          closest.y ?? 0,
        );
        const centerX = dimensions.width / 2;
        const centerY = dimensions.height / 2;
        return Math.hypot(nodePoint.x - centerX, nodePoint.y - centerY) <
          Math.hypot(closestPoint.x - centerX, closestPoint.y - centerY)
          ? node
          : closest;
      },
      null,
    );
    if (!anchorNode) {
      return;
    }

    const zoom = Math.max(graph.zoom(), Number.EPSILON);
    const pinnedFx =
      (anchorNode.x ?? 0) + GRAPH_CONFIG.connectionIntroDragDistancePx / zoom;
    const pinnedFy = anchorNode.y ?? 0;
    connectionIntroAnchorRef.current = {
      node: anchorNode,
      previousFx: anchorNode.fx,
      previousFy: anchorNode.fy,
      pinnedFx,
      pinnedFy,
    };
    anchorNode.x = pinnedFx;
    anchorNode.y = pinnedFy;
    anchorNode.fx = pinnedFx;
    anchorNode.fy = pinnedFy;
    connectionIntroStartedRef.current = true;
    connectionIntroRunningRef.current = true;
    connectionRevealAnimationRef.current?.stop();
    connectionRevealAnimationRef.current = null;
    connectionIntroElapsedRef.current = 0;
    connectionRevealProgress.set(0);
    resumeConnectionIntro();
    graph.d3ReheatSimulation();
  }, [
    dimensions.height,
    dimensions.width,
    fitToCanvas,
    handleGraphReady,
    preparedGraphData.links.length,
    preparedGraphData.nodes,
    connectionRevealProgress,
    resumeConnectionIntro,
  ]);

  return (
    <div
      ref={rootRef}
      className="size-full touch-none"
      data-graph-mode="2d"
      {...pointerHandlers}
    >
      <ForceGraph2D
        ref={fgRef as MutableRefObject<PhotoGraphInstance | undefined>}
        graphData={preparedGraphData}
        width={dimensions.width}
        height={dimensions.height}
        minZoom={GRAPH_CONFIG.zoomExtent[0]}
        maxZoom={GRAPH_CONFIG.zoomExtent[1]}
        d3AlphaMin={0}
        d3AlphaDecay={PHOTO_GRAPH_ALPHA_DECAY}
        warmupTicks={
          retainLayout
            ? 0
            : reducedMotion
              ? GRAPH_CONFIG.settleTicks
              : GRAPH_CONFIG.warmupTicks
        }
        cooldownTicks={
          retainLayout && !interacted
            ? 0
            : reducedMotion
              ? interacted
                ? 60
                : 0
              : PHOTO_GRAPH_VISIBLE_SETTLE_TICKS
        }
        cooldownTime={Infinity}
        autoPauseRedraw={!redrawing}
        onRenderFramePre={handleRenderFramePre}
        onRenderFramePost={handleRenderFramePost}
        nodeCanvasObjectMode={() => "replace"}
        nodeCanvasObject={nodeCanvasObject}
        nodePointerAreaPaint={nodePointerAreaPaint}
        linkCanvasObjectMode={() => "replace"}
        linkCanvasObject={linkCanvasObject}
        linkVisibility={linkVisibility}
        showPointerCursor={showPointerCursor}
        onNodeHover={onNodeHover}
        onNodeClick={onNodeClick}
        onNodeDrag={(node) => {
          setInteracted(true);
          onNodeDrag(node);
        }}
        onNodeDragEnd={onNodeDragEnd}
        onEngineStop={queueVisibleImages}
        onZoom={handleZoom}
        onZoomEnd={handleZoomEnd}
      />
    </div>
  );
}
