"use client";

import {
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  useRef,
} from "react";
import { motion, useInView } from "framer-motion";

import { useReducedMotion } from "@/app/hooks/use-reduced-motion";
import { cn } from "@/lib/cn";
import { ElasticCorners } from "./elastic-corners";

const borderLineTransition = {
  duration: 0.65,
  ease: [0.22, 1, 0.36, 1],
} as const;

type BorderCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

const cornerClassNames: Record<BorderCorner, string> = {
  "top-left": "",
  "top-right": "col-start-3",
  "bottom-left": "row-start-3",
  "bottom-right": "col-start-3 row-start-3",
};

const horizontalClassNames: Record<BorderCorner, string> = {
  "top-left": "-bottom-px left-[var(--corner-offset,0px)] origin-right",
  "top-right": "right-[var(--corner-offset,0px)] -bottom-px origin-left",
  "bottom-left": "-top-px left-[var(--corner-offset,0px)] origin-right",
  "bottom-right": "-top-px right-[var(--corner-offset,0px)] origin-left",
};

const verticalClassNames: Record<BorderCorner, string> = {
  "top-left": "top-[var(--corner-offset,0px)] -right-px origin-bottom",
  "top-right": "top-[var(--corner-offset,0px)] -left-px origin-bottom",
  "bottom-left": "-right-px bottom-[var(--corner-offset,0px)] origin-top",
  "bottom-right": "bottom-[var(--corner-offset,0px)] -left-px origin-top",
};

type AnimatedBorderCornerProps = {
  corner: BorderCorner;
  lineScale: number;
  initialScale: number;
};

function AnimatedBorderCorner({
  corner,
  lineScale,
  initialScale,
}: AnimatedBorderCornerProps) {
  return (
    <span
      aria-hidden
      data-border-corner={corner}
      className={cn(
        "pointer-events-none relative min-w-0",
        cornerClassNames[corner],
      )}
    >
      <motion.span
        className={cn(
          "absolute inset-x-0 h-px bg-ink",
          horizontalClassNames[corner],
        )}
        initial={{ scaleX: initialScale }}
        animate={{ scaleX: lineScale }}
        transition={initialScale === 1 ? { duration: 0 } : borderLineTransition}
      />
      <motion.span
        className={cn(
          "absolute inset-y-0 w-px bg-ink",
          verticalClassNames[corner],
        )}
        initial={{ scaleY: initialScale }}
        animate={{ scaleY: lineScale }}
        transition={initialScale === 1 ? { duration: 0 } : borderLineTransition}
      />
    </span>
  );
}

type AnimatedBorderContainerProps = HTMLAttributes<HTMLDivElement> & {
  centerWidth?: string;
  interactiveCorners?: boolean;
  topLabel?: ReactNode;
  children: ReactNode;
};

export function AnimatedBorderContainer({
  className,
  children,
  centerWidth = "70%",
  interactiveCorners = false,
  topLabel,
  style,
  ...props
}: AnimatedBorderContainerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(containerRef, { once: true, amount: 0.45 });
  const shouldReduceMotion = useReducedMotion();
  const lineScale = shouldReduceMotion || isInView ? 1 : 0;
  const initialScale = shouldReduceMotion ? 1 : 0;

  return (
    <div
      ref={containerRef}
      className={cn(
        "grid size-full grid-cols-[minmax(0,1fr)_var(--border-center-width)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_fit-content(100%)_minmax(0,1fr)]",
        className,
      )}
      style={
        {
          ...style,
          "--border-center-width": centerWidth,
        } as CSSProperties
      }
      {...props}
    >
      <AnimatedBorderCorner
        corner="top-left"
        initialScale={initialScale}
        lineScale={lineScale}
      />
      <AnimatedBorderCorner
        corner="top-right"
        initialScale={initialScale}
        lineScale={lineScale}
      />
      <div
        className={cn(
          "relative col-start-2 row-start-2 min-w-0 after:pointer-events-none after:absolute after:inset-0 after:border after:border-ink",
          topLabel != null && "flex min-h-0 flex-col",
        )}
      >
        {topLabel != null ? (
          <div
            data-border-label
            className="absolute bottom-[calc(100%-1px)] left-1/2 z-10 w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 bg-canvas px-3 text-center"
          >
            {topLabel}
          </div>
        ) : null}
        {children}
        {interactiveCorners && (
          <ElasticCorners
            frameRef={containerRef}
            reducedMotion={shouldReduceMotion}
          />
        )}
      </div>
      <AnimatedBorderCorner
        corner="bottom-left"
        initialScale={initialScale}
        lineScale={lineScale}
      />
      <AnimatedBorderCorner
        corner="bottom-right"
        initialScale={initialScale}
        lineScale={lineScale}
      />
    </div>
  );
}
