"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import {
  followReveal,
  idleReveal,
  PULSE_DURATION_SECONDS,
  PULSE_EXPAND_SECONDS,
  PULSE_RETURN_SECONDS,
  PULSE_WOBBLE_SECONDS,
  pulseHardness,
  revealPulse,
} from "./grain-model";
import type { createGrainRenderer } from "./grain-renderer";
import styles from "./grain-demo.module.css";

const ASSETS = "/projects/bur1alrites/grain-demo";

export default function GrainDemo() {
  const id = useId();
  const scene = useRef<HTMLButtonElement>(null);
  const poster = useRef<HTMLImageElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const controls = useRef<{
    togglePlayback: () => void;
    showOriginal: (value: boolean) => void;
  } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">(
    "loading",
  );
  const [playing, setPlaying] = useState(false);
  const [original, setOriginal] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    const element = scene.current!;
    const image = poster.current!;
    const clip = video.current!;
    const surface = canvas.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let renderer: ReturnType<typeof createGrainRenderer> | null = null;
    let disposed = false;
    let pageActive = true;
    let started = false;
    let videoStarted = false;
    let visible = false;
    let wantsPlay = !motion.matches;
    let showOriginal = false;
    let pointerActive = false;
    let pointerUntil = 0;
    let target = idleReveal(0);
    let position = { ...target };
    let elapsed = 0;
    let lastFrame = 0;
    let frame = 0;
    let pulseStarted = -Infinity;
    let pulseFrom = 1;
    let hardnessFrom = 0;
    let width = element.clientWidth;
    let height = element.clientHeight;

    const active = () => visible && pageActive && !document.hidden && !disposed;
    const draw = (now: number) => {
      frame = 0;
      if (!renderer || !active()) return;
      const pulseAge = (now - pulseStarted) / 1000;
      const pulseDuration = motion.matches
        ? PULSE_RETURN_SECONDS
        : PULSE_DURATION_SECONDS;
      const pulsing = pulseAge >= 0 && pulseAge < pulseDuration;
      const revealScale = revealPulse(pulseAge, pulseFrom, motion.matches);
      const hardness = pulseHardness(pulseAge, hardnessFrom, motion.matches);
      const delta = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
      // Keep the short wobble at display refresh; cap the longer loops to ~30fps.
      const fastPulse =
        pulsing &&
        !motion.matches &&
        pulseAge < PULSE_EXPAND_SECONDS + PULSE_WOBBLE_SECONDS;
      // Do not let the slower return loop hold the final wobble frame too long.
      const leftFastPulse =
        pulseAge >= PULSE_EXPAND_SECONDS + PULSE_WOBBLE_SECONDS &&
        pulseAge - delta < PULSE_EXPAND_SECONDS + PULSE_WOBBLE_SECONDS;
      if (
        !fastPulse &&
        !leftFastPulse &&
        (wantsPlay || pulsing) &&
        lastFrame &&
        now - lastFrame < 30
      ) {
        frame = requestAnimationFrame(draw);
        return;
      }
      lastFrame = now;
      if (wantsPlay) elapsed += delta;
      if (wantsPlay && !motion.matches && !pointerActive && now > pointerUntil)
        target = idleReveal(elapsed);
      position =
        wantsPlay && !motion.matches
          ? followReveal(position, target, delta)
          : { ...target };
      try {
        // Some decoders report HAVE_CURRENT_DATA before their first frame is
        // paintable. Keep the real poster until playback has actually advanced.
        if (clip.readyState >= 2 && clip.currentTime > 0) videoStarted = true;
        renderer.draw(
          videoStarted && clip.readyState >= 2 ? clip : image,
          width,
          height,
          position,
          elapsed,
          showOriginal,
          revealScale,
          hardness,
        );
        surface.style.opacity = "1";
        element.dataset.revealX = position.x.toFixed(4);
        element.dataset.revealY = position.y.toFixed(4);
        element.dataset.revealScale = revealScale.toFixed(4);
        element.dataset.brushHardness = hardness.toFixed(4);
        element.dataset.pulse = !pulsing
          ? "none"
          : motion.matches
            ? "hold"
            : pulseAge < PULSE_EXPAND_SECONDS
              ? "expand"
              : pulseAge < PULSE_EXPAND_SECONDS + PULSE_WOBBLE_SECONDS
                ? "wobble"
                : "return";
        element.dataset.mode = pointerActive
          ? "pointer"
          : wantsPlay && !motion.matches
            ? "idle"
            : "still";
      } catch {
        fail();
        return;
      }
      if (wantsPlay || pulsing) frame = requestAnimationFrame(draw);
    };
    const invalidate = () => {
      if (!frame && active()) frame = requestAnimationFrame(draw);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = 0;
      clip.pause();
    };
    const fail = () => {
      stop();
      renderer?.destroy();
      renderer = null;
      surface.style.opacity = "0";
      if (!disposed) {
        setPlaying(false);
        setStatus("unavailable");
      }
    };
    const syncPlayback = () => {
      if (!renderer) return;
      if (!active() || !wantsPlay) stop();
      else
        void clip.play().then(
          () => {
            // A late play promise cannot restart an offscreen/paused clip.
            if (!active() || !wantsPlay) clip.pause();
          },
          () => {
            if (!active() || !wantsPlay) return;
            wantsPlay = false;
            setPlaying(false);
            invalidate();
          },
        );
      invalidate();
    };
    controls.current = {
      togglePlayback() {
        wantsPlay = !wantsPlay;
        setPlaying(wantsPlay);
        syncPlayback();
      },
      showOriginal(value) {
        showOriginal = value;
        invalidate();
      },
    };

    const prepare = async () => {
      if (started || disposed) return;
      started = true;
      try {
        const [module] = await Promise.all([
          import("./grain-renderer"),
          image.decode(),
        ]);
        if (disposed) return;
        renderer = module.createGrainRenderer(surface);
        clip.src = `${ASSETS}/reel.mp4`;
        clip.load();
        setStatus("ready");
        setPlaying(wantsPlay);
        syncPlayback();
      } catch {
        if (!disposed) fail();
      }
    };
    const near = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          void prepare();
          near.disconnect();
        }
      },
      { rootMargin: "240px" },
    );
    const visibility = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        syncPlayback();
      },
      { threshold: 0 },
    );
    const resize = new ResizeObserver(() => {
      width = element.clientWidth;
      height = element.clientHeight;
      invalidate();
    });
    const pointer = (event: Pick<PointerEvent, "clientX" | "clientY">) => {
      const bounds = element.getBoundingClientRect();
      target = {
        x: Math.max(
          0,
          Math.min(1, (event.clientX - bounds.left) / bounds.width),
        ),
        y: Math.max(
          0,
          Math.min(1, (event.clientY - bounds.top) / bounds.height),
        ),
      };
      pointerActive = true;
      invalidate();
    };
    const leave = () => {
      pointerActive = false;
      pointerUntil = performance.now() + 900;
      invalidate();
    };
    const release = (event: PointerEvent) => {
      if (event.pointerType === "touch") leave();
    };
    const expand = (event: MouseEvent) => {
      if (event.button !== 0 || !renderer || showOriginal) return;
      const now = performance.now();
      pulseFrom = revealPulse(
        (now - pulseStarted) / 1000,
        pulseFrom,
        motion.matches,
      );
      hardnessFrom = pulseHardness(
        (now - pulseStarted) / 1000,
        hardnessFrom,
        motion.matches,
      );
      pulseStarted = now;
      if (!event.detail) {
        // Native Enter/Space activation expands at the centre without starting
        // an idle path beneath a keyboard user's comparison.
        target = { x: 0.5, y: 0.5 };
        pointerActive = false;
        pointerUntil = now + PULSE_DURATION_SECONDS * 1000;
      }
      invalidate();
    };
    const syncMotion = () => {
      if (motion.matches) {
        wantsPlay = false;
        pulseStarted = -Infinity;
        setPlaying(false);
      }
      syncPlayback();
    };
    const videoError = () => {
      wantsPlay = false;
      clip.pause();
      setPlaying(false);
      setVideoFailed(true);
      invalidate();
    };
    const contextLost = (event: Event) => {
      event.preventDefault();
      fail();
    };
    const hide = () => {
      pageActive = false;
      stop();
    };
    const show = () => {
      pageActive = true;
      syncPlayback();
    };
    near.observe(element);
    visibility.observe(element);
    resize.observe(element);
    element.addEventListener("pointerenter", pointer);
    element.addEventListener("pointermove", pointer);
    element.addEventListener("pointerdown", pointer);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("pointercancel", leave);
    element.addEventListener("pointerup", release);
    element.addEventListener("click", expand);
    clip.addEventListener("loadeddata", invalidate);
    clip.addEventListener("error", videoError);
    motion.addEventListener("change", syncMotion);
    document.addEventListener("visibilitychange", syncPlayback);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    surface.addEventListener("webglcontextlost", contextLost);
    return () => {
      disposed = true;
      stop();
      controls.current = null;
      near.disconnect();
      visibility.disconnect();
      resize.disconnect();
      renderer?.destroy();
      element.removeEventListener("pointerenter", pointer);
      element.removeEventListener("pointermove", pointer);
      element.removeEventListener("pointerdown", pointer);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("pointercancel", leave);
      element.removeEventListener("pointerup", release);
      element.removeEventListener("click", expand);
      clip.removeEventListener("loadeddata", invalidate);
      clip.removeEventListener("error", videoError);
      motion.removeEventListener("change", syncMotion);
      document.removeEventListener("visibilitychange", syncPlayback);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      surface.removeEventListener("webglcontextlost", contextLost);
      clip.removeAttribute("src");
      clip.load();
    };
  }, []);

  return (
    <figure
      id="grain-demo"
      className={styles.figure}
      aria-label="Interactive grain comparison"
      data-grain-demo
    >
      <button
        ref={scene}
        type="button"
        disabled={status !== "ready"}
        aria-label="Expand the clear area"
        className={styles.scene}
        aria-describedby={`${id}-help`}
        data-grain-scene
      >
        <Image
          ref={poster}
          src={`${ASSETS}/reel-poster.webp`}
          alt="Black-and-white moving-image textures from Allie's bur1alrites opening reel."
          width={1280}
          height={720}
          unoptimized
          className={styles.poster}
        />
        <video
          ref={video}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          className={styles.video}
        />
        <canvas ref={canvas} aria-hidden="true" className={styles.canvas} />
      </button>
      <figcaption className={styles.caption}>
        <div className={styles.controls}>
          <span id={`${id}-help`}>Move to reveal. Click to expand.</span>
          <div className={styles.buttons}>
            <button
              type="button"
              disabled={status !== "ready" || videoFailed}
              onClick={() => controls.current?.togglePlayback()}
            >
              {playing ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              disabled={status !== "ready"}
              aria-pressed={original}
              onClick={() => {
                setOriginal(!original);
                controls.current?.showOriginal(!original);
              }}
            >
              Show original
            </button>
          </div>
        </div>
        <span className={styles.note}>
          Grain amplified for comparison. Tap to expand.
        </span>
        <span className={styles.credit}>
          Footage:{" "}
          <a href="https://bur1alrites.vercel.app/">Allie / bur1alrites</a>.{" "}
          Excerpt from the opening reel.
        </span>
        <span role="status" className={styles.message}>
          {status === "unavailable" ? (
            <>
              Interactive grain is unavailable in this browser.{" "}
              <a href={`${ASSETS}/reel.mp4`}>Open the original video</a>.
            </>
          ) : videoFailed ? (
            "Video unavailable; the still-image comparison remains interactive."
          ) : null}
        </span>
      </figcaption>
    </figure>
  );
}
