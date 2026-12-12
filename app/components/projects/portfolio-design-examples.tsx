import ProjectBrowser from "@/app/components/projects/project-browser";
import {
  BorderContainer,
  BORDER_CONTAINER_TEXT_SCALE_CLASS,
} from "@/app/components/ui/editorial";
import ThemeToggle from "@/app/components/ui/theme-toggle";
import { SITE_PROFILE } from "@/lib/site-config";
import { cn } from "@/lib/cn";
import { AnimatedText } from "../ui/animated-text";

export function PortfolioFrameExample() {
  return (
    <figure
      aria-label="Portfolio frame example"
      data-write-up-preview
      className="my-10"
    >
      <BorderContainer className="h-auto min-h-44 grid-rows-[minmax(1.5rem,1fr)_auto_minmax(1.5rem,1fr)] sm:min-h-56">
        <span
          className={cn(
            BORDER_CONTAINER_TEXT_SCALE_CLASS,
            "block px-3 py-4 text-center font-display leading-tight font-semibold tracking-[-0.025em] text-balance sm:px-4 sm:py-5",
          )}
        >
          <AnimatedText speed={0.3}>Example Text</AnimatedText>
        </span>
      </BorderContainer>
      <figcaption className="mt-4 text-xs text-muted">
        The site&apos;s shared animated frame. Makes the text within feel
        anchored and visually balanced.
      </figcaption>
    </figure>
  );
}

export function PortfolioBrowserExample() {
  return (
    <figure
      aria-label="Portfolio browser example"
      data-write-up-preview
      className="my-10"
    >
      <ProjectBrowser embedded />
      <figcaption className="mt-4 text-xs text-muted">
        The live project browser. Open a project, use the arrow keys, then
        Escape to return. Its state stays inside this example.
      </figcaption>
    </figure>
  );
}
