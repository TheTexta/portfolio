import type { RefObject } from "react";

export type ZoomGesture = { x: number; y: number; pull: number; span?: number };

export type InspectMotion = {
  zoom: number;
  centre: number;
  bar: number;
  dx: number;
  dy: number;
};

export function pinchSpan(touches: TouchList) {
  return Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY,
  );
}

export function wheelPixels(event: WheelEvent) {
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
  return event.deltaY * unit * (event.ctrlKey ? 10 : 1);
}

export type InspectFrame = {
  zoom: number;
  pullingBack?: boolean;
  x: number;
  y: number;
  scale: number;
  width: number;
  height: number;
};

// A temporary camera isolates the inspection zoom from pan/zoom limits,
// simulation state and the user's saved camera in each renderer.
export type InspectView = {
  // Reproject the return position if the viewport changes during inspection.
  origin: (
    width: number,
    height: number,
  ) => Pick<InspectFrame, "x" | "y" | "scale">;
  surface?: HTMLCanvasElement;
  paint: (frame: InspectFrame, canvas: HTMLCanvasElement) => void;
  refreshImages: () => void;
  dispose: () => void;
};

export type InspectViewRef = RefObject<
  ((id: string, invalidate: () => void) => InspectView | null) | null
>;

export function inspectScale(
  photo: { w: number; h: number },
  width: number,
  height: number,
  barHeight = 48,
) {
  const available = Math.max(1, height - barHeight);
  const gutter = Math.min(32, available * 0.06, width * 0.04);
  return Math.min(
    (width - 2 * gutter) / photo.w,
    (available - 2 * gutter) / photo.h,
  );
}

export function inspectFrame(
  photo: { w: number; h: number; gesture?: ZoomGesture },
  view: InspectView | null,
  width: number,
  height: number,
  barHeight: number,
  { zoom, centre, bar, dx, dy }: InspectMotion,
  pullingBack = false,
): InspectFrame {
  const scale = inspectScale(photo, width, height, barHeight);
  const x = width / 2;
  const y = Math.max(1, height - barHeight) / 2;
  const start = view?.origin(width, height) ?? { x, y, scale };
  if (pullingBack) {
    // Keep the photo centred in the space above the receding controls,
    // even if the pointer or pinch midpoint was originally off-axis.
    const farScale = Math.min(start.scale, scale * 0.6);
    return {
      zoom,
      pullingBack,
      width,
      height,
      x,
      y: (height - barHeight * bar) / 2,
      scale: farScale + (scale - farScale) * zoom,
    };
  }
  // Only the uncentred part of the zoom is anchored to the pointer. At
  // either end the offset vanishes, including after reversing mid-spring.
  const anchor = photo.gesture ?? start;
  const offset = (scale / start.scale - 1) * (zoom - centre);
  return {
    zoom,
    width,
    height,
    x: start.x + (x - start.x) * centre + (start.x - anchor.x) * offset + dx,
    y: start.y + (y - start.y) * centre + (start.y - anchor.y) * offset + dy,
    scale: start.scale + (scale - start.scale) * zoom,
  };
}
