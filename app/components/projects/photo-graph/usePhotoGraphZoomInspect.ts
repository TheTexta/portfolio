"use client";

import { useEffect, useEffectEvent, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { inspectScale, pinchSpan } from "./inspect-view";
import type { PhotoGraphNode, PhotoGraphRendererProps } from "./types";

type ZoomHit = {
  node: PhotoGraphNode;
  scale: number;
  wheelFactor: (event: WheelEvent) => number;
  pinch: (scale: number, x: number, y: number) => void;
  limit?: number;
  beforeNativeZoom?: () => void;
};

function handoff(hit: ZoomHit, element: HTMLElement, next: number) {
  const { node, scale, limit = Infinity } = hit;
  const fit = inspectScale(node, element.clientWidth, element.clientHeight);
  if (next < Math.min(fit * 0.6, limit)) return null;
  return fit > scale ? Math.min(0.9, (next - scale) / (fit - scale)) : 0;
}

export function usePhotoGraphZoomInspect(
  root: RefObject<HTMLDivElement | null>,
  onInspect: PhotoGraphRendererProps["onZoomInspect"],
  onTap: PhotoGraphRendererProps["onInspect"],
  hitTest: (x: number, y: number, touch: boolean) => ZoomHit | null,
) {
  const [touchPreview, setTouchPreview] = useState<PhotoGraphNode | null>(null);
  const hitAt = useEffectEvent(hitTest);
  const handleWheel = useEffectEvent((event: WheelEvent) => {
    if (
      !onInspect ||
      !root.current ||
      event.defaultPrevented ||
      event.buttons ||
      event.deltaY >= 0 ||
      Math.abs(event.deltaX) > Math.abs(event.deltaY)
    )
      return;
    const bounds = root.current.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const hit = hitTest(x, y, false);
    if (!hit) return;
    // Hand off before the crossing tick, so a fast pinch cannot jump past
    // the photo. Small 2D nodes can also enter at the native zoom limit.
    const pull = handoff(hit, root.current, hit.scale * hit.wheelFactor(event));
    if (pull === null) {
      hit.beforeNativeZoom?.();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    onInspect(hit.node, { x, y, pull });
  });

  const open = useEffectEvent(
    (hit: ZoomHit, x: number, y: number, span: number, pull: number) => {
      // Install the dialog's release handlers before a fast finger lift.
      flushSync(() => onInspect?.(hit.node, { x, y, span, pull }));
    },
  );
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let tap: { node: PhotoGraphNode; x: number; y: number } | null = null;
    let pinch: { hit: ZoomHit; span: number; scale: number } | null = null;
    let handedOff = false;
    const start = (event: TouchEvent) => {
      const touches = event.targetTouches;
      const bounds = element.getBoundingClientRect();
      tap = pinch = null;
      if (touches.length === 1) {
        handedOff = false;
        const { clientX: x, clientY: y } = touches[0];
        const hit = hitAt(x - bounds.left, y - bounds.top, true);
        if (hit) tap = { node: hit.node, x, y };
      } else if (touches.length === 2 && !handedOff) {
        const x = (touches[0].clientX + touches[1].clientX) / 2 - bounds.left;
        const y = (touches[0].clientY + touches[1].clientY) / 2 - bounds.top;
        const hit = hitAt(x, y, true);
        const span = pinchSpan(touches);
        if (hit && span > 0) {
          // D3 stores a single drag origin per node. A second drag on the
          // same node would clear that origin twice on finger lift.
          event.stopPropagation();
          pinch = { hit, span, scale: hit.scale };
        }
      }
      setTouchPreview(tap?.node ?? pinch?.hit.node ?? null);
    };
    const move = (event: TouchEvent) => {
      const touches = event.targetTouches;
      if (
        tap &&
        touches.length === 1 &&
        Math.hypot(touches[0].clientX - tap.x, touches[0].clientY - tap.y) > 6
      ) {
        tap = null;
        setTouchPreview(null);
      }
      if (!pinch && !handedOff) return;
      event.preventDefault();
      event.stopPropagation();
      if (!pinch || handedOff || touches.length !== 2) return;
      const { hit, scale } = pinch;
      const bounds = element.getBoundingClientRect();
      const x = (touches[0].clientX + touches[1].clientX) / 2 - bounds.left;
      const y = (touches[0].clientY + touches[1].clientY) / 2 - bounds.top;
      const span = pinchSpan(touches);
      const next = (hit.scale * span) / pinch.span;
      const pull =
        next > scale && span > pinch.span + 4
          ? handoff({ ...hit, scale }, element, next)
          : null;
      if (pull !== null) {
        handedOff = true;
        open(hit, x, y, span, pull);
      } else {
        hit.pinch(next, x, y);
        pinch.scale = next;
      }
    };
    const end = (event: TouchEvent) => {
      if (tap && event.type === "touchend" && !event.touches.length)
        onTap(tap.node);
      tap = pinch = null;
      if (!event.targetTouches.length) handedOff = false;
      setTouchPreview(null);
    };
    // OrbitControls receives document pointermoves before touchmove. Keep
    // native orbit/drag for single touches and pinches over empty space.
    const preventDrag = (event: PointerEvent) => {
      if (
        (pinch || handedOff) &&
        event.pointerType === "touch" &&
        event.composedPath().includes(element)
      )
        event.stopPropagation();
    };
    // D3 consumes wheel events at the canvas, before React's bubble phase.
    element.addEventListener("wheel", handleWheel, {
      capture: true,
      passive: false,
    });
    element.addEventListener("touchstart", start, true);
    element.addEventListener("touchmove", move, {
      capture: true,
      passive: false,
    });
    element.addEventListener("touchend", end, true);
    element.addEventListener("touchcancel", end, true);
    window.addEventListener("pointermove", preventDrag, true);
    return () => {
      element.removeEventListener("wheel", handleWheel, true);
      element.removeEventListener("touchstart", start, true);
      element.removeEventListener("touchmove", move, true);
      element.removeEventListener("touchend", end, true);
      element.removeEventListener("touchcancel", end, true);
      window.removeEventListener("pointermove", preventDrag, true);
    };
  }, [root, onTap]);
  return {
    touchPreview,
    onNodeClick(node: PhotoGraphNode, event: MouseEvent) {
      // Both graph libraries synthesize a delayed click after touch release.
      if ((event as PointerEvent).pointerType !== "touch") onTap(node);
    },
  };
}
