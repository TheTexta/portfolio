"use client";

import { type ReactNode, useRef } from "react";
import { motion, useInView } from "framer-motion";

import { useReducedMotion } from "@/app/hooks/use-reduced-motion";
import { cn } from "@/lib/cn";

const editorialLineTransition = {
  duration: 0.65,
  ease: [0.22, 1, 0.36, 1],
} as const;

export function AnimatedEditorialRuleHeading({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const headingRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(headingRef, { once: true, amount: 0.8 });
  const shouldReduceMotion = useReducedMotion();
  const lineScale = shouldReduceMotion || isInView ? 1 : 0;

  return (
    <div
      ref={headingRef}
      className={cn(
        "relative grid h-16.5 w-full grid-cols-[minmax(0,1fr)_fit-content(100%)_minmax(0,1fr)] items-center gap-3 md:h-18 md:px-8 lg:px-12",
        className,
      )}
    >
      <motion.span
        aria-hidden
        className="h-px origin-right bg-ink"
        initial={{ scaleX: shouldReduceMotion ? 1 : 0 }}
        animate={{ scaleX: lineScale }}
        transition={
          shouldReduceMotion ? { duration: 0 } : editorialLineTransition
        }
      />
      <h2 className="text-center text-xs leading-none font-semibold uppercase [text-box:trim-both_cap_alphabetic] md:font-display md:text-[length:var(--medium-text-size)] md:font-light md:normal-case">
        {children}
      </h2>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-5 top-1/2 h-7 -translate-y-1/2 border-x border-ink md:hidden"
      />
      <motion.span
        aria-hidden
        className="h-px origin-left bg-ink"
        initial={{ scaleX: shouldReduceMotion ? 1 : 0 }}
        animate={{ scaleX: lineScale }}
        transition={
          shouldReduceMotion ? { duration: 0 } : editorialLineTransition
        }
      />
    </div>
  );
}
