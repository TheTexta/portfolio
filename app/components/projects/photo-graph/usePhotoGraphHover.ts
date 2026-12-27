"use client";

import { animate } from "framer-motion";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  fullLink,
  linkWave,
  PULL_MS,
  RELEASE_MS,
  sampleLink,
} from "./link-flow";
import type { PhotoGraphData, PhotoGraphLink, PhotoGraphNode } from "./types";

export function usePhotoGraphHover(
  graph: PhotoGraphData,
  reducedMotion: boolean,
  pickPhoto: (x: number, y: number) => PhotoGraphNode | null,
  invalidate: () => void,
) {
  const [hit, setHit] = useState<PhotoGraphNode | null>(null);
  const [dragged, setDragged] = useState<PhotoGraphNode | null>(null);
  // Both libraries clear their hover hit during a drag. Keep the same focus
  // through that handoff so the in-progress wave neither releases nor replays.
  const hovered = dragged ?? hit;
  const lastHit = useRef<PhotoGraphNode | null>(null);
  const inside = useRef(false);
  const factors = useRef(new WeakMap<PhotoGraphLink, Float32Array>());
  const pull = useRef<{
    wave: ReturnType<typeof linkWave>;
    elapsed: number;
  } | null>(null);
  const getLinkStops = useCallback(
    (link: PhotoGraphLink) => factors.current.get(link) ?? fullLink,
    [],
  );

  // Both force-graph renderers retain their last hit when the pointer leaves.
  const onNodeHover = useCallback((node: PhotoGraphNode | null) => {
    lastHit.current = node;
    if (inside.current) setHit(node);
  }, []);
  const onNodeDragEnd = useCallback((node: PhotoGraphNode) => {
    setDragged(null);
    if (inside.current) {
      lastHit.current = node;
      setHit(node);
    }
  }, []);
  const pointerHandlers = {
    onPointerEnter(event: PointerEvent) {
      inside.current = event.pointerType !== "touch";
      setHit(inside.current ? lastHit.current : null);
    },
    onPointerMove(event: PointerEvent) {
      if (event.buttons) {
        invalidate();
        return;
      }
      if (event.pointerType === "touch") return;
      inside.current = true;
      // Native hit tests are throttled and can miss a move from a dropped
      // photograph straight to empty space (both native hits are null).
      const bounds = event.currentTarget.getBoundingClientRect();
      onNodeHover(
        pickPhoto(event.clientX - bounds.left, event.clientY - bounds.top),
      );
    },
    onPointerLeave() {
      inside.current = false;
      setHit(null);
    },
    onPointerCancel() {
      setDragged(null);
      setHit(null);
    },
  };

  useEffect(() => {
    const focus = hovered && graph.nodes.includes(hovered) ? hovered : null;
    if (focus) {
      pull.current = {
        wave: linkWave(
          graph.links,
          focus.id,
          pull.current ? getLinkStops : undefined,
        ),
        elapsed: 0,
      };
    }
    const current = pull.current;
    if (!current) return;
    const releaseAt = focus ? null : current.elapsed;
    const duration = focus ? PULL_MS : RELEASE_MS;
    const changes = Array.from(current.wave, ([link, timing]) => {
      const from = getLinkStops(link);
      const stops = from.slice();
      factors.current.set(link, stops);
      return { timing, from, stops };
    });
    const update = (ms: number) => {
      invalidate();
      if (!focus && ms === duration) {
        pull.current = null;
        factors.current = new WeakMap();
        return;
      }
      if (focus) current.elapsed = ms;
      for (const { timing, from, stops } of changes) {
        sampleLink(timing, from, stops, ms, releaseAt);
      }
    };
    if (reducedMotion) {
      update(duration);
      return;
    }
    const animation = animate(0, duration, {
      duration: duration / 1000,
      delay: !focus && inside.current ? 0.06 : 0,
      ease: "linear",
      onUpdate: update,
    });
    return () => animation.stop();
  }, [graph, hovered, reducedMotion, getLinkStops, invalidate]);

  return {
    hovered,
    getLinkStops,
    onNodeHover,
    onNodeDrag: setDragged,
    onNodeDragEnd,
    pointerHandlers,
  };
}
