import Image from "next/image";
import { useId } from "react";

import { cn } from "@/lib/cn";
import { browserProjects, type ProjectId } from "./project-catalog";
import ProjectTitle from "./project-title";
import styles from "./project-browser.module.css";

// Short gallery captions sit alongside the longer categories in focus view.
const captions: Partial<Record<ProjectId, string>> = {
  "grailed-plus": "Browser extension",
  "photo-graph": "Photography, data visualisation",
  elliotmairet: "Photography, web",
  bur1alrites: "Film, interactive",
  "anya-kasuri": "Film, web",
  nepobabiesruntheunderground: "Experimental web",
};

type GalleryProps = {
  expandedKey: string | null;
  onToggle: (key: string | null) => void;
  onFocusProject: (projectId: ProjectId, cardKey: string) => void;
};

export default function ProjectGallery({
  expandedKey,
  onToggle,
  onFocusProject,
}: GalleryProps) {
  const galleryId = useId();

  return (
    <div className={styles.gallery}>
      {browserProjects.map((project) => {
        const expanded = expandedKey === project.id;
        const panelId = `${galleryId}-${project.id}-details`;
        // Only crop artwork with a strong centre. Show the complete site
        // screenshots, including their navigation, margins and wordmarks.
        const portrait =
          project.id === "bur1alrites" ||
          project.id === "nepobabiesruntheunderground";
        const aspectRatio = project.previewPosterSrc
          ? project.posterAspectRatio
          : project.posterWidth / project.posterHeight;

        return (
          <article
            key={project.id}
            data-project-id={project.id}
            data-card-key={project.id}
            className="min-w-0"
          >
            <button
              type="button"
              data-project-trigger
              style={portrait ? undefined : { aspectRatio }}
              className={cn(
                styles.cover,
                portrait && styles.portrait,
                "relative block cursor-pointer overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
              )}
              aria-label={`Show ${project.title} in focus view`}
              onClick={() => onFocusProject(project.id, project.id)}
            >
              <Image
                src={project.previewPosterSrc ?? project.posterSrc}
                alt={project.posterAlt}
                fill
                sizes="(max-width: 559px) calc(100vw - 80px), 480px"
                className="object-cover transition-transform duration-500 ease-[var(--ease-out-quint)] motion-safe:hover:scale-[1.025]"
              />
            </button>
            <div
              className={cn(
                styles.caption,
                "flex min-h-[67px] items-center pl-3",
              )}
            >
              <div className="min-w-0 flex-1 py-2">
                <ProjectTitle
                  as="h3"
                  context="gallery"
                  treatment={project.titleTreatment}
                >
                  {project.title}
                </ProjectTitle>
                <p className="mt-2 text-[0.625rem] leading-3 font-medium text-muted uppercase">
                  {captions[project.id] ?? project.eyebrow}
                </p>
              </div>
              <span className="ml-1 text-[0.625rem] leading-3 font-medium text-muted">
                {project.date}
              </span>
              <button
                type="button"
                className="grid h-12 w-11 shrink-0 cursor-pointer place-items-center focus-visible:outline-2 focus-visible:outline-ink"
                aria-label={`${project.title} details`}
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => onToggle(expanded ? null : project.id)}
              >
                <svg
                  aria-hidden
                  viewBox="0 0 14 14"
                  className="size-3.5"
                  stroke="currentColor"
                >
                  <path d="M0 7h14" />
                  <path
                    d="M7 0v14"
                    className={cn(
                      "origin-center motion-safe:transition-transform",
                      expanded && "rotate-90",
                    )}
                  />
                </svg>
              </button>
            </div>
            <div
              id={panelId}
              aria-hidden={!expanded}
              className={styles.summary}
            >
              <div className="overflow-hidden">
                <div className="px-3 pb-4">
                  <p className="text-[0.625rem] leading-4 font-medium text-muted uppercase">
                    {project.technologies.join(" / ")}
                  </p>
                  <p className="mt-2 text-sm leading-6">{project.summary}</p>
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
