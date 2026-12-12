"use client";

import {
  animate,
  clamp,
  motion,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
  wrap,
  type MotionValue,
} from "framer-motion";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import Image from "next/image";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent,
} from "react";

import { useReducedMotion } from "@/app/hooks/use-reduced-motion";

type Slide = { file: string; alt: string; committedAt: string };
const AUTO_WIPE_SECONDS = 2;
const MANUAL_SECONDS = 0.16;
const WHEEL_THRESHOLD_PX = 18;
const WHEEL_GAP_MS = 45;
const TAP_SLOP = 6;
const timestamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Toronto",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

// At rest either neighbour is available. Mid-wipe, stay within the two
// frames already being compared, even when dragging through a loop boundary.
function adjacent(start: number, direction: number) {
  return direction > 0 ? Math.floor(start) + 1 : Math.ceil(start) - 1;
}

function scrub(start: number, delta: number) {
  return clamp(adjacent(start, -1), adjacent(start, 1), start + delta);
}

function Capture({
  basePath,
  slides,
  index,
  position,
  active,
  onResult,
}: {
  basePath: string;
  slides: Slide[];
  index: number;
  position: MotionValue<number>;
  active: boolean;
  onResult: (result: "loaded" | "failed") => void;
}) {
  // One unit is a full wipe. Clip the two adjacent frames at the same edge
  // without moving the artwork, including across the last-to-first boundary.
  const clipPath = useTransform(position, (value) => {
    const half = slides.length / 2;
    const offset = wrap(-half, half, index - value);
    if (Math.abs(offset) >= 1) return "inset(0 100% 0 0)";
    return `inset(0 ${Math.max(0, -offset) * 100}% 0 ${Math.max(0, offset) * 100}%)`;
  });
  const slide = slides[index];
  return (
    <motion.div
      className="absolute inset-0"
      style={{ clipPath }}
      aria-hidden={!active}
    >
      <Image
        src={`${basePath}/${slide.file}`}
        width={1440}
        height={1000}
        alt={slide.alt}
        unoptimized
        loading="eager"
        draggable={false}
        onLoad={() => onResult("loaded")}
        onError={() => onResult("failed")}
        className="block h-auto w-full"
      />
    </motion.div>
  );
}

