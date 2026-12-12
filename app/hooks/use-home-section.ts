"use client";

import { useLayoutEffect, useState } from "react";
import {
  getPredominantHomeSection,
  HOME_SECTIONS,
  type HomeSectionId,
} from "@/lib/home-sections";

export function useHomeSection(homePath: string | null): HomeSectionId {
  const [activeSection, setActiveSection] =
    useState<HomeSectionId>("landing-page");

  useLayoutEffect(() => {
    if (homePath === null) return;
    const header = document.querySelector("main > header");
    const sections = HOME_SECTIONS.flatMap(({ id }) => {
      const element = document.getElementById(id);
      return element ? [{ id, element }] : [];
    });
    let frame: number | null = null;
    const measure = () => {
      frame = null;
      const viewport = {
        top: Math.max(0, header?.getBoundingClientRect().bottom ?? 0),
        bottom: window.innerHeight,
      };
      const bounds = sections.map(({ id, element }) => {
        const { top, bottom } = element.getBoundingClientRect();
        return { id, top, bottom };
      });
      setActiveSection((previous) =>
        getPredominantHomeSection(bounds, viewport, previous),
      );
    };
    const scheduleMeasure = () => {
      frame ??= window.requestAnimationFrame(measure);
    };

    // Focus views, fonts and responsive layouts can resize sections without scrolling.
    const resizeObserver = new ResizeObserver(scheduleMeasure);
    for (const { element } of sections)
      resizeObserver.observe(element, { box: "border-box" });
    if (header) resizeObserver.observe(header, { box: "border-box" });
    window.addEventListener("scroll", scheduleMeasure, { passive: true });
    window.addEventListener("resize", scheduleMeasure);
    // The header survives article navigation; replace the previous home
    // section before painting a restored scroll position.
    measure();

    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener("scroll", scheduleMeasure);
      window.removeEventListener("resize", scheduleMeasure);
    };
  }, [homePath]);

  return activeSection;
}
