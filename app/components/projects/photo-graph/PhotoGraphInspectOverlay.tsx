"use client";

import { Download, X } from "lucide-react";
import { useMotionValue } from "framer-motion";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { ControlAnchor, ControlButton } from "@/app/components/ui/control";
import { getPhotographDescription } from "@/lib/photo-graph/descriptions";

import { photoGraphControlTextClass } from "./config";
import type { InspectMetadata, InspectTarget } from "./types";
import {
  inspectFrame,
  inspectScale,
  type InspectViewRef,
} from "./inspect-view";
import { bindInspectMotion, origin } from "./inspect-motion";
import { buildInspectFilename, convertSizeToMb, isAbortError } from "./utils";

type PhotoGraphInspectOverlayProps = {
  target: InspectTarget | null;
  standalone: boolean;
  is3D: boolean;
  inspectViewRef: InspectViewRef;
  reducedMotion: boolean;
  restoreFocus: () => void;
  onCloseComplete: () => void;
};

export default function PhotoGraphInspectOverlay({
  target,
  standalone,
  is3D,
  inspectViewRef,
  reducedMotion,
  restoreFocus,
  onCloseComplete,
}: PhotoGraphInspectOverlayProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const zoom = useMotionValue(origin);
  const controller = useRef<ReturnType<typeof bindInspectMotion> | null>(null);
  const restoreFocusRef = useRef(restoreFocus);
  const [displayUrl, setDisplayUrl] = useState<string | null>(null);
  const [inspectMetadata, setInspectMetadata] =
    useState<InspectMetadata | null>(null);
  const requestClose = () => controller.current?.close();
  useEffect(() => {
    restoreFocusRef.current = restoreFocus;
  }, [restoreFocus]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;

    if (!target) {
      if (dialog?.open) {
        dialog.close();
      }
      setDisplayUrl(null);
      setInspectMetadata(null);
      return;
    }

    setDisplayUrl(target.previewUrl);
    setInspectMetadata({
      resolution: null,
      sizeMb: null,
      downloadUrl: null,
      filename: buildInspectFilename(target.id, target.originalUrl),
      status: "loading",
    });

    if (standalone) dialog?.showModal();
    else dialog?.show();
    dialog?.querySelector("button")?.focus({ preventScroll: true });

    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, [target, standalone]);

  // Wait until React has removed inert from the underlying preview.
  useEffect(() => {
    if (!target) return;
    return () => restoreFocusRef.current();
  }, [target]);

  useLayoutEffect(() => {
    const pane = dialogRef.current?.parentElement;
    if (!target || !pane) return;
    const controls = bindInspectMotion(
      pane,
      target.gesture,
      reducedMotion,
      zoom,
      onCloseComplete,
    );
    controller.current = controls;
    return () => {
      controller.current = null;
      controls.destroy();
    };
  }, [target, zoom, reducedMotion, onCloseComplete]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const image = imageRef.current;
    const canvas = canvasRef.current;
    const bar = barRef.current;
    if (!target || !dialog || !image || !canvas || !bar) return;
    // The force graph is paused. Coalesce decoded neighbours into one redraw
    // even after the spring stops, without starting another image demand scan.
    let redraw = 0;
    let refresh = 0;
    const invalidate = () => {
      if (!redraw)
        redraw = requestAnimationFrame(() => {
          redraw = 0;
          paint(false);
        });
    };
    const view = inspectViewRef.current?.(target.id, invalidate) ?? null;
    let width = 0,
      height = 0,
      barHeight = 0,
      fit = 1;
    const paint = (cameraChanged = true) => {
      if (!dialog.open || !width || !height) return;
      const movement = zoom.get();
      const frame = inspectFrame(
        target,
        view,
        width,
        height,
        barHeight,
        movement,
        is3D && controller.current?.pullingBack,
      );
      view?.paint(frame, canvas);
      if (cameraChanged && view && !refresh) {
        refresh = window.setTimeout(() => {
          refresh = 0;
          view.refreshImages();
        }, 100);
      }
      const w = target.w * frame.scale;
      const h = target.h * frame.scale;
      image.style.transform = `translate(${frame.x - w / 2}px, ${frame.y - h / 2}px) scale(${frame.scale / fit})`;
      bar.style.transform = `translateY(${Math.max(0, 1 - movement.bar) * 100}%)`;
    };
    const resize = () => {
      width = dialog.clientWidth;
      height = dialog.clientHeight;
      barHeight = bar.offsetHeight;
      fit = inspectScale(target, width, height, barHeight);
      image.style.width = `${target.w * fit}px`;
      image.style.height = `${target.h * fit}px`;
      paint();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(dialog);
    observer.observe(bar);
    // WebGL clears its buffer when the graph resizes it, which can happen
    // after the dialog has already repainted at the new viewport dimensions.
    const buffer = new MutationObserver(() => paint());
    if (view?.surface) {
      buffer.observe(view.surface, { attributeFilter: ["width", "height"] });
    }
    const unsubscribe = zoom.on("change", () => paint());
    resize();
    return () => {
      cancelAnimationFrame(redraw);
      clearTimeout(refresh);
      view?.dispose();
      observer.disconnect();
      buffer.disconnect();
      bar.style.removeProperty("transform");
      unsubscribe();
    };
  }, [inspectViewRef, is3D, target, zoom]);

  useEffect(() => {
    if (!target || !standalone) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    const previousOverscrollBehavior = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";

    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscrollBehavior;
    };
  }, [target, standalone]);

  useEffect(() => {
    if (!target) {
      return;
    }

    const abortController = new AbortController();
    let objectUrl: string | null = null;

    const loadInspectMetadata = async () => {
      try {
        const response = await fetch(target.originalUrl, {
          cache: "no-store",
          signal: abortController.signal,
        });

        if (!response.ok) {
          throw new Error(
            `Failed to fetch original image: ${response.status} ${response.statusText}`,
          );
        }

        const blob = await response.blob();
        if (abortController.signal.aborted) {
          return;
        }

        objectUrl = URL.createObjectURL(blob);
        const original = new Image();
        original.src = objectUrl;
        await original.decode();
        if (abortController.signal.aborted) return;
        setDisplayUrl(objectUrl);
        setInspectMetadata((current) =>
          current
            ? {
                ...current,
                sizeMb: convertSizeToMb(blob.size),
                downloadUrl: objectUrl,
                filename: buildInspectFilename(
                  target.id,
                  target.originalUrl,
                  blob.type,
                ),
                status: "ready",
              }
            : current,
        );
      } catch (error) {
        if (!abortController.signal.aborted && !isAbortError(error)) {
          console.error(error);
          setInspectMetadata((current) =>
            current
              ? {
                  ...current,
                  downloadUrl: null,
                  sizeMb: null,
                  status: "error",
                }
              : current,
          );
        }
      }
    };

    void loadInspectMetadata();

    return () => {
      abortController.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [target]);

  if (!target) {
    return null;
  }

  const metadataStatus = inspectMetadata?.status ?? "loading";
  const resolutionText = inspectMetadata?.resolution
    ? `${inspectMetadata.resolution.width} x ${inspectMetadata.resolution.height}`
    : metadataStatus === "error"
      ? "Unavailable"
      : "Loading...";
  const sizeText =
    inspectMetadata?.sizeMb != null
      ? `${inspectMetadata.sizeMb.toFixed(2)} MB`
      : metadataStatus === "error"
        ? "Unavailable"
        : "Loading...";
  const photo = (
    // eslint-disable-next-line @next/next/no-img-element -- Original-size metadata and local object URLs.
    <img
      ref={imageRef}
      crossOrigin="anonymous"
      draggable={false}
      src={displayUrl ?? target.previewUrl}
      alt={
        getPhotographDescription(target) ??
        `Photograph ${target.id}; subject description unavailable`
      }
      className="absolute top-0 left-0 max-w-none origin-top-left object-contain"
      onError={(event) => {
        event.currentTarget.style.opacity = "0";
      }}
      onLoad={(event) => {
        const { naturalWidth, naturalHeight } = event.currentTarget;
        event.currentTarget.style.opacity = "";
        setInspectMetadata((current) =>
          current
            ? {
                ...current,
                resolution: { width: naturalWidth, height: naturalHeight },
              }
            : current,
        );
      }}
    />
  );

  return (
    <dialog
      ref={dialogRef}
      aria-label={`Inspect photograph ${target.id}`}
      onKeyDown={(event) => {
        if (["Escape", "ArrowLeft", "ArrowRight"].includes(event.key)) {
          event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            requestClose();
          }
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          requestClose();
        }
      }}
      className={`@container inset-0 z-20 m-0 max-h-none max-w-none touch-none overflow-clip border-0 bg-transparent p-0 text-ink backdrop:bg-transparent ${standalone ? "fixed h-dvh w-dvw" : "absolute size-full"}`}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={
          is3D
            ? "hidden"
            : "pointer-events-none absolute inset-0 size-full bg-canvas"
        }
      />
      {photo}
      <div
        ref={barRef}
        className={`absolute inset-x-0 bottom-0 grid grid-cols-[1fr_auto_1fr] border-t border-ink bg-canvas ${standalone ? "h-[calc(3rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)]" : "h-12"}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex">
          <ControlButton
            layout="action"
            className={`h-full min-w-12 shrink-0 border-y-0 border-l-0 px-3 focus-visible:-outline-offset-2 @3xl:px-4 ${photoGraphControlTextClass}`}
            size="sm"
            aria-label="Close inspect overlay"
            onClick={requestClose}
          >
            <X aria-hidden className="size-4" />
            <span className="hidden @3xl:inline">Close</span>
          </ControlButton>
        </div>

        <div
          aria-live="polite"
          className={`flex min-w-0 flex-col items-center justify-center overflow-hidden px-2 tabular-nums @sm:flex-row @sm:gap-4 @3xl:gap-6 ${photoGraphControlTextClass}`}
        >
          <p className="truncate">
            <span className="sr-only @3xl:not-sr-only">Resolution: </span>
            {resolutionText}
          </p>
          <p className="truncate">
            <span className="sr-only @3xl:not-sr-only">Original Size: </span>
            {sizeText}
          </p>
        </div>
        <div className="flex justify-end">
          <ControlAnchor
            href={inspectMetadata?.downloadUrl ?? undefined}
            download={inspectMetadata?.filename}
            layout="action"
            size="md"
            className={`h-full min-w-12 shrink-0 gap-2 border-y-0 border-r-0 focus-visible:-outline-offset-2 ${photoGraphControlTextClass} ${
              inspectMetadata?.downloadUrl
                ? ""
                : "pointer-events-none opacity-50"
            }`}
            aria-disabled={!inspectMetadata?.downloadUrl}
          >
            <span className="sr-only @3xl:not-sr-only">Download Original</span>
            <Download aria-hidden className="size-4" />
          </ControlAnchor>
        </div>
      </div>
    </dialog>
  );
}
