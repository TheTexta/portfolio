"use client";

import { useEffect, useRef, type RefObject } from "react";
import {
  NearestFilter,
  SRGBColorSpace,
  Texture,
  Vector3,
  type PerspectiveCamera,
  type Sprite,
} from "three";
import type { ForceGraphMethods } from "react-force-graph-3d";

import { sizePhotoGraphNode } from "@/lib/photo-graph/force-graph";
import { buildOptimizedImageCandidates } from "./imageOptimizer";
import {
  GRAPH_CONFIG,
  PHOTO_GRAPH_INSPECT_PREVIEW_QUALITY,
  PHOTO_GRAPH_INSPECT_PREVIEW_WIDTH,
} from "./config";
import type { PhotoGraphLink, PhotoGraphNode } from "./types";
import { loadImage } from "./utils";
import {
  PHOTO_GRAPH_TEXTURE_BUDGET,
  PHOTO_GRAPH_MAX_TEXTURE_SIDE,
  allocatePhotoGraphTextures,
  photoGraphTextureNeedsUpgrade,
} from "./texture-budget";

type PhotoSprite = Sprite & {
  userData: {
    loadedWidth?: number;
    sourceMaxWidth?: number;
    loadedAt?: number;
    bytes?: number;
  };
};

type Props = {
  graphRef: RefObject<
    ForceGraphMethods<PhotoGraphNode, PhotoGraphLink> | undefined
  >;
  nodes: PhotoGraphNode[];
  hovered: PhotoGraphNode | null;
  spritesRef: RefObject<Map<string, PhotoSprite>>;
  dimensions: { width: number; height: number };
  enabled: boolean;
  invalidate: () => void;
};

