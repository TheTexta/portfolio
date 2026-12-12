"use client";

import { useRef } from "react";
import { motion, useInView } from "framer-motion";

import { useReducedMotion } from "@/app/hooks/use-reduced-motion";
import { cn } from "@/lib/cn";

const horizontalRuleTransition = {
  duration: 0.65,
  ease: [0.22, 1, 0.36, 1],
} as const;

type AnimatedHorizontalRuleProps = {
  className?: string;
  edge: "top" | "bottom";
  gutterTicks?: boolean;
};

export function AnimatedHorizontalRule({
  className,
  edge,
  gutterTicks = false,
}: AnimatedHorizontalRuleProps) {
  const ruleRef = useRef<HTMLSpanElement>(null);
  const isInView = useInView(ruleRef, { once: true, amount: 0.8 });
  const shouldReduceMotion = useReducedMotion();
  const lineScale = shouldReduceMotion || isInView ? 1 : 0;
  const transition = shouldReduceMotion
    ? { duration: 0 }
    : horizontalRuleTransition;

  return (
    <>
      <motion.span
        ref={ruleRef}
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 z-10 h-px origin-center bg-ink",
          edge === "top" ? "top-0" : "bottom-0",
          className,
        )}
        initial={{ scaleX: shouldReduceMotion ? 1 : 0 }}
        animate={{ scaleX: lineScale }}
        transition={transition}
      />
      {gutterTicks && edge === "bottom" ? (
        <motion.div
          aria-hidden
          data-header-gutter-ticks
          className="@container/header-gutters pointer-events-none absolute inset-x-5 top-[calc(100%-0.25rem)] z-10 h-7 origin-[center_0.25rem] border-x border-ink sm:inset-x-8 lg:inset-x-12"
          initial={{ scaleY: shouldReduceMotion ? 1 : 0 }}
          animate={{ scaleY: lineScale }}
          transition={transition}
        >
          <div
            data-header-content-ticks
            className="absolute inset-x-0 top-1 mx-auto hidden h-3 max-w-228.25 border-x border-ink @min-[57.125rem]/header-gutters:block"
          />
        </motion.div>
      ) : null}
    </>
  );
}

export function AnimatedFooterTicks() {
  // Observe the full tick area even while the lines are scaled to zero.
  const ticksRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(ticksRef);
  const shouldReduceMotion = useReducedMotion();

  return (
    <div
      ref={ticksRef}
      aria-hidden
      className="@container absolute inset-x-5 bottom-0 sm:inset-x-8 lg:inset-x-12"
    >
      <motion.div
        className="grid origin-bottom grid-cols-1 grid-rows-1 items-end justify-items-center *:col-start-1 *:row-start-1"
        initial={false}
        animate={{ scaleY: shouldReduceMotion || isInView ? 1 : 0 }}
        transition={
          shouldReduceMotion || !isInView
            ? { duration: 0 }
            : horizontalRuleTransition
        }
      >
        <span className="h-6 w-full border-x border-ink" />
        {/* Keep the content, title and article guides at least 4px off the gutters. */}
        <span className="hidden h-8 w-228.25 border-x border-ink @min-[57.5625rem]:block" />
        <span className="hidden h-12 w-200 border-x border-ink @min-[50.5rem]:block" />
        <span className="hidden h-8 w-2xl border-x border-ink @min-[42.5rem]:block" />
        <span className="h-6 w-[calc(100%-4rem)] max-w-160 border-x border-ink" />
        <span className="h-1.5 w-px bg-ink" />
      </motion.div>
    </div>
  );
}
