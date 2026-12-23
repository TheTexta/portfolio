"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { projectCatalog } from "@/app/components/projects/project-catalog";
import { PROJECT_ROUTES } from "@/app/components/projects/project-routes";
import {
  EDITORIAL_HEADER_LINK_CLASS,
  SiteHeader,
} from "@/app/components/ui/editorial";
import HeaderDirectory from "@/app/components/ui/header-directory";
import { WriteUpContact } from "@/app/components/ui/write-up-contact";
import ThemeToggle from "@/app/components/ui/theme-toggle";
import { useHomeSection } from "@/app/hooks/use-home-section";
import { cn } from "@/lib/cn";
import { HOME_SECTIONS } from "@/lib/home-sections";

export default function PortfolioHeader({ contact }: { contact: ReactNode }) {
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
      className={cn(
        "[view-transition-name:portfolio-header] [&>nav]:px-2 [&>nav]:text-xs/none",
        home &&
          "max-md:[&>nav>a]:col-span-full max-md:[&>nav>a]:justify-self-center max-md:[&>nav>div]:hidden",
      )}
      directory={
        <HeaderDirectory
          segments={home ? (section?.label ? [section] : []) : undefined}
        />
      }
    >
      {home ? (
        <a
          href="#about"
          className={`${EDITORIAL_HEADER_LINK_CLASS} max-md:hidden`}
        >
          About
        </a>
      ) : (
        <Link
          href={PROJECT_ROUTES.portfolioProjects}
          className={`${EDITORIAL_HEADER_LINK_CLASS} max-md:hidden`}
        >
          Index
        </Link>
      )}
      <ThemeToggle compact className="hidden md:inline-flex" />
      {project && <WriteUpContact key={pathname}>{contact}</WriteUpContact>}
    </SiteHeader>
  );
}
