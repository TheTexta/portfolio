"use client";

import { animate } from "framer-motion";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  browserProjects as projectCatalog,
  type ProjectId,
} from "./project-catalog";

const PROJECT_HASH_PREFIX = "#project-";
const VALID_PROJECT_IDS = new Set(projectCatalog.map((project) => project.id));
type ViewTransition = {
  finished: Promise<void>;
  ready: Promise<void>;
  skipTransition: () => void;
  updateCallbackDone: Promise<void>;
};
type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransition;
};

type ProjectMotion = "open" | "close";

function clearProjectMotion() {
  delete document.documentElement.dataset.projectMotion;
  for (const name of [
    "caption-height",
    "scroll-shift",
    "content-shift",
    "from",
    "to",
    "width",
    "height",
  ]) {
    document.documentElement.style.removeProperty(`--project-${name}`);
  }
  document
    .querySelector("[data-moving-poster]")
    ?.removeAttribute("data-moving-poster");
}

function scrollWithPreview(gallery: HTMLElement, transition: ViewTransition) {
  const root = document.documentElement;
  const from = window.scrollY;
  const margin = parseFloat(getComputedStyle(gallery).scrollMarginTop);
  const destination = from + gallery.getBoundingClientRect().top - margin;
  const to = Math.max(
    0,
    Math.min(root.scrollHeight - root.clientHeight, Math.round(destination)),
  );
  // Native shared elements track a moving destination. Lock the endpoint
  // to the final viewport so upward scrolling can't reverse the poster.
  const preview = gallery
    .querySelector(".project-focus-preview--current")
    ?.getBoundingClientRect();
  if (preview) {
    root.style.setProperty(
      "--project-to",
      `translate(${preview.left}px, ${preview.top + from - to}px)`,
    );
  }
  if (from === to) return;

  // Keep the outgoing list aligned with the page while it folds up.
  root.style.setProperty("--project-scroll-shift", `${from - to}px`);
  const travel = getComputedStyle(root).getPropertyValue("--project-travel");
  let cancelled = false;
  let scroll: ReturnType<typeof animate> | undefined;
  void transition.ready.then(
    () => {
      if (cancelled) return;
      scroll = animate(from, to, {
        duration: parseFloat(travel) / 1000,
        ease: [0.32, 0, 0.25, 1],
        onUpdate: (top) => window.scrollTo({ top, behavior: "instant" }),
      });
    },
    () => {
      if (!cancelled)
        gallery.scrollIntoView({ block: "start", behavior: "smooth" });
    },
  );
  return () => {
    cancelled = true;
    scroll?.stop();
  };
}

function markPoster(gallery: HTMLElement | null, projectId: ProjectId) {
  const poster = Array.from(
    gallery?.querySelectorAll<HTMLElement>(
      `[data-project-id="${projectId}"] [data-project-trigger]`,
    ) ?? [],
  ).find((node) => node.getClientRects().length);
  if (!poster) return;
  const rect = poster.getBoundingClientRect();
  if (
    rect.right <= 0 ||
    rect.left >= innerWidth ||
    rect.bottom <= 0 ||
    rect.top >= innerHeight
  )
    return;
  poster.dataset.movingPoster = "";
  if (document.documentElement.dataset.projectMotion === "open") {
    const style = document.documentElement.style;
    style.setProperty(
      "--project-from",
      `translate(${rect.left}px, ${rect.top}px)`,
    );
    style.setProperty("--project-width", `${rect.width}px`);
    style.setProperty("--project-height", `${rect.height}px`);
  }
  // The rail caption covers the lower part of the poster; it isn't part of
  // the moving image. The mobile gallery has no overlapping caption.
  const caption = poster.nextElementSibling;
  if (caption?.matches(".project-mini-view-info")) {
    document.documentElement.style.setProperty(
      "--project-caption-height",
      `${Math.max(0, rect.bottom - caption.getBoundingClientRect().top)}px`,
    );
  }
}

