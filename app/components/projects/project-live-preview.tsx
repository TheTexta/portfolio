"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import type { ReactNode } from "react";

import {
  getProject,
  getProjectHref,
  type ProjectDefinition,
  type ProjectId,
} from "@/app/components/projects/project-catalog";
import { PROJECT_ROUTES } from "@/app/components/projects/project-routes";
import { cn } from "@/lib/cn";
import ProjectPreviewControls from "./project-preview-controls";

const GrailedPlusPreview = dynamic(
  () => import("@/app/components/projects/grailed-plus/grailed-plus-preview"),
  { ssr: false },
);
const PhotoGraphCanvas = dynamic(
  () => import("@/app/components/projects/photo-graph/PhotoGraphCanvas"),
  { ssr: false },
);
const HtmlProjectPreview = dynamic(
  () => import("@/app/components/projects/html-project-preview"),
  { ssr: false },
);
type ProjectLivePreviewProps = {
  project: ProjectDefinition;
  className?: string;
  compact?: boolean;
  keepMounted?: boolean;
  showControls?: boolean;
  onPreviewReady?: (ready?: boolean) => void;
};

type ProjectPreviewRendererProps = {
  compact: boolean;
  keepMounted: boolean;
  onPreviewReady?: (ready?: boolean) => void;
};

type ProjectPreviewRenderer = (props: ProjectPreviewRendererProps) => ReactNode;

const elliotMairet = getProject("elliotmairet");
const anyaKasuri = getProject("anya-kasuri");

function StaticProjectPreview({ projectId }: { projectId: ProjectId }) {
  const project = getProject(projectId);

  return (
    <Image
      src={project.posterSrc}
      alt={project.posterAlt}
      fill
      sizes="(min-width: 1024px) 75vw, 100vw"
      className="object-contain"
    />
  );
}

const PROJECT_PREVIEW_RENDERERS: Record<ProjectId, ProjectPreviewRenderer> = {
  "portfolio-design": () => (
    <StaticProjectPreview projectId="portfolio-design" />
  ),
  "tvm-discord-bot": () => <StaticProjectPreview projectId="tvm-discord-bot" />,
  "bot-or-not": () => <StaticProjectPreview projectId="bot-or-not" />,
  "anya-kasuri": ({ compact, onPreviewReady }) => (
    <HtmlProjectPreview
      active={!compact}
      onPreviewReady={onPreviewReady}
      title={anyaKasuri.title}
      previewSrc={PROJECT_ROUTES.anyaKasuriLive}
      projectHref={PROJECT_ROUTES.anyaKasuriLive}
      clipScrollbars={false}
    />
  ),
  bur1alrites: ({ compact, onPreviewReady }) => (
    <HtmlProjectPreview
      active={!compact}
      onPreviewReady={onPreviewReady}
      title="bur1alrites"
      previewSrc={PROJECT_ROUTES.bur1alritesLive}
      projectHref={PROJECT_ROUTES.bur1alritesLive}
      desktopPreviewScale={0.8}
      mobilePreviewScale={0.75}
    />
  ),
  "grailed-plus": ({ compact, keepMounted, onPreviewReady }) => (
    <GrailedPlusPreview
      active={!compact}
      keepMounted={keepMounted}
      onPreviewReady={onPreviewReady}
    />
  ),
  "photo-graph": ({ onPreviewReady }) => (
    <PhotoGraphCanvas
      fitToCanvas
      allow3D
      showNavigation={false}
      showControls={false}
      onPreviewReady={onPreviewReady}
    />
  ),
  nepobabiesruntheunderground: ({ compact, onPreviewReady }) => (
    <HtmlProjectPreview
      active={!compact}
      onPreviewReady={onPreviewReady}
      title="nepobabiesruntheunderground"
      previewSrc={PROJECT_ROUTES.nepobabiesPreview}
      projectHref={PROJECT_ROUTES.nepobabiesLive}
    />
  ),
  elliotmairet: ({ compact, onPreviewReady }) => (
    <HtmlProjectPreview
      active={!compact}
      onPreviewReady={onPreviewReady}
      title={elliotMairet.title}
      previewSrc={elliotMairet.liveHref!}
      projectHref={elliotMairet.liveHref!}
      desktopPreviewScale={elliotMairet.previewScale}
      mobilePreviewScale={elliotMairet.previewScale}
    />
  ),
};

export default function ProjectLivePreview({
  project,
  className,
  compact = false,
  keepMounted = false,
  showControls = false,
  onPreviewReady,
}: ProjectLivePreviewProps) {
  return (
    <div
      className={cn(
        "relative flex size-full min-h-0 flex-col overflow-hidden bg-surface",
        className,
      )}
    >
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {renderProjectPreview(project.id, compact, keepMounted, onPreviewReady)}
      </div>
      {showControls && !compact ? (
        <ProjectPreviewControls
          title={project.title}
          href={
            project.experienceHref ??
            project.liveHref ??
            getProjectHref(project)
          }
        />
      ) : null}
    </div>
  );
}

function renderProjectPreview(
  projectId: ProjectId,
  compact: boolean,
  keepMounted: boolean,
  onPreviewReady?: (ready?: boolean) => void,
) {
  const renderer = PROJECT_PREVIEW_RENDERERS[projectId];

  return renderer?.({ compact, keepMounted, onPreviewReady });
}
