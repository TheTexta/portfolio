import type { ReactNode } from "react";
import { writeUpPlacement } from "@/lib/server/write-up-media";
import { WriteUpVideoPlayer } from "./write-up-video-player";

export function WriteUpVideo({
  reference,
  caption,
  captions,
}: {
  reference: string;
  caption: ReactNode;
  captions?: { src: string; language: string; label: string };
}) {
  const placement = writeUpPlacement(reference);
  if (!placement) return null;
  return (
    <figure className="my-10">
      <WriteUpVideoPlayer
        reference={reference}
        label={placement.label}
        captions={captions}
      />
      <figcaption className="mt-3 text-[0.8125rem] leading-[1.6] text-muted">
        {caption}
      </figcaption>
    </figure>
  );
}