function readProjectHash(): ProjectId | null {
  const value = window.location.hash;
  if (!value.startsWith(PROJECT_HASH_PREFIX)) return null;
  const id = value.slice(PROJECT_HASH_PREFIX.length) as ProjectId;
  return VALID_PROJECT_IDS.has(id) ? id : null;
}

/** Owns focus-view history, transition lifetime and return-to-gallery navigation. */
export function useProjectBrowserNavigation({
  embedded,
  onFocusChange,
}: {
  embedded: boolean;
  onFocusChange?: (projectId: ProjectId | null) => void;
}) {
  const [focusedProjectId, setFocusedProjectId] = useState<ProjectId | null>(
    null,
  );
  const railPaused = useRef(false);
  const opening = useRef<"animate" | "instant" | null>(null);
  const [touchInfoKey, setTouchInfoKey] = useState<string | null>(null);
  const [mobileExpandedKey, setMobileExpandedKey] = useState<string | null>(
    null,
  );
  const galleryRef = useRef<HTMLDivElement>(null);
  const activeViewTransitionRef = useRef<ViewTransition | null>(null);
  const focusedProjectRef = useRef<ProjectId | null>(null);
  const railScrollYRef = useRef(0);
  const railScrollLeftRef = useRef(0);
  const originRef = useRef<{
    projectId: ProjectId;
    key: string;
    gallery: boolean;
  } | null>(null);
  const restoreRailRef = useRef(false);
  const restoreRailFocusRef = useRef(false);

  const cancelTransition = useCallback(() => {
    const transition = activeViewTransitionRef.current;
    if (!transition) return;
    activeViewTransitionRef.current = null;
    transition.skipTransition();
    clearProjectMotion();
    railPaused.current = false;
  }, []);

  const updateWithTransition = useCallback(
    (callback: () => void, motion?: ProjectMotion, projectId?: ProjectId) => {
      cancelTransition();
      const documentWithTransition = document as DocumentWithViewTransition;
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      if (
        embedded ||
        !documentWithTransition.startViewTransition ||
        reducedMotion
      ) {
        callback();
        return;
      }
      if (motion) {
        railPaused.current = true;
        document.documentElement.dataset.projectMotion = motion;
        if (motion === "open" && projectId)
          markPoster(galleryRef.current, projectId);
      }
      const transition = documentWithTransition.startViewTransition(() => {
        if (activeViewTransitionRef.current !== transition) return;
        const gallery = galleryRef.current;
        const before = motion && gallery?.getBoundingClientRect();
        const heading = gallery?.querySelector(".project-heading h2");
        const previousWidth = heading?.getBoundingClientRect().width;
        flushSync(callback);
        if (gallery && before) {
          const after = gallery.getBoundingClientRect();
          const style = document.documentElement.style;
          // Opening scrolls the live page. Closing already restored scroll
          // during the commit, so include that distance in the return path.
          const shift =
            motion === "close"
              ? before.bottom - after.bottom
              : before.height - after.height;
          style.setProperty("--project-content-shift", `${shift}px`);
          if (motion === "close")
            style.setProperty(
              "--project-scroll-shift",
              `${before.top - after.top}px`,
            );
        }
        if (heading && previousWidth) {
          // Resize the gap between the rules, without stretching the type.
          const width = heading.getBoundingClientRect().width;
          heading.animate(
            [
              {
                width: `${previousWidth}px`,
                clipPath: "inset(0 0 100%)",
              },
              {
                width: `${width}px`,
                clipPath: "inset(-1em -0.1em)",
              },
            ],
            { duration: 280, easing: "ease-out" },
          );
        }
        if (motion === "close" && projectId)
          markPoster(
            galleryRef.current,
            originRef.current?.gallery
              ? originRef.current.projectId
              : projectId,
          );
      });
      activeViewTransitionRef.current = transition;
      // Superseded transitions reject ready/updateCallbackDone; cancellation is expected.
      void transition.ready.catch(() => undefined);
      void transition.updateCallbackDone.catch(() => undefined);
      void transition.finished
        .catch(() => undefined)
        .finally(() => {
          if (activeViewTransitionRef.current !== transition) return;
          activeViewTransitionRef.current = null;
          if (motion) clearProjectMotion();
          railPaused.current = false;
        });
    },
    [cancelTransition, embedded],
  );

  useEffect(() => cancelTransition, [cancelTransition]);

  useEffect(() => {
    if (embedded) return;
    const syncFromHash = () => {
      const projectId = readProjectHash();
      // Back can arrive before the native transition runs its update. In
      // that case the DOM already matches the URL but the pending update
      // would reopen the project on the next frame.
      if (focusedProjectRef.current === projectId) {
        cancelTransition();
        return;
      }
      const previous = focusedProjectRef.current;
      if (previous && !projectId) {
        restoreRailRef.current = true;
        restoreRailFocusRef.current = true;
      }
      updateWithTransition(
        () => {
          opening.current = projectId && !previous ? "instant" : null;
          focusedProjectRef.current = projectId;
          setFocusedProjectId(projectId);
        },
        previous && !projectId ? "close" : undefined,
        previous ?? undefined,
      );
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    window.addEventListener("popstate", syncFromHash);
    return () => {
      window.removeEventListener("hashchange", syncFromHash);
      window.removeEventListener("popstate", syncFromHash);
    };
  }, [cancelTransition, embedded, updateWithTransition]);

  // Move focus on every selection, but scroll only when entering the preview.
  useLayoutEffect(() => {
    if (focusedProjectId) {
      const gallery = galleryRef.current;
      const entry = opening.current;
      opening.current = null;
      gallery
        ?.querySelector<HTMLElement>(".project-focus-view")
        ?.focus({ preventScroll: true });
      if (embedded || !gallery || !entry) return;
      const animateOpen =
        entry === "animate" &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const transition = activeViewTransitionRef.current;
      if (animateOpen && transition)
        return scrollWithPreview(gallery, transition);
      gallery.scrollIntoView({
        block: "start",
        behavior: animateOpen ? "smooth" : "instant",
      });
      return;
    }
    if (!restoreRailRef.current) return;
    restoreRailRef.current = false;
    const rail =
      galleryRef.current?.querySelector<HTMLElement>(".project-rail");
    if (rail) rail.scrollLeft = railScrollLeftRef.current;
    const sectionTarget = embedded
      ? null
      : document.getElementById(window.location.hash.slice(1));
    const origin = originRef.current;
    const changedLayout = !embedded && origin && origin.gallery === !!rail;
    if (
      sectionTarget &&
      (sectionTarget !== galleryRef.current ||
        (!origin?.gallery && !changedLayout))
    ) {
      restoreRailFocusRef.current = false;
      // History traversal can restore the previous scroll *after* popstate.
      // Section links are separate destinations, not a return to the rail.
      const restoreSection = () => {
        sectionTarget.scrollIntoView({ block: "start", behavior: "instant" });
        if (!sectionTarget.contains(document.activeElement))
          sectionTarget.focus({ preventScroll: true });
      };
      if (activeViewTransitionRef.current) {
        restoreSection();
        return;
      }
      const frame = requestAnimationFrame(restoreSection);
      return () => cancelAnimationFrame(frame);
    }
    // After crossing the breakpoint, neither the card key nor the old scroll
    // coordinates identify the originating cover in the new layout.
    if (changedLayout) {
      const cover = galleryRef.current?.querySelector<HTMLElement>(
        `[data-project-id="${origin.projectId}"] [data-project-trigger]`,
      );
      if (cover) {
        cover.scrollIntoView({
          block: "center",
          inline: "center",
          behavior: "instant",
        });
        cover.focus({ preventScroll: true });
        restoreRailFocusRef.current = false;
        return;
      }
    }
    const cardKey = origin?.key;
    if (!embedded) {
      if (cardKey)
        window.scrollTo({ top: railScrollYRef.current, behavior: "instant" });
      else
        galleryRef.current?.scrollIntoView({
          block: "start",
          behavior: "instant",
        });
    }
    if (!restoreRailFocusRef.current) return;
    restoreRailFocusRef.current = false;
    const trigger = cardKey
      ? galleryRef.current?.querySelector<HTMLElement>(
          `[data-card-key="${cardKey}"] [data-project-trigger]`,
        )
      : null;
    if (trigger && trigger.getClientRects().length > 0) {
      trigger.focus({ preventScroll: true });
    } else galleryRef.current?.focus({ preventScroll: true });
  }, [embedded, focusedProjectId]);

  useEffect(() => {
    onFocusChange?.(focusedProjectId);
  }, [focusedProjectId, onFocusChange]);
  useEffect(() => {
    if (!touchInfoKey) return;
    const dismiss = (event: globalThis.PointerEvent) => {
      if (!galleryRef.current?.contains(event.target as Node))
        setTouchInfoKey(null);
    };
    window.addEventListener("pointerdown", dismiss);
    return () => window.removeEventListener("pointerdown", dismiss);
  }, [touchInfoKey]);

  const getLocationUrl = useCallback(
    () => `${window.location.pathname}${window.location.search}`,
    [],
  );
  const setProjectHash = useCallback(
    (projectId: ProjectId, mode: "push" | "replace" = "push") => {
      if (!embedded)
        window.history[mode === "push" ? "pushState" : "replaceState"](
          { projectId, projectFocus: true },
          "",
          `${getLocationUrl()}${PROJECT_HASH_PREFIX}${projectId}`,
        );
      updateWithTransition(
        () => {
          opening.current = mode === "push" ? "animate" : null;
          focusedProjectRef.current = projectId;
          setFocusedProjectId(projectId);
        },
        mode === "push" ? "open" : undefined,
        projectId,
      );
    },
    [embedded, getLocationUrl, updateWithTransition],
  );

  const openFocus = useCallback(
    (projectId: ProjectId, cardKey: string) => {
      railScrollYRef.current = window.scrollY;
      // Native scroll (touch, reduced motion or keyboard focus) is separate
      // from the looping rail transform and resets when the rail detaches.
      railScrollLeftRef.current =
        galleryRef.current?.querySelector(".project-rail")?.scrollLeft ?? 0;
      originRef.current = {
        projectId,
        key: cardKey,
        gallery: cardKey === projectId,
      };
      setProjectHash(projectId);
    },
    [setProjectHash],
  );

  const closeFocus = useCallback(
    (restoreFocus: boolean) => {
      const projectId = focusedProjectRef.current;
      const projectIndex = projectCatalog.findIndex(
        (project) => project.id === projectId,
      );
      restoreRailRef.current = true;
      restoreRailFocusRef.current =
        restoreFocus || !!originRef.current?.gallery;
      if (!embedded) window.history.replaceState({}, "", getLocationUrl());
      updateWithTransition(
        () => {
          setTouchInfoKey(null);
          if (
            embedded &&
            projectId &&
            projectIndex !== -1 &&
            (!restoreFocus ||
              !originRef.current?.key.startsWith("mobile-table-"))
          )
            setMobileExpandedKey(`mobile-table-${projectId}-${projectIndex}`);
          focusedProjectRef.current = null;
          setFocusedProjectId(null);
        },
        "close",
        projectId ?? undefined,
      );
    },
    [embedded, getLocationUrl, updateWithTransition],
  );

  const changeFocusedProject = useCallback(
    (projectId: ProjectId) => {
      setProjectHash(projectId, "replace");
    },
    [setProjectHash],
  );
  return {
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
  };
}
