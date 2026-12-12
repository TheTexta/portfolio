"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { PROJECT_ROUTES } from "@/app/components/projects/project-routes";
import { AnimatedText } from "@/app/components/ui/animated-text";

export type HeaderDirectorySegment = {
  label: string;
  href: string;
};

// Server HTML (and its hydration render) has a complete path without motion.
const subscribe = () => () => {};
const onClient = () => true;
const onServer = () => false;

function getPathDirectorySegments(pathname: string): HeaderDirectorySegment[] {
  const normalizedPathname = pathname.replace(/\/+$/, "");
  const pathSegments = normalizedPathname.split("/").filter(Boolean);

  return pathSegments.map((label, index) => {
    if (label === "portfolio") {
      return { label, href: PROJECT_ROUTES.home };
    }

    if (label === "projects") {
      return { label, href: PROJECT_ROUTES.portfolioProjects };
    }

    if (label === "write-ups") {
      return { label, href: PROJECT_ROUTES.portfolioWriteUps };
    }

    return {
      label,
      href: `/${pathSegments.slice(0, index + 1).join("/")}`,
    };
  });
}

export default function HeaderDirectory({
  segments,
}: {
  segments?: readonly HeaderDirectorySegment[];
}) {
  const pathname = usePathname();
  const hydrated = useSyncExternalStore(subscribe, onClient, onServer);
  const directorySegments = segments ?? getPathDirectorySegments(pathname);
  const directoryKey = directorySegments
    .map((segment) => `${segment.label}-${segment.href}`)
    .join("/");
  const characterOffsets = directorySegments.reduce(
    (offsets, segment) => [
      ...offsets,
      offsets[offsets.length - 1] + Array.from(segment.label).length + 1,
    ],
    [1],
  );

  function renderText(text: string, offset: number) {
    return (
      <AnimatedText
        aria-hidden
        animateOnMount={hydrated}
        animationKey={directoryKey}
        characterOffset={offset}
      >
        {text}
      </AnimatedText>
    );
  }

  return (
    <span
      aria-label="Directory"
      className="header-directory inline-flex min-h-4.5 items-center"
    >
      {directorySegments.length > 0 && renderText("/", 0)}
      {directorySegments.map((segment, index) => {
        const SegmentLink =
          segment.href === PROJECT_ROUTES.home ||
          segment.href.startsWith(`${pathname}#`)
            ? "a"
            : Link;
        return (
          <span
            key={`${segment.label}-${segment.href}`}
            className="inline-flex items-center"
          >
            <SegmentLink
              href={segment.href}
              aria-label={segment.label}
              className="header-link inline-flex items-center"
            >
              {renderText(segment.label, characterOffsets[index])}
            </SegmentLink>
            {renderText("/", characterOffsets[index + 1] - 1)}
          </span>
        );
      })}
    </span>
  );
}
