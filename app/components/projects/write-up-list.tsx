"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { useState } from "react";

import type { ProjectDefinition, ProjectId } from "./project-catalog";
import { getProjectHoverTransition } from "./project-hover-motion";
import { useReducedMotion } from "@/app/hooks/use-reduced-motion";

export default function WriteUpList({
  projects,
}: {
  projects: readonly ProjectDefinition[];
}) {
  const [expandedId, setExpandedId] = useState<ProjectId | null>(null);
  const shouldReduceMotion = useReducedMotion();
  const transition = getProjectHoverTransition(shouldReduceMotion);

  return (
    <nav
      aria-label="Project write-ups"
      data-write-up-list
      tabIndex={0}
      className="min-h-0 min-w-0 overflow-visible focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ink md:flex-1 md:overflow-y-auto md:overscroll-y-contain"
    >
      <ul>
        {projects.map((project) => {
          const expanded = expandedId === project.id;
          const synopsisId = `write-up-synopsis-${project.id}`;

          return (
            <li
              key={project.id}
              data-write-up-id={project.id}
              className="border-b border-ink/25 last:border-b-0 md:border-ink"
              onPointerEnter={(event) => {
                if (
                  event.pointerType === "mouse" &&
                  window.matchMedia(
                    "(min-width: 48rem) and (hover: hover) and (pointer: fine)",
                  ).matches
                ) {
                  setExpandedId(project.id);
                }
              }}
              onPointerLeave={(event) => {
                if (
                  event.pointerType === "mouse" &&
                  window.matchMedia(
                    "(min-width: 48rem) and (hover: hover) and (pointer: fine)",
                  ).matches &&
                  !event.currentTarget.contains(document.activeElement)
                ) {
                  setExpandedId((current) =>
                    current === project.id ? null : current,
                  );
                }
              }}
              onFocusCapture={(event) => {
                if (
                  event.target instanceof HTMLAnchorElement &&
                  event.target.matches(":focus-visible")
                ) {
                  setExpandedId(project.id);
                }
              }}
              onBlurCapture={(event) => {
                if (
                  !event.currentTarget.contains(event.relatedTarget) &&
                  !event.currentTarget.matches(":hover")
                ) {
                  setExpandedId((current) =>
                    current === project.id ? null : current,
                  );
                }
              }}
            >
              <div className="flex">
                <Link
                  href={project.writeUpHref!}
                  aria-expanded={expanded}
                  aria-controls={synopsisId}
                  aria-describedby={expanded ? synopsisId : undefined}
                  className="flex h-12 min-w-0 flex-1 items-center justify-start px-3 text-left text-xs leading-none font-semibold tracking-normal uppercase hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink md:justify-end md:text-right md:text-sm md:font-medium"
                  onKeyDown={(event) => {
                    if (event.key === " ") {
                      event.preventDefault();
                      setExpandedId(expanded ? null : project.id);
                    }
                  }}
                >
                  {project.title}
                </Link>
                <button
                  type="button"
                  aria-label={`${expanded ? "Hide" : "Show"} ${project.title} synopsis`}
                  aria-expanded={expanded}
                  aria-controls={synopsisId}
                  className="flex h-12 w-11 shrink-0 items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink md:[@media(hover:hover)_and_(pointer:fine)]:hidden"
                  onClick={() =>
                    setExpandedId((current) =>
                      current === project.id ? null : project.id,
                    )
                  }
                >
                  <span aria-hidden="true" className="relative size-[13px]">
                    <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-current" />
                    {!expanded ? (
                      <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-current" />
                    ) : null}
                  </span>
                </button>
              </div>
              <motion.div
                id={synopsisId}
                aria-hidden={!expanded}
                inert={!expanded}
                className="overflow-hidden"
                initial={false}
                animate={{
                  height: expanded ? "auto" : 0,
                  opacity: expanded ? 1 : 0,
                }}
                transition={transition}
              >
                <p className="px-3 pb-3 text-left text-sm leading-6 text-muted">
                  {project.summary}
                </p>
              </motion.div>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
