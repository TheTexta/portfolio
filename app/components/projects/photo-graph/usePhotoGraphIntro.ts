"use client";

import type { MotionValue } from "framer-motion";
import { useCallback } from "react";

import { getPhotoGraphLinkValue } from "@/lib/photo-graph/force-graph";

import { LINK_CUT } from "./link-flow";
import type { PhotoGraphLink, PhotoGraphNode } from "./types";

type UsePhotoGraphIntroArgs = {
  revealProgress: MotionValue<number>;
  getLinkStops: (link: PhotoGraphLink) => Float32Array;
  activeDarkMode: boolean;
};

function resolveNode(node: string | PhotoGraphNode) {
  return typeof node === "object" ? node : null;
}

export function usePhotoGraphIntro({
  revealProgress,
  getLinkStops,
  activeDarkMode,
}: UsePhotoGraphIntroArgs) {
  const linkCanvasObject = useCallback(
    (
      link: PhotoGraphLink,
      context: CanvasRenderingContext2D,
      globalScale: number,
    ) => {
      const strength =
        getPhotoGraphLinkValue(link) * (activeDarkMode ? 0.72 : 1);
      if (strength <= 0) {
        return;
      }

      const source = resolveNode(link.source);
      const target = resolveNode(link.target);
      if (
        !source ||
        !target ||
        !Number.isFinite(source.x) ||
        !Number.isFinite(source.y) ||
        !Number.isFinite(target.x) ||
        !Number.isFinite(target.y)
      ) {
        return;
      }

      const progress = revealProgress.get();
      if (progress <= 0) {
        return;
      }

      const sourceX = source.x ?? 0;
      const sourceY = source.y ?? 0;
      const targetX = target.x ?? 0;
      const targetY = target.y ?? 0;
      const midpointX = (sourceX + targetX) / 2;
      const midpointY = (sourceY + targetY) / 2;

      context.save();
      context.beginPath();
      context.moveTo(sourceX, sourceY);
      context.lineTo(
        sourceX + (midpointX - sourceX) * progress,
        sourceY + (midpointY - sourceY) * progress,
      );
      context.moveTo(targetX, targetY);
      context.lineTo(
        targetX + (midpointX - targetX) * progress,
        targetY + (midpointY - targetY) * progress,
      );
      const stops = getLinkStops(link);
      const ink = activeDarkMode ? "255,255,255" : "0,0,0";
      if (stops.every((alpha) => alpha === stops[0])) {
        context.strokeStyle = `rgba(${ink},${strength * stops[0]})`;
      } else {
        const gradient = context.createLinearGradient(
          sourceX,
          sourceY,
          targetX,
          targetY,
        );
        stops.forEach((alpha, index) => {
          // Only the ends of a constant-opacity run need gradient stops.
          if (alpha === stops[index - 1] && alpha === stops[index + 1]) return;
          const previous = stops[index - 1];
          if (index > 0 && Math.abs(alpha - previous) > LINK_CUT) {
            const cut = (index - 0.5) / (stops.length - 1);
            gradient.addColorStop(cut, `rgba(${ink},${strength * previous})`);
            gradient.addColorStop(cut, `rgba(${ink},${strength * alpha})`);
          }
          gradient.addColorStop(
            index / (stops.length - 1),
            `rgba(${ink},${strength * alpha})`,
          );
        });
        context.strokeStyle = gradient;
      }
      context.lineWidth = 1 / Math.max(globalScale, Number.EPSILON);
      context.stroke();
      context.restore();
    },
    [getLinkStops, revealProgress, activeDarkMode],
  );

  return { linkCanvasObject };
}
