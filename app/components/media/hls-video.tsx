"use client";

import { useEffect, useRef, useState } from "react";
import type Hls from "hls.js";

export type VideoSource = { playbackUrl: string; posterUrl?: string };

export function HlsVideo({
  source,
  label,
  captions,
}: {
  source: VideoSource;
  label: string;
  captions?: { src: string; language: string; label: string };
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const url = source.playbackUrl;

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let controller: Hls | undefined;
    let cancelled = false;
    const fail = () => {
      if (!cancelled) setFailed(true);
    };

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = url;
    } else {
      void import("hls.js")
        .then(({ default: Hls }) => {
          if (cancelled) return;
          if (!Hls.isSupported()) {
            fail();
            return;
          }
          controller = new Hls();
          controller.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal) {
              controller?.destroy();
              controller = undefined;
              fail();
            }
          });
          controller.loadSource(url);
          controller.attachMedia(video);
        })
        .catch(fail);
    }

    return () => {
      cancelled = true;
      controller?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [url]);

  return (
    <>
      <video
        ref={ref}
        className="block aspect-video w-full bg-black"
        aria-label={label}
        poster={source.posterUrl}
        preload="none"
        controls
        playsInline
        crossOrigin={captions ? "anonymous" : undefined}
        onError={() => setFailed(true)}
      >
        {captions && (
          <track
            kind="captions"
            src={captions.src}
            srcLang={captions.language}
            label={captions.label}
            default
          />
        )}
      </video>
      {failed && (
        <p role="status">
          Video playback is unavailable. Reload the video to try again.
        </p>
      )}
    </>
  );
}
