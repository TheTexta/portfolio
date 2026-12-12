import ProjectBrowser from "@/app/components/projects/project-browser";
import { BorderContainer } from "@/app/components/ui/editorial";
import { AnimatedText } from "../ui/animated-text";

export function PortfolioFrameExample() {
  return (
    <figure
      aria-label="Portfolio frame example"
      data-write-up-preview
      className="my-10"
    >
      <BorderContainer
        centerWidth="min(36.5rem, calc(100% - 1.125rem))"
        className="h-auto min-h-44 grid-rows-[minmax(1.5rem,1fr)_auto_minmax(1.5rem,1fr)] sm:min-h-56"
      >
        <span className="framed-title py-4">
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