export default function HomepageHistory({
  basePath,
  captures,
}: {
  basePath: string;
  captures: Slide[];
}) {
  const frame = useRef<HTMLDivElement>(null);
  // Native lazy loading skips the fully clipped frames, even in view.
  const near = useInView(frame, { margin: "600px 0px", once: true });
  const visible = useInView(frame, { amount: 0.5 });
  const reduced = useReducedMotion();
  const [results, setResults] = useState<Record<string, "loaded" | "failed">>(
    {},
  );
  const slides = captures.filter(({ file }) => results[file] !== "failed");
  const position = useMotionValue(0);
  const current = useTransform(position, (value) =>
    wrap(0, slides.length || 1, Math.round(value)),
  );
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [wheeling, setWheeling] = useState(false);
  const settlingTo = useRef<number | null>(null);
  const moved = useRef(false);
  const [drag, setDrag] = useState<{
    id: number;
    x: number;
    start: number;
    width: number;
  } | null>(null);
  const ready =
    slides.length > 1 && slides.every(({ file }) => results[file] === "loaded");
  const playing = ready && !reduced && !paused && !drag && !wheeling;
  useMotionValueEvent(current, "change", setIndex);

  const advance = useEffectEvent(() => {
    if (document.hidden || position.isAnimating()) return;
    settlingTo.current = null;
    animate(position, Math.round(position.get()) + 1, {
      duration: AUTO_WIPE_SECONDS,
      ease: [0.8, 0, 0.2, 1],
    });
  });

  useEffect(() => {
    if (!visible || !playing) return;
    // Give the displayed version a full reading interval after each wipe,
    // including a click or a swipe that interrupted autoplay.
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(advance, 2000);
    }
    schedule();
    const unsubscribe = position.on("animationComplete", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [playing, visible, position]);

  function settle(target: number) {
    settlingTo.current = target;
    if (reduced) position.jump(target);
    else
      animate(position, target, {
        duration: MANUAL_SECONDS,
        ease: [0.22, 1, 0.36, 1],
      });
  }

  // A second swipe starts from the last committed destination even if the
  // short snap animation hasn't finished. Autoplay can still be scrubbed.
  function takeOver() {
    position.stop();
    if (settlingTo.current !== null) position.jump(settlingTo.current);
    settlingTo.current = null;
    const value = position.get();
    // Near the ends of the slow autoplay ease, an almost invisible sliver
    // of the old image should not consume the next drag.
    if (Math.abs(value - Math.round(value)) < 0.1)
      position.jump(Math.round(value));
    return position.get();
  }

  // Discrete commands step from the displayed version, or the destination
  // already chosen by the previous command if it hasn't finished yet.
  function step(direction: number) {
    if (!ready) return;
    const start = takeOver();
    const displayed = Math.round(start);
    if (adjacent(start, direction) === displayed) position.jump(displayed);
    settle(displayed + direction);
  }

  const beginWheel = useEffectEvent(takeOver);
  const stepWheel = useEffectEvent(step);
  const cancelWheel = useEffectEvent(() => {
    if (settlingTo.current === null) settle(Math.round(position.get()));
  });

  useEffect(() => {
    const element = frame.current;
    if (!element || !ready || drag) return;
    let start: number | undefined;
    let committed = false;
    let distance = 0;
    let previous = 0;
    let peak = 0;
    let trough = 0;
    let lastTime = 0;
    let timer: number;

    function onWheel(event: WheelEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        Math.abs(event.deltaX) <= Math.abs(event.deltaY)
      )
        return;
      if (event.cancelable) event.preventDefault();
      const target = event.currentTarget as HTMLDivElement;
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? parseFloat(getComputedStyle(target).lineHeight) || 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? target.clientWidth
            : 1;
      const pixels = event.deltaX * unit;
      // A flick can still be accelerating when it crosses the threshold.
      // Count a second burst only after the first has noticeably tapered.
      const speed = Math.abs(pixels);
      const fresh =
        event.timeStamp - lastTime >= WHEEL_GAP_MS ||
        pixels * previous < 0 ||
        (trough < peak * 0.7 && speed >= Math.max(5, trough * 1.6));
      previous = pixels;
      lastTime = event.timeStamp;
      if (start === undefined || (committed && fresh)) {
        start = beginWheel();
        committed = false;
        distance = 0;
        peak = trough = speed;
        setWheeling(true);
      }
      if (speed > peak) peak = trough = speed;
      else trough = Math.min(trough, speed);
      if (!committed) {
        distance += pixels;
        if (Math.abs(distance) >= WHEEL_THRESHOLD_PX) {
          stepWheel(Math.sign(distance));
          committed = true;
        } else {
          position.set(scrub(start, distance / target.clientWidth));
        }
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!committed) cancelWheel();
        start = undefined;
        setWheeling(false);
      }, WHEEL_GAP_MS);
    }

    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.clearTimeout(timer);
      element.removeEventListener("wheel", onWheel);
    };
  }, [drag, position, ready]);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!ready || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    moved.current = false;
    setWheeling(false);
    setDrag({
      id: event.pointerId,
      start: takeOver(),
      x: event.clientX,
      width: event.currentTarget.clientWidth,
    });
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerId !== drag?.id) return;
    const distance = drag.x - event.clientX;
    if (event.type !== "pointerup") settle(Math.round(drag.start));
    else if (!moved.current && Math.abs(distance) < TAP_SLOP) {
      const { left, width } = event.currentTarget.getBoundingClientRect();
      step(event.clientX < left + width / 2 ? -1 : 1);
    } else {
      settle(
        Math.abs(distance) >= Math.min(36, drag.width * 0.1)
          ? adjacent(drag.start, distance)
          : Math.round(drag.start),
      );
    }
    setDrag(null);
  }

  if (!slides.length) {
    return (
      <p role="status">
        Homepage screenshots are unavailable. Reload to try again.
      </p>
    );
  }
  const { committedAt } = slides[index];

  return (
    <figure
      className="my-10"
      aria-label="Homepage evolution"
      onKeyDown={(event) => {
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          step(event.key === "ArrowRight" ? 1 : -1);
        }
      }}
    >
      <div
        ref={frame}
        className={`relative aspect-[1440/1000] touch-pan-y touch-pinch-zoom overflow-hidden bg-surface select-none ${ready ? "cursor-ew-resize" : ""}`}
        onPointerDown={startDrag}
        onPointerMove={(event) => {
          if (event.pointerId !== drag?.id) return;
          const distance = drag.x - event.clientX;
          if (Math.abs(distance) >= TAP_SLOP) moved.current = true;
          if (moved.current)
            position.set(scrub(drag.start, distance / drag.width));
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        {slides.slice(0, near ? slides.length : 1).map(({ file }, i) => (
          <Capture
            key={file}
            basePath={basePath}
            slides={slides}
            index={i}
            position={position}
            active={index === i}
            onResult={(result) =>
              setResults((previous) => ({ ...previous, [file]: result }))
            }
          />
        ))}
      </div>
      <figcaption className="flex items-center text-xs font-medium tracking-[0.08em] text-muted uppercase tabular-nums max-[360px]:tracking-normal [&_button]:flex [&_button]:min-h-11 [&_button]:w-11 [&_button]:cursor-pointer [&_button]:items-center [&_button]:text-ink [&_button]:hover:opacity-60 [&_button]:focus-visible:outline-1 [&_button]:focus-visible:outline-ink max-[360px]:[&_button]:w-9">
        {slides.length > 1 && (
          <button
            type="button"
            aria-label="Previous version"
            disabled={!ready}
            onClick={() => step(-1)}
          >
            <ArrowLeft size={16} aria-hidden />
          </button>
        )}
        <output
          className="min-w-[5ch] text-center tracking-normal text-ink"
          aria-label="Homepage version"
          aria-live={playing ? "off" : "polite"}
        >
          {index + 1}/{slides.length}
        </output>
        {slides.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Next version"
              disabled={!ready}
              onClick={() => step(1)}
            >
              <ArrowRight size={16} className="ml-auto" aria-hidden />
            </button>
            {!reduced && (
              <button
                type="button"
                className="justify-center"
                aria-label={paused ? "Play" : "Pause"}
                disabled={!ready}
                onClick={() => setPaused(!paused)}
              >
                {paused ? (
                  <Play size={14} aria-hidden />
                ) : (
                  <Pause size={14} aria-hidden />
                )}
              </button>
            )}
          </>
        )}
        <time className="ml-auto" dateTime={committedAt}>
          {timestamp.format(new Date(committedAt))}
        </time>
      </figcaption>
    </figure>
  );
}
