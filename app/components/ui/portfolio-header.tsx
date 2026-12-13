"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { projectCatalog } from "@/app/components/projects/project-catalog";
import { PROJECT_ROUTES } from "@/app/components/projects/project-routes";
import {
  EDITORIAL_HEADER_LINK_CLASS,
  SiteHeader,
} from "@/app/components/ui/editorial";
import HeaderDirectory from "@/app/components/ui/header-directory";
import ThemeToggle from "@/app/components/ui/theme-toggle";
import { useHomeSection } from "@/app/hooks/use-home-section";
import { HOME_SECTIONS } from "@/lib/home-sections";

export default function PortfolioHeader() {
  const pathname = usePathname();
  const home = pathname === "/" || pathname === "/portfolio";
  const activeSection = useHomeSection(home ? pathname : null);
  const section = HOME_SECTIONS.find(({ id }) => id === activeSection);
  const project = projectCatalog.find(
    ({ writeUpHref }) => writeUpHref === pathname,
  );

  return (
    <SiteHeader
      ariaLabel={project && `${project.title} navigation`}
      className="[view-transition-name:portfolio-header] [&>nav]:px-2 [&>nav]:text-xs/none"
      directory={
        <HeaderDirectory
          segments={home ? (section?.label ? [section] : []) : undefined}
        />
      }
    >
      {home ? (
        <a href="#about" className={EDITORIAL_HEADER_LINK_CLASS}>
          About
        </a>
      ) : (
        <Link
          href={PROJECT_ROUTES.portfolioProjects}
          className={EDITORIAL_HEADER_LINK_CLASS}
        >
          Index
        </Link>
      )}
      <ThemeToggle
        compact
        className={home ? "hidden sm:inline-flex" : undefined}
      />
    </SiteHeader>
  );
}
