import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";

import type { ProjectTitleTreatment } from "@/app/components/projects/project-catalog";
import { cn } from "@/lib/cn";

const projectTitleStyles = cva("font-display [font-synthesis:none]", {
  variants: {
    context: {
      rail: "text-[1.3125rem]",
      gallery: "text-[min(1.3125rem,7.35cqi)] leading-6",
      mobile: "text-[1.3125rem]",
      focus: "text-[clamp(1.75rem,3vw,3rem)]",
      caseStudy: "text-[clamp(2.75rem,7vw,6.5rem)]",
    },
    treatment: {
      bur1alrites: "leading-[0.78] font-black tracking-[-0.085em] uppercase",
      grailed: "leading-[0.78] font-black tracking-[-0.065em]",
      "photo-graph":
        "font-editorial leading-[0.98] font-medium tracking-[-0.025em]",
      nepo: "font-experimental leading-[0.9] font-normal tracking-[-0.045em] italic",
      "elliot-mairet": null,
      software: "leading-[1.05] font-semibold tracking-[-0.025em]",
    } satisfies Record<ProjectTitleTreatment, string | null>,
  },
  compoundVariants: [
    {
      context: "gallery",
      treatment: "bur1alrites",
      className: "text-[1.15rem] leading-6",
    },
    {
      context: "gallery",
      treatment: "elliot-mairet",
      className: "font-semibold tracking-[-0.025em]",
    },
    {
      context: "gallery",
      treatment: "nepo",
      className: "text-[min(1.3125rem,6.6cqi)] leading-6",
    },
    {
      context: ["rail", "mobile"],
      treatment: "grailed",
      className: "text-xl leading-[1.375rem]",
    },
    {
      context: ["rail", "mobile"],
      treatment: "bur1alrites",
      className: "text-[1.15rem] leading-5",
    },
    {
      context: ["rail", "mobile"],
      treatment: "photo-graph",
      className: "text-[1.2rem] leading-5",
    },
    {
      context: ["rail", "mobile"],
      treatment: "elliot-mairet",
      className: "text-[1.3125rem] leading-6 font-semibold tracking-[-0.025em]",
    },
    {
      context: "rail",
      treatment: "nepo",
      className: "text-[1.4375rem] leading-[1.5625rem]",
    },
    {
      context: "mobile",
      treatment: "nepo",
      className: "text-sm leading-4",
    },
  ],
  defaultVariants: {
    context: "rail",
  },
});

type ProjectTitleProps = HTMLAttributes<HTMLElement> &
  VariantProps<typeof projectTitleStyles> & {
    as?: "h1" | "h2" | "h3" | "span";
    treatment: ProjectTitleTreatment;
  };

export default function ProjectTitle({
  as: Component = "span",
  className,
  context,
  treatment,
  ...props
}: ProjectTitleProps) {
  return (
    <Component
      className={cn(projectTitleStyles({ context, treatment }), className)}
      {...props}
    />
  );
}
