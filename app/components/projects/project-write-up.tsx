import Image from "next/image";
import { type ComponentProps, type ReactNode } from "react";

import type { ProjectDefinition } from "./project-catalog";
import styles from "./project-write-up.module.css";
import WriteUpContents from "./write-up-contents";
import {
  BorderContainer,
  EDITORIAL_GUTTER_CLASS,
} from "@/app/components/ui/editorial";
import { cn } from "@/lib/cn";
import type { WriteUpContentsEntry } from "@/lib/mdx/write-up-contents";

export default function ProjectWriteUp({
  children,
  project,
  contents,
}: {
  children: ReactNode;
  project: ProjectDefinition;
  contents: WriteUpContentsEntry[];
}) {
  return (
    <>
      <aside
        className={cn(
          EDITORIAL_GUTTER_CLASS,
          "group/contents absolute inset-y-0 left-0 hidden w-[calc(50%-21rem)] lg:block lg:pr-8 print:hidden",
        )}
      >
        <WriteUpContents entries={contents} title={project.title} />
      </aside>
      <article
        id="write-up-article"
        data-project={project.id}
        tabIndex={-1}
        className="mx-auto w-[calc(100%-2.5rem)] max-w-2xl scroll-mt-20 pt-9 pb-16 text-base leading-[1.8] wrap-break-word outline-none sm:w-[calc(100%-4rem)] md:pt-20 md:pb-28 lg:w-2/3"
        aria-labelledby="write-up-title"
      >
        <div
          id="write-up-body"
          className="flow-root [&>:first-child]:mt-0 [&>:last-child]:mb-0"
        >
          {children}
        </div>
      </article>
    </>
  );
}

export function WriteUpBody({ children }: { children: ReactNode }) {
  return (
    <div
      id="write-up-content"
      className={cn(
        styles.body,
        "flow-root [&>:last-child]:mb-0",
        "[&_[data-write-up-heading]]:scroll-mt-20 [&_[data-write-up-heading]]:outline-none",
        "[&>h2]:mt-12 [&>h2]:mb-5 [&>h2]:font-sans [&>h2]:text-2xl [&>h2]:leading-tight [&>h2]:font-semibold [&>h2]:text-balance",
        "[&>h3]:mt-8 [&>h3]:mb-3 [&>h3]:text-lg [&>h3]:leading-[1.4] [&>h3]:font-semibold",
        "[&_li+li]:mt-2 [&_ol]:list-decimal [&_ol]:ps-5 [&_ul]:list-disc [&_ul]:ps-5 [&>ol]:my-5 [&>p:not([data-write-up-lead])]:my-5 [&>ul]:my-5",
        "[&>:not([data-write-up-preview])_a]:underline [&>:not([data-write-up-preview])_a]:underline-offset-[0.2em]",
      )}
    >
      {children}
    </div>
  );
}

export function WriteUpTitle({
  className,
  children,
  ...props
}: ComponentProps<"h1">) {
  return (
    <BorderContainer
      data-write-up-title
      centerWidth="min(36.5rem, calc(100% - 1.5rem))"
      className="h-auto grid-rows-[1.5rem_auto_1.5rem] md:grid-rows-[minmax(3.75rem,1fr)_auto_minmax(3.75rem,1fr)] md:py-12"
    >
      <h1
        {...props}
        id="write-up-title"
        className={cn("framed-title py-[0.23em]", styles.title, className)}
      >
        <span>{children}</span>
      </h1>
    </BorderContainer>
  );
}

export function WriteUpProjectMeta({ children }: { children: ReactNode }) {
  return (
    <div data-write-up-meta className={styles.meta}>
      {children}
    </div>
  );
}

export function WriteUpFigure({
  src,
  alt,
  width,
  height,
  children,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  children: ReactNode;
}) {
  return (
    <figure className="my-10">
      <Image
        className="block h-auto w-full"
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes="(min-width: 736px) 672px, (min-width: 640px) calc(100vw - 64px), calc(100vw - 40px)"
      />
      <figcaption className="mx-auto max-w-2xl text-[0.8125rem] leading-[1.6] text-muted">
        {children}
      </figcaption>
    </figure>
  );
}

export function WriteUpMediaPlaceholder({ children }: { children: ReactNode }) {
  return (
    <figure className="my-10">
      <div className="flex min-h-48 items-center justify-center border border-dashed border-muted p-6 text-center text-sm leading-[1.8] text-muted">
        Image / video placeholder
      </div>
      <figcaption className="mt-3 text-[0.8125rem] leading-[1.6] text-muted">
        {children}
      </figcaption>
    </figure>
  );
}

export function WriteUpProjectDetails({
  project,
}: {
  project: ProjectDefinition;
}) {
  return (
    <dl aria-label="Project details">
      {[
        ["Year", project.date],
        ["Role", project.role],
        ["Status", project.status],
      ].map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
