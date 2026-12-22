"use client";

import { useState } from "react";
import { HlsVideo, type VideoSource } from "@/app/components/media/hls-video";

export function WriteUpVideoPlayer({
  reference,
  label,
  captions,
}: {
  reference: string;
  label: string;
  captions?: { src: string; language: string; label: string };
}) {
  const [source, setSource] = useState<VideoSource>();
  const [state, setState] = useState<"idle" | "loading" | "unavailable">(
    "idle",
  );

  async function load() {
    setSource(undefined);
    setState("loading");
    try {
      const response = await fetch(
        `/api/write-up-media/${encodeURIComponent(reference)}`,
        {
          cache: "no-store",
          signal: AbortSignal.timeout(12_000),
        },
      );
      if (!response.ok) throw Error();
      setSource((await response.json()) as VideoSource);
      setState("idle");
    } catch {
      setState("unavailable");
    }
  }

  return (
    <>
      {source && <HlsVideo source={source} label={label} captions={captions} />}
      <div
        className={
          source
            ? "mt-2"
            : "flex aspect-video items-center justify-center border border-ink p-4"
        }
      >
        <button
          className="min-h-11 cursor-pointer underline underline-offset-4 disabled:cursor-wait"
          type="button"
          aria-label={`${source ? "Reload" : "Load"} video: ${label}`}
          onClick={() => void load()}
          disabled={state === "loading"}
        >
          {state === "loading"
            ? "Loading video…"
            : source
              ? "Reload video"
              : "Load video"}
        </button>
      </div>
      {state === "unavailable" && (
        <p role="status">This video is currently unavailable.</p>
      )}
    </>
  );
}
