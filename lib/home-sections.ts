import { PROJECT_ROUTES } from "@/app/components/projects/project-routes";

export const HOME_SECTIONS = [
  { id: "landing-page", label: "", href: PROJECT_ROUTES.home },
  { id: "projects", label: "projects", href: PROJECT_ROUTES.portfolioProjects },
  { id: "about", label: "write-ups", href: PROJECT_ROUTES.portfolioWriteUps },
  { id: "contact", label: "contact", href: `${PROJECT_ROUTES.home}#contact` },
] as const;

export type HomeSectionId = (typeof HOME_SECTIONS)[number]["id"];

type SectionBounds = {
  id: HomeSectionId;
  top: number;
  bottom: number;
};

/** Compare visible pixels, not the fraction of each differently sized section. */
export function getPredominantHomeSection(
  sections: readonly SectionBounds[],
  viewport: { top: number; bottom: number },
  previous: HomeSectionId,
): HomeSectionId {
  let active = previous;
  let greatestVisibleHeight = 0;

  for (const section of sections) {
    const visibleHeight = Math.max(
      0,
      Math.min(section.bottom, viewport.bottom) -
        Math.max(section.top, viewport.top),
    );
    if (
      visibleHeight > greatestVisibleHeight ||
      (visibleHeight > 0 &&
        visibleHeight === greatestVisibleHeight &&
        section.id === previous)
    ) {
      active = section.id;
      greatestVisibleHeight = visibleHeight;
    }
  }

  return active;
}
