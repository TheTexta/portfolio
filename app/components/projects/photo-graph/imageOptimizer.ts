import {
  CANVAS_IMAGE_QUALITY,
  PHOTO_GRAPH_IMAGE_WIDTHS,
} from "@/lib/image-optimization";
import { photoGraphMediaUrl } from "@/lib/photo-graph/media-url";

type OptimizableNode = {
  w: number;
};

export function pickAllowedWidth(
  targetWidth: number,
  widths: readonly number[] = PHOTO_GRAPH_IMAGE_WIDTHS,
) {
  if (!Number.isFinite(targetWidth) || targetWidth <= 0) {
    return widths[0];
  }

  for (const width of widths) {
    if (width >= targetWidth) {
      return width;
    }
  }

  return widths[widths.length - 1];
}

export function getNodeScreenWidth(node: OptimizableNode, zoom: number) {
  return node.w * zoom;
}

export function computeTargetImageWidth(
  node: OptimizableNode,
  zoom: number,
  dpr: number,
) {
  const desiredWidth = Math.ceil(getNodeScreenWidth(node, zoom) * dpr);
  return pickAllowedWidth(desiredWidth);
}

export function shouldUpgradeWidth(
  currentWidth: number | undefined,
  nextWidth: number,
) {
  if (!currentWidth) return true;
  return nextWidth > currentWidth;
}

function legacyImageUrl(
  storagePath: string | undefined,
  sourceUrl: string | undefined,
  width: number,
  quality = CANVAS_IMAGE_QUALITY,
) {
  if (!storagePath) {
    return sourceUrl ?? null;
  }

  try {
    return (
      photoGraphMediaUrl({ storagePath }, { width, quality }) ??
      sourceUrl ??
      null
    );
  } catch {
    return sourceUrl ?? null;
  }
}

export function buildOptimizedImageCandidates(
  storagePath: string | undefined,
  sourceUrl: string | undefined,
  width: number,
  quality = CANVAS_IMAGE_QUALITY,
  storageProvider?: "r2",
) {
  let optimized: string | undefined | null;
  let original: string | undefined | null;
  if (storageProvider === "r2") {
    try {
      const reference = { storagePath, storageProvider } as const;
      optimized = photoGraphMediaUrl(reference, { width, quality });
      original = photoGraphMediaUrl(reference);
    } catch {
      return [];
    }
  } else {
    optimized = legacyImageUrl(storagePath, sourceUrl, width, quality);
    original = sourceUrl;
  }
  return [optimized, original].filter(
    (value, index, values): value is string =>
      typeof value === "string" &&
      value.length > 0 &&
      values.indexOf(value) === index,
  );
}