export function usePhotoGraphTextures({
  graphRef,
  nodes,
  hovered,
  spritesRef,
  dimensions,
  enabled,
  invalidate,
}: Props) {
  const hoverRef = useRef<PhotoGraphNode | null>(null);
  const refresh = useRef<(() => void) | null>(null);
  const schedule = useRef<(() => void) | null>(null);
  const inspection = useRef<{
    camera: PerspectiveCamera;
    id: string;
    invalidate: () => void;
  } | null>(null);
  useEffect(() => {
    const previous = hoverRef.current;
    hoverRef.current = hovered?.storagePath ? hovered : null;
    if (previous !== hoverRef.current) refresh.current?.();
  }, [hovered]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!enabled || !graph) return;
    const sprites = spritesRef.current;
    const abort = new AbortController();
    const failed = new Set<string>();
    const failedPreviews = new Set<string>();
    const pending = new Set<string>();
    let queue: { node: PhotoGraphNode; width: number }[] = [];
    let visible = new Set<string>();
    let active = 0;
    let allocations = allocatePhotoGraphTextures([]);
    const textureSideLimit = Math.min(
      PHOTO_GRAPH_MAX_TEXTURE_SIDE,
      graph.renderer().capabilities.maxTextureSize,
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const center = new Vector3();
    const edge = new Vector3();
    const right = new Vector3();
    const lastCamera = graph.camera().matrixWorld.clone();

    const trimTextures = (incomingBytes: number, keepId: string) => {
      let bytes = [...sprites.values()].reduce(
        (sum, sprite) => sum + (sprite.userData.bytes ?? 0),
        0,
      );
      const candidates = [...sprites.entries()]
        .filter(
          ([id, sprite]) =>
            id !== keepId && !visible.has(id) && sprite.material.map,
        )
        .sort(
          ([, a], [, b]) =>
            (a.userData.loadedAt ?? 0) - (b.userData.loadedAt ?? 0),
        );
      for (const [, sprite] of candidates) {
        if (bytes + incomingBytes <= PHOTO_GRAPH_TEXTURE_BUDGET) break;
        bytes -= sprite.userData.bytes ?? 0;
        sprite.material.map?.dispose();
        sprite.material.map = null;
        sprite.material.color.set(0x888888);
        sprite.material.needsUpdate = true;
        sprite.userData = {};
      }
      return bytes + incomingBytes <= PHOTO_GRAPH_TEXTURE_BUDGET;
    };

    const attachImage = (
      sprite: PhotoSprite,
      id: string,
      image: CanvasImageSource & { width: number; height: number },
      sourceMaxWidth = sprite.userData.sourceMaxWidth,
    ) => {
      const allocation = allocations.get(id);
      // A request may finish after a pan/zoom changes the visible set or budget.
      // Admit against the latest allocation, never a stale request's dimensions.
      if (!allocation) return;
      const scale = Math.min(
        1,
        allocation.residentWidth / image.width,
        allocation.residentHeight / image.height,
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(image.width * scale));
      canvas.height = Math.max(1, Math.floor(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return;
      context.imageSmoothingEnabled = false;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const bytes = canvas.width * canvas.height * 4;
      if (!trimTextures(bytes - (sprite.userData.bytes ?? 0), id)) return;
      const texture = new Texture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = NearestFilter;
      texture.magFilter = NearestFilter;
      texture.needsUpdate = true;
      sprite.material.map?.dispose();
      sprite.material.map = texture;
      sprite.material.color.set(0xffffff);
      sprite.material.needsUpdate = true;
      sprite.userData = {
        loadedWidth: canvas.width,
        sourceMaxWidth,
        loadedAt: performance.now(),
        bytes,
      };
      inspection.current?.invalidate();
      invalidate();
    };

    const load = async (node: PhotoGraphNode, width: number) => {
      const sprite = sprites.get(node.id);
      if (!sprite) return;
      const preview =
        node === hoverRef.current &&
        !failedPreviews.has(node.id) &&
        width <= PHOTO_GRAPH_INSPECT_PREVIEW_WIDTH;
      const candidates = buildOptimizedImageCandidates(
        node.storagePath,
        node.sourceUrl,
        width,
        preview ? PHOTO_GRAPH_INSPECT_PREVIEW_QUALITY : undefined,
        node.storageProvider,
      );
      for (const url of preview ? candidates.slice(0, 1) : candidates) {
        try {
          const image = await loadImage(url, abort.signal);
          if (abort.signal.aborted) return;
          if (
            !node.hasKnownAspectRatio &&
            image.naturalWidth &&
            image.naturalHeight
          ) {
            node.aspectRatio = image.naturalWidth / image.naturalHeight;
            node.hasKnownAspectRatio = true;
            sizePhotoGraphNode(node);
            sprite.scale.set(node.w, node.h, 1);
            schedule.current?.();
          }
          // Even the provider-aware original fallback must not upload an
          // unbounded archival image to the GPU.
          attachImage(
            sprite,
            node.id,
            image,
            image.naturalWidth < width ||
              (url === candidates.at(-1) && candidates.length > 1)
              ? image.naturalWidth
              : sprite.userData.sourceMaxWidth,
          );
          return;
        } catch {
          if (abort.signal.aborted || !allocations.has(node.id)) return;
        }
      }
      if (preview) {
        failedPreviews.add(node.id);
        schedule.current?.();
      } else failed.add(node.id);
    };

    const pump = () => {
      while (
        !abort.signal.aborted &&
        active < GRAPH_CONFIG.imageConcurrency &&
        queue.length
      ) {
        const request = queue.shift()!;
        if (pending.has(request.node.id)) continue;
        pending.add(request.node.id);
        active += 1;
        void load(request.node, request.width).finally(() => {
          active -= 1;
          pending.delete(request.node.id);
          if (abort.signal.aborted) return;
          if (request.width < (allocations.get(request.node.id)?.width ?? 0)) {
            refresh.current?.();
          } else pump();
        });
      }
    };

    const update = () => {
      timer = undefined;
      if (abort.signal.aborted) return;
      const view = inspection.current;
      const camera = view?.camera ?? graph.camera();
      camera.updateMatrixWorld();
      // Damping can continue below OrbitControls' change-event threshold.
      // Recheck while the live camera still moves across texture tiers.
      if (
        !view &&
        camera.matrixWorld.elements.some(
          (value, i) => Math.abs(value - lastCamera.elements[i]) > 1e-9,
        )
      ) {
        lastCamera.copy(camera.matrixWorld);
        invalidate();
        schedule.current?.();
      }
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      const pixelRatio = graph.renderer().getPixelRatio();
      const projected: {
        node: PhotoGraphNode;
        width: number;
        distance: number;
      }[] = [];
      visible = new Set();
      for (const node of nodes) {
        center.set(node.x ?? 0, node.y ?? 0, node.z ?? 0);
        edge
          .copy(center)
          .addScaledVector(right, node.w / 2)
          .project(camera);
        center.project(camera);
        const halfWidth = Math.abs(edge.x - center.x);
        const halfHeight =
          (halfWidth * dimensions.width) / dimensions.height / node.aspectRatio;
        if (
          center.z < -1 ||
          center.z > 1 ||
          Math.abs(center.x) > 1.3 + halfWidth ||
          Math.abs(center.y) > 1.3 + halfHeight
        )
          continue;
        visible.add(node.id);
        const sprite = sprites.get(node.id);
        if (!sprite) continue;
        const desired =
          view?.id === node.id
            ? (sprite.userData.loadedWidth ?? GRAPH_CONFIG.initialImageMaxWidth)
            : halfWidth * dimensions.width * pixelRatio;
        projected.push({
          node,
          width:
            node === hoverRef.current && !failedPreviews.has(node.id)
              ? Math.max(desired, PHOTO_GRAPH_INSPECT_PREVIEW_WIDTH)
              : desired,
          distance: Math.hypot(center.x, center.y),
        });
      }
      allocations = allocatePhotoGraphTextures(
        projected.map(({ node, width }) => ({
          id: node.id,
          projectedWidth: width,
          aspectRatio: node.aspectRatio,
          sourceMaxWidth: sprites.get(node.id)?.userData.sourceMaxWidth,
        })),
        textureSideLimit,
      );
      for (const { node } of projected) {
        const sprite = sprites.get(node.id)!;
        const image = sprite.material.map?.image as
          HTMLCanvasElement | undefined;
        const allocation = allocations.get(node.id)!;
        if (
          image &&
          (image.width > allocation.residentWidth ||
            image.height > allocation.residentHeight)
        ) {
          attachImage(sprite, node.id, image);
        }
      }
      queue = projected
        .map((request) => ({
          ...request,
          ...allocations.get(request.node.id)!,
        }))
        .filter(
          ({ node, residentWidth }) =>
            !failed.has(node.id) &&
            !pending.has(node.id) &&
            photoGraphTextureNeedsUpgrade(
              sprites.get(node.id)?.userData.loadedWidth,
              residentWidth,
              node.aspectRatio,
            ),
        )
        .sort(
          (a, b) =>
            Number(b.node === hoverRef.current) -
              Number(a.node === hoverRef.current) ||
            b.residentWidth - a.residentWidth ||
            a.distance - b.distance,
        );
      pump();
    };
    const scheduleUpdate = () => {
      timer ??= setTimeout(update, 150);
    };
    schedule.current = scheduleUpdate;
    refresh.current = () => {
      clearTimeout(timer);
      update();
    };
    // OrbitControls emits change for pan, orbit, pinch and wheel; the force
    // engine also moves nodes without a camera change.
    const controls = graph.controls() as {
      addEventListener: (type: "change", fn: () => void) => void;
      removeEventListener: (type: "change", fn: () => void) => void;
    };
    controls.addEventListener("change", scheduleUpdate);
    scheduleUpdate();
    return () => {
      refresh.current = null;
      schedule.current = null;
      abort.abort();
      clearTimeout(timer);
      controls.removeEventListener("change", scheduleUpdate);
      // Attached maps belong to force-graph's scene destructor. Superseded maps
      // are disposed above; aborted requests cannot attach after unmount.
    };
  }, [
    graphRef,
    nodes,
    spritesRef,
    dimensions.width,
    dimensions.height,
    enabled,
    invalidate,
  ]);
  return { inspection, refresh, schedule };
}
