"use client";

import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { AnimatePresence, motion, type Transition } from "framer-motion";
import Image from "next/image";
import {
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import ProjectGallery from "./project-gallery";
import { useProjectBrowserNavigation } from "./use-project-browser-navigation";

import {
  getAdjacentProjects,
  getProject,
  getProjectHref,
  browserProjects as projectCatalog,
  type ProjectDefinition,
  type ProjectId,
} from "@/app/components/projects/project-catalog";
import ProjectLivePreview from "@/app/components/projects/project-live-preview";
import ProjectTitle from "@/app/components/projects/project-title";
import { useElementSize } from "@/app/hooks/use-element-size";
import { useReducedMotion } from "@/app/hooks/use-reduced-motion";
import { cn } from "@/lib/cn";

import {
  ActionLink,
  EditorialGutter,
  AnimatedHorizontalRule,
  EditorialRuleHeading,
  EDITORIAL_HEADER_CONTROL_CLASS,
  Eyebrow,
} from "@/app/components/ui/editorial";
import { useProjectRailMotion } from "@/app/components/projects/use-project-rail-motion";
import styles from "@/app/components/projects/project-browser.module.css";
import { projectHoverCssTransition } from "./project-hover-motion";

const RAIL_ONE = projectCatalog;
const RAIL_QUERY = "(min-width: 48rem)";

function subscribeToRailLayout(onChange: () => void) {
  const query = window.matchMedia(RAIL_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getRailLayout() {
  return window.matchMedia(RAIL_QUERY).matches;
}

const MOTION_EASE = [0.22, 1, 0.36, 1] as const;
const MOTION_DURATION = 0.65;
const SIDE_PREVIEW_VIEWPORT_WIDTH = 1024;
const FOCUS_CONTROL_CLASS = cn(
  EDITORIAL_HEADER_CONTROL_CLASS,
  "size-11 cursor-pointer appearance-none justify-center bg-transparent",
);

function getStandardTransition(
  shouldReduceMotion: boolean | null,
  duration = MOTION_DURATION,
): Transition {
  return shouldReduceMotion ? { duration: 0 } : { duration, ease: MOTION_EASE };
}

type RailProps = {
  projects: readonly ProjectDefinition[];
  direction: "forward" | "reverse";
  railLabel: string;
  groupRef: RefObject<HTMLDivElement | null>;
  trackRef: RefObject<HTMLDivElement | null>;
  touchInfoKey: string | null;
  onTouchInfoChange: (cardKey: string | null) => void;
  onFocusProject: ReturnType<typeof useProjectBrowserNavigation>["openFocus"];
};

function isTouchPresentation() {
  return window.matchMedia("(hover: none), (pointer: coarse)").matches;
}

type ProjectCardProps = {
  project: ProjectDefinition;
  cardKey: string;
  layout: "rail" | "stack";
  infoVisible: boolean;
  onTouchInfoChange: (cardKey: string | null) => void;
  onFocusProject: RailProps["onFocusProject"];
};

function ProjectCard({
  project,
  cardKey,
  layout,
  infoVisible,
  onTouchInfoChange,
  onFocusProject,
}: ProjectCardProps) {
  return (
    <article
      data-project-id={project.id}
      data-card-key={cardKey}
      className={cn(
        "project-mini-view group/card relative shrink-0 border-ink bg-surface focus-within:z-1 hover:z-1",
        layout === "rail"
          ? "h-[clamp(16rem,26vw,24rem)] w-[calc(clamp(16rem,26vw,24rem)*var(--aspect))]"
          : "aspect-[var(--aspect)] h-auto w-full",
      )}
      style={
        {
          "--aspect": project.posterAspectRatio,
          "--project-hover-transition": projectHoverCssTransition,
        } as React.CSSProperties
      }
    >
      <div className="project-mini-view-media relative size-full origin-center overflow-hidden border border-ink">
        <button
          type="button"
          data-project-trigger
          className="group absolute inset-0 z-10 size-full cursor-pointer text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
          aria-label={`Show ${project.title} in focus view`}
          onClick={(event) => {
            if (isTouchPresentation() && !infoVisible) {
              onTouchInfoChange(cardKey);
              return;
            }

            onFocusProject(project.id, cardKey, event.detail > 0);
          }}
        >
          <Image
            src={project.previewPosterSrc ?? project.posterSrc}
            alt={project.posterAlt}
            fill
            sizes={
              layout === "stack"
                ? "calc(100vw - 1rem)"
                : "calc(clamp(16rem, 26vw, 24rem) * 2)"
            }
            className="object-cover"
          />
        </button>

        <a
          href={getProjectHref(project)}
          role="button"
          tabIndex={infoVisible ? 0 : -1}
          className={cn(
            "project-mini-view-info pointer-events-none absolute inset-x-0 bottom-0 z-20 block max-h-full cursor-pointer overflow-hidden bg-canvas text-ink no-underline opacity-100 group-focus-within/card:pointer-events-auto group-hover/card:pointer-events-auto",
            infoVisible &&
              "project-mini-view-info--visible pointer-events-auto",
          )}
          aria-label={`View ${project.title} details`}
          onClick={(event) => {
            if (
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            ) {
              return;
            }

            event.preventDefault();
            event.stopPropagation();
            onFocusProject(project.id, cardKey, event.detail > 0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              event.stopPropagation();
              onFocusProject(project.id, cardKey);
            }
          }}
        >
          <div className="flex min-h-12 items-center gap-3 border-t border-ink px-3">
            <ProjectTitle
              as="h3"
              className={cn(
                "min-w-0 flex-1 truncate",
                project.titleTreatment === "nepo" &&
                  "overflow-visible! text-clip!",
              )}
              context="rail"
              treatment={project.titleTreatment}
            >
              {project.title}
            </ProjectTitle>
          </div>
          <div className="border-t border-ink px-3 pt-2 pb-3">
            <p className="truncate text-[0.625rem] leading-[0.625rem] font-medium text-muted uppercase">
              {project.technologies.join(" / ")}
            </p>
            <div className="mt-2">
              <p className="min-w-0 text-sm leading-6 text-muted">
                {project.summary}
              </p>
            </div>
          </div>
        </a>
      </div>
    </article>
  );
}

function ProjectRail({
  projects,
  direction,
  railLabel,
  groupRef,
  trackRef,
  touchInfoKey,
  onTouchInfoChange,
  onFocusProject,
}: RailProps) {
  return (
    <div
      className="project-rail relative w-full overflow-hidden bg-canvas motion-reduce:overflow-x-auto"
      data-direction={direction}
      aria-label={railLabel}
    >
      <div
        ref={trackRef}
        className="project-rail-track flex w-max will-change-transform motion-reduce:transform-none! motion-reduce:will-change-auto"
      >
        <div ref={groupRef} className="project-rail-group flex gap-2 pr-2">
          {projects.map((project, index) => {
            const cardKey = `${direction}-${project.id}-${index}`;
            return (
              <ProjectCard
                key={cardKey}
                project={project}
                cardKey={cardKey}
                layout="rail"
                infoVisible={touchInfoKey === cardKey}
                onTouchInfoChange={onTouchInfoChange}
                onFocusProject={onFocusProject}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function MobileProjectTable({
  projects,
  expandedKey,
  onToggle,
  onFocusProject,
}: {
  projects: readonly ProjectDefinition[];
  expandedKey: string | null;
  onToggle: (cardKey: string | null) => void;
  onFocusProject: (projectId: ProjectId, cardKey: string) => void;
}) {
  const shouldReduceMotion = useReducedMotion();
  const previewTransition = getStandardTransition(shouldReduceMotion);

  return (
    <div className="relative pt-px sm:hidden" aria-label="Projects">
      <AnimatedHorizontalRule edge="top" />
      {projects.map((project, index) => {
        const cardKey = `mobile-table-${project.id}-${index}`;
        const expanded = expandedKey === cardKey;

        return (
          <div
            key={cardKey}
            data-card-key={cardKey}
            data-project-id={project.id}
            className="relative pb-px"
          >
            <button
              type="button"
              className="flex h-12 w-full cursor-pointer items-center justify-between gap-3 px-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
              aria-expanded={expanded}
              aria-controls={`${cardKey}-preview`}
              onClick={() => onToggle(expanded ? null : cardKey)}
            >
              <ProjectTitle
                as="span"
                className="min-w-0 truncate"
                context="mobile"
                treatment={project.titleTreatment}
              >
                {project.title}
              </ProjectTitle>
              <svg
                aria-hidden
                viewBox="0 0 14 14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                className="size-3.5 shrink-0"
              >
                <path d="M0 7h14" />
                {expanded ? null : <path d="M7 0v14" />}
              </svg>
            </button>

            <AnimatePresence initial={false}>
              {expanded ? (
                <motion.div
                  id={`${cardKey}-preview`}
                  className="relative overflow-hidden"
                  initial={{ height: 0 }}
                  animate={{ height: "auto" }}
                  exit={{ height: 0 }}
                  transition={previewTransition}
                >
                  <div className="min-h-0 overflow-hidden px-4 pb-4">
                    <a
                      href={getProjectHref(project)}
                      role="button"
                      data-project-trigger
                      className="relative block aspect-[358/204] w-full overflow-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
                      aria-label={`Open ${project.title} focus view`}
                      onClick={(event) => {
                        if (
                          event.metaKey ||
                          event.ctrlKey ||
                          event.shiftKey ||
                          event.altKey
                        ) {
                          return;
                        }

                        event.preventDefault();
                        onFocusProject(project.id, cardKey);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === " ") {
                          event.preventDefault();
                          onFocusProject(project.id, cardKey);
                        }
                      }}
                    >
                      <Image
                        src={project.previewPosterSrc ?? project.posterSrc}
                        alt={project.posterAlt}
                        fill
                        sizes="calc(100vw - 2rem)"
                        className="object-cover"
                      />
                    </a>
                    <p className="mt-3 text-[0.625rem] leading-[0.625rem] font-medium text-muted uppercase">
                      {project.technologies.join(" / ")}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-muted">
                      {project.summary}
                    </p>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
            <AnimatedHorizontalRule edge="bottom" />
          </div>
        );
      })}
    </div>
  );
}

type FocusCarouselProps = {
  mobile: boolean;
  projectId: ProjectId;
  transitionProjectId: ProjectId | null;
  onChange: (projectId: ProjectId) => void;
  onClose: (restoreFocus: boolean) => void;
};

function FocusCarousel({
  mobile,
  projectId,
  transitionProjectId,
  onChange,
  onClose,
}: FocusCarouselProps) {
  const { previous, next } = getAdjacentProjects(projectId);
  const current = getProject(projectId);
  const destination = current.experienceHref ?? current.liveHref;
  const hostname = destination?.startsWith("https://")
    ? new URL(destination).hostname
    : null;
  const shouldReduceMotion = useReducedMotion();
  const detailTransition = getStandardTransition(shouldReduceMotion);

  const selectPrevious = useCallback(
    () => onChange(previous.id),
    [onChange, previous.id],
  );
  const selectNext = useCallback(() => onChange(next.id), [next.id, onChange]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      (event.target instanceof HTMLElement &&
        event.target.closest(
          "input, textarea, select, [contenteditable=true], [role=slider]",
        ))
    ) {
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectPrevious();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      selectNext();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose(true);
    }
  };

  return (
    <section
      className="project-focus-view outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
      aria-label={`${current.title} focus view`}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
    >
      <div className="project-focus-stage relative mx-auto w-full overflow-hidden p-2 md:p-[clamp(0.5rem,1.25vw,1.25rem)]">
        {projectCatalog.map((project) => {
          if (mobile && project.id !== projectId) return null;
          const position =
            project.id === previous.id
              ? "previous"
              : project.id === current.id
                ? "current"
                : project.id === next.id
                  ? "next"
                  : "hidden";

          return (
            <FocusPreview
              key={project.id}
              project={project}
              position={position}
              transitionProjectId={transitionProjectId}
              onSelect={
                position === "previous"
                  ? selectPrevious
                  : position === "next"
                    ? selectNext
                    : undefined
              }
            />
          );
        })}
      </div>

      <EditorialGutter className="project-focus-details relative border-b border-ink pb-4">
        <AnimatedHorizontalRule edge="top" />
        <div className="project-focus-controls top-0 right-5 z-10 flex items-center sm:right-8 lg:right-12">
          <button
            type="button"
            className={cn(
              EDITORIAL_HEADER_CONTROL_CLASS,
              "min-h-11 gap-2 text-xs font-semibold tracking-[0.08em] whitespace-nowrap uppercase",
            )}
            onClick={(event) => onClose(event.detail === 0)}
            aria-label="All projects"
          >
            <ArrowLeft aria-hidden className="size-4" />
            All projects
          </button>
          <button
            type="button"
            className={cn(FOCUS_CONTROL_CLASS, "project-focus-step ml-auto")}
            onClick={selectPrevious}
            aria-label={`Show ${previous.title}`}
          >
            <ArrowLeft aria-hidden className="size-4" />
          </button>
          <button
            type="button"
            className={cn(FOCUS_CONTROL_CLASS, "project-focus-step")}
            onClick={selectNext}
            aria-label={`Show ${next.title}`}
          >
            <ArrowRight aria-hidden className="size-4" />
          </button>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={current.id}
            className="project-focus-detail-layout grid gap-4"
            initial={{ opacity: shouldReduceMotion ? 1 : 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: shouldReduceMotion ? 1 : 0 }}
            transition={detailTransition}
          >
            <div className="min-h-20 min-w-0">
              <div className="project-focus-meta flex flex-wrap items-center gap-x-4 gap-y-2">
                <Eyebrow className={mobile ? "tracking-normal" : undefined}>
                  {!mobile && `${current.number} / `}
                  {current.eyebrow}
                </Eyebrow>
                <span className="text-[0.625rem] leading-none font-medium text-muted uppercase">
                  {current.technologies.join(" / ")}
                </span>
              </div>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
                {current.summary}
              </p>
            </div>

            <div className="project-focus-actions flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {current.sourceHref ? (
                <ActionLink
                  href={current.sourceHref}
                  className="w-full max-md:tracking-normal sm:w-auto"
                >
                  View source
                </ActionLink>
              ) : null}
              {current.writeUpHref ? (
                <ActionLink
                  href={current.writeUpHref}
                  className="w-full max-md:tracking-normal sm:w-auto"
                >
                  write up
                </ActionLink>
              ) : null}
              {destination ? (
                <ActionLink
                  href={destination}
                  reloadDocument={current.id === "nepobabiesruntheunderground"}
                  variant="primary"
                  className="w-full max-md:tracking-normal sm:w-auto"
                >
                  {hostname ? (
                    <>
                      Visit
                      <ArrowUpRight aria-hidden className="size-4" />
                    </>
                  ) : (
                    <>
                      {current.previewKind === "grailed-plus"
                        ? "View product"
                        : "Open"}
                      <ArrowRight aria-hidden className="size-4" />
                    </>
                  )}
                </ActionLink>
              ) : null}
              {hostname && (
                <span className="w-full text-center text-xs text-muted sm:text-left sm:[overflow-wrap:anywhere]">
                  {hostname}
                </span>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </EditorialGutter>
    </section>
  );
}

function FocusPreviewContent({
  project,
  position,
}: {
  project: ProjectDefinition;
  position: "previous" | "current" | "next" | "hidden";
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const reveal = useCallback((loaded = true) => setReady(loaded), []);
  const { width, height } = useElementSize(frameRef, {
    preserveLastNonZero: true,
  });
  const isMeasured = width > 0 && height > 0;
  const current = position === "current";
  const showPreview =
    current || ready || project.id !== "nepobabiesruntheunderground";
  const scale = width / SIDE_PREVIEW_VIEWPORT_WIDTH;

  return (
    <div ref={frameRef} className="relative size-full overflow-hidden">
      {isMeasured && showPreview ? (
        <div
          className="absolute top-0 left-0 isolate origin-top-left"
          style={{
            left: 0,
            width: current ? "100%" : SIDE_PREVIEW_VIEWPORT_WIDTH,
            height: current ? "100%" : height / scale,
            transform: current ? undefined : `scale(${scale})`,
          }}
        >
          <ProjectLivePreview
            project={project}
            compact={!current}
            keepMounted
            onPreviewReady={reveal}
          />
        </div>
      ) : null}
      {position !== "hidden" && (
        <Image
          src={project.previewPosterSrc ?? project.posterSrc}
          alt=""
          fill
          loading="eager"
          sizes="(max-width: 639px) calc(100vw - 2rem), calc(clamp(16rem, 26vw, 24rem) * 2)"
          className="project-preview-poster pointer-events-none object-cover"
          data-ready={ready}
        />
      )}
    </div>
  );
}

function FocusPreview({
  project,
  position,
  transitionProjectId,
  onSelect,
}: {
  project: ProjectDefinition;
  position: "previous" | "current" | "next" | "hidden";
  transitionProjectId: ProjectId | null;
  onSelect?: () => void;
}) {
  const current = position === "current";
  const side = position === "previous" || position === "next";
  const shouldReduceMotion = useReducedMotion();
  const previewTransition = getStandardTransition(shouldReduceMotion);

  return (
    <motion.div
      data-project-preview-id={project.id}
      className={cn(
        "project-focus-preview relative aspect-video min-w-0 overflow-hidden border-ink bg-surface sm:border",
        current
          ? "project-focus-preview--current z-1 w-full md:mx-auto md:w-[min(70vw,68rem)]"
          : side
            ? cn(
                "project-focus-preview--side absolute top-1/2 hidden w-[44vw] -translate-y-1/2 md:block",
                position === "previous"
                  ? "project-focus-preview--previous left-0"
                  : "project-focus-preview--next right-0",
              )
            : "project-focus-preview--hidden absolute top-1/2 hidden w-[44vw]",
      )}
      initial={false}
      animate={{
        opacity: current ? 1 : side ? 0.4 : 0,
      }}
      whileHover={side ? { opacity: 0.7 } : undefined}
      whileFocus={side ? { opacity: 0.7 } : undefined}
      transition={previewTransition}
      style={
        {
          x:
            position === "previous"
              ? "-66.666%"
              : position === "next"
                ? "66.666%"
                : "0%",
          viewTransitionName:
            (current || side) && transitionProjectId
              ? `project-poster-${project.id}`
              : undefined,
        } as React.CSSProperties
      }
    >
      <div className="relative h-full" inert={!current} aria-hidden={!current}>
        <FocusPreviewContent project={project} position={position} />
      </div>
      {side ? (
        <button
          type="button"
          className="absolute inset-0 z-20 size-full cursor-pointer bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
          onClick={onSelect}
          aria-label={`Center ${project.title}`}
        >
          <span className="sr-only">Center {project.title}</span>
        </button>
      ) : null}
    </motion.div>
  );
}

type ProjectBrowserProps = {
  onFocusChange?: (projectId: ProjectId | null) => void;
  embedded?: boolean;
};

export default function ProjectBrowser({
  onFocusChange,
  embedded = false,
}: ProjectBrowserProps) {
  const {
    galleryRef,
    focusedProjectId,
    railPaused,
    touchInfoKey,
    setTouchInfoKey,
    mobileExpandedKey,
    setMobileExpandedKey,
    openFocus,
    closeFocus,
    changeFocusedProject,
  } = useProjectBrowserNavigation({ embedded, onFocusChange });
  const focusedProject = focusedProjectId ? getProject(focusedProjectId) : null;
  const desktop = useSyncExternalStore<boolean | null>(
    subscribeToRailLayout,
    getRailLayout,
    () => null,
  );
  const mobile = !embedded && desktop === false;
  const railAreaRef = useRef<HTMLDivElement>(null);
  const firstRailTrackRef = useRef<HTMLDivElement>(null);
  const firstRailGroupRef = useRef<HTMLDivElement>(null);
  const railMotion = useMemo(
    () =>
      [
        {
          groupRef: firstRailGroupRef,
          offsetRatio: 0.08,
          trackRef: firstRailTrackRef,
        },
      ] as const,
    [],
  );

  useProjectRailMotion({
    allowManualScroll: !embedded,
    containerRef: railAreaRef,
    enabled: (embedded || desktop === true) && focusedProjectId === null,
    paused: railPaused,
    rails: railMotion,
  });

  const rails = useMemo(
    () => (
      <div ref={railAreaRef}>
        <ProjectRail
          projects={RAIL_ONE}
          direction="forward"
          railLabel="Projects"
          groupRef={firstRailGroupRef}
          trackRef={firstRailTrackRef}
          touchInfoKey={touchInfoKey}
          onTouchInfoChange={setTouchInfoKey}
          onFocusProject={openFocus}
        />
      </div>
    ),
    [openFocus, touchInfoKey, setTouchInfoKey],
  );

  return (
    <div
      ref={galleryRef}
      id={embedded ? undefined : "projects"}
      role="region"
      aria-label={embedded ? "Portfolio project browser example" : "Projects"}
      tabIndex={-1}
      className={cn(
        "outline-none",
        embedded ? "min-w-0" : "scroll-mt-[42px] md:scroll-mt-12",
        styles.root,
        embedded && styles.embedded,
      )}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setTouchInfoKey(null);
        }
      }}
    >
      <EditorialRuleHeading
        className={cn("project-heading", focusedProject && "md:px-0 lg:px-0")}
      >
        {focusedProject && mobile ? (
          <span
            className={cn(
              "block",
              focusedProject.titleTreatment === "nepo"
                ? "text-[min(var(--medium-text-size),6.25cqi)]"
                : "text-[min(var(--medium-text-size),9cqi)]",
            )}
          >
            {focusedProject.title}
          </span>
        ) : focusedProject ? (
          <ProjectTitle
            context="focus"
            treatment={focusedProject.titleTreatment}
            className={cn(
              "block shrink-0",
              focusedProject.titleTreatment === "nepo"
                ? "text-[min(var(--medium-text-size),6.6cqi)]"
                : "text-[min(var(--medium-text-size),9cqi)]",
            )}
          >
            {focusedProject.title}
          </ProjectTitle>
        ) : (
          "Projects"
        )}
      </EditorialRuleHeading>

      {focusedProjectId ? (
        <FocusCarousel
          mobile={mobile}
          projectId={focusedProjectId}
          transitionProjectId={embedded ? null : focusedProjectId}
          onChange={changeFocusedProject}
          onClose={closeFocus}
        />
      ) : embedded ? (
        <div className="project-list pt-4">
          <div className="sm:hidden">
            <MobileProjectTable
              projects={projectCatalog}
              expandedKey={mobileExpandedKey}
              onToggle={setMobileExpandedKey}
              onFocusProject={openFocus}
            />
          </div>
          <div className="hidden sm:block">{rails}</div>
        </div>
      ) : (
        <div className="project-list md:pt-10">
          {desktop !== true && (
            <div className="md:hidden">
              <ProjectGallery
                expandedKey={mobileExpandedKey}
                onToggle={setMobileExpandedKey}
                onFocusProject={openFocus}
              />
            </div>
          )}
          {desktop !== false && <div className="hidden md:block">{rails}</div>}
        </div>
      )}
    </div>
  );
}
