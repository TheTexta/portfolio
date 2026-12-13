"use client";

import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { PROJECT_ROUTES } from "@/app/components/projects/project-routes";
import { actionStyles, Eyebrow } from "@/app/components/ui/editorial";
import { useElementSize } from "@/app/hooks/use-element-size";
import { useIframeOpenOnClick } from "@/app/hooks/use-iframe-open-on-click";
import { cn } from "@/lib/cn";
import {
  getPreviewFrameSize,
  PREVIEW_SCROLLBAR_GUTTER,
} from "../preview-frame";

type GrailedPlusPreviewProps = {
  className?: string;
  keepMounted?: boolean;
  onPreviewReady?: () => void;
};

const GRAILED_PLUS_HERO_PREVIEW_ROUTE = `${PROJECT_ROUTES.grailedPlus}?view=hero`;
const DESKTOP_PREVIEW_WIDTH = 1280;
const NARROW_PREVIEW_BREAKPOINT = 640;

export default function GrailedPlusPreview({
  className,
  keepMounted = false,
  onPreviewReady,
}: GrailedPlusPreviewProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const iframeClick = useIframeOpenOnClick(
    iframeRef,
    PROJECT_ROUTES.grailedPlus,
    GRAILED_PLUS_HERO_PREVIEW_ROUTE,
  );
  const frameSize = useElementSize(frameRef);

  const previewScale =
    frameSize.width / (DESKTOP_PREVIEW_WIDTH - PREVIEW_SCROLLBAR_GUTTER);
  const hasMeasuredFrame = previewScale > 0;
  const isNarrowFrame =
    hasMeasuredFrame && frameSize.width < NARROW_PREVIEW_BREAKPOINT;

  useEffect(() => {
    if (isNarrowFrame) onPreviewReady?.();
  }, [isNarrowFrame, onPreviewReady]);

  return (
    <div
      ref={frameRef}
      className={cn("relative size-full overflow-hidden bg-canvas", className)}
    >
      {isNarrowFrame ? (
        <Link
          aria-label="Open the full Grailed Plus site"
          href={PROJECT_ROUTES.grailedPlus}
          className="flex h-full flex-col justify-between gap-2 overflow-y-auto p-3 hover:no-underline sm:p-5"
        >
          <div>
            <Eyebrow className="font-normal tracking-normal text-muted">
              Grailed Plus
            </Eyebrow>
            <h2
              id="grailed-plus-preview-title"
              className="mt-2 max-w-sm text-2xl leading-none font-light sm:text-3xl"
            >
              Desktop experience.
            </h2>
            <p className="mt-2 max-w-sm text-xs leading-4 text-muted sm:text-sm">
              This preview uses sample listings and is designed for a wider
              screen.
            </p>
          </div>
          <span
            className={cn(
              actionStyles({ size: "lg", variant: "primary" }),
              "w-full shrink-0 tracking-normal sm:w-fit",
            )}
          >
            Open Grailed Plus
            <ArrowUpRight aria-hidden className="size-4" strokeWidth={1.75} />
          </span>
        </Link>
      ) : null}
      {(!isNarrowFrame || keepMounted) && (
        <iframe
          ref={iframeRef}
          src={GRAILED_PLUS_HERO_PREVIEW_ROUTE}
          title="Grailed Plus product hero preview"
          loading="lazy"
          referrerPolicy="strict-origin"
          scrolling="auto"
          aria-hidden={isNarrowFrame}
          inert={isNarrowFrame}
          tabIndex={isNarrowFrame ? -1 : undefined}
          onPointerEnter={iframeClick.onPointerEnter}
          onPointerLeave={iframeClick.onPointerLeave}
          onMouseEnter={iframeClick.onMouseEnter}
          onMouseLeave={iframeClick.onMouseLeave}
          onLoad={() => {
            iframeClick.onLoad();
            onPreviewReady?.();
          }}
          onError={onPreviewReady}
          className={cn(
            "absolute top-0 left-0 block border-0 bg-canvas",
            isNarrowFrame && "invisible",
          )}
          style={
            hasMeasuredFrame
              ? {
                  ...getPreviewFrameSize(
                    frameSize.width,
                    frameSize.height,
                    previewScale,
                  ),
                  transform: `scale(${previewScale})`,
                  transformOrigin: "top left",
                }
              : {
                  height: "100%",
                  visibility: "hidden",
                  width: "100%",
                }
          }
        />
      )}
    </div>
  );
}
