"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { advance, drawingSize, treatments, type Mode } from "./demo-model";
import { optionStyle } from "./options";
import type { createPrint } from "./print-renderer";

type Settings = { mode: Mode; playing: boolean; name: boolean };
const initial: Settings = { mode: "fast", playing: false, name: true };
const actionStyle =
  "min-h-11 cursor-pointer underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export default function PrintDemo() {
  const id = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const update = useRef<(change: Partial<Settings>) => void>(() => {});
  const [settings, setSettings] = useState(initial);
  const [status, setStatus] = useState<"poster" | "ready" | "failed">("poster");

  useEffect(() => {
    const element = canvas.current!;
    const controller = new AbortController();
    const { signal } = controller;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let state = { ...initial, playing: !motion.matches };
    let print: Awaited<ReturnType<typeof createPrint>> | undefined;
    let visible = false;
    let ready = false;
    let time = 2.8;
    let previous: number | null = null;
    let frame: number | undefined;
    let pointer: { x: number; y: number; movedAt: number } | null = null;

    function stop() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      previous = null;
      pointer = null;
    }

    function fail() {
      if (signal.aborted) return;
      setStatus("failed");
      controller.abort();
    }

    function draw(now?: number) {
      frame = undefined;
      if (!print || signal.aborted || !visible || document.hidden) return;
      if (now !== undefined) {
        if (previous !== null) time = advance(time, state.mode, now - previous);
        previous = now;
        // Bridge gaps between mouse events without leaving a stationary glint.
        if (pointer && now - pointer.movedAt > 100) pointer = null;
      }
      try {
        print.draw(time, state.mode, state.name, pointer);
      } catch {
        fail();
        return;
      }
      if (!ready) {
        ready = true;
        setSettings(state);
        setStatus("ready");
      }
      if (state.playing) frame = requestAnimationFrame(draw);
    }

    function refresh() {
      stop();
      if (!print || !visible || document.hidden) return;
      const rect = element.getBoundingClientRect();
      const size = drawingSize(
        rect.width,
        rect.height,
        window.devicePixelRatio,
      );
      if (!size) return;
      if (element.width !== size.width || element.height !== size.height) {
        element.width = size.width;
        element.height = size.height;
      }
      draw();
    }

    update.current = (change) => {
      state = { ...state, ...change };
      setSettings(state);
      refresh();
    };
    motion.addEventListener(
      "change",
      () => {
        if (motion.matches) update.current({ playing: false });
      },
      { signal },
    );
    document.addEventListener("visibilitychange", refresh, { signal });
    element.addEventListener("webglcontextlost", fail, { signal });
    element.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType !== "mouse" || !state.playing || !visible) return;
        const rect = element.getBoundingClientRect();
        pointer = {
          x: (event.clientX - rect.left) / rect.width,
          y: (event.clientY - rect.top) / rect.height,
          movedAt: event.timeStamp,
        };
      },
      { signal },
    );
    const clearPointer = () => {
      pointer = null;
    };
    element.addEventListener("pointerleave", clearPointer, { signal });
    element.addEventListener("pointercancel", clearPointer, { signal });

    const resize = new ResizeObserver(refresh);
    const intersection = new IntersectionObserver((entries) => {
      visible = entries.at(-1)?.isIntersecting ?? false;
      refresh();
    });
    const near = new IntersectionObserver(
      async (entries) => {
        if (!entries.at(-1)?.isIntersecting || signal.aborted) return;
        near.disconnect();
        try {
          const { createPrint } = await import("./print-renderer");
          const renderer = await createPrint(element, signal);
          if (signal.aborted) return renderer.dispose();
          print = renderer;
          refresh();
        } catch {
          fail();
        }
      },
      { rootMargin: "400px" },
    );
    near.observe(element);
    intersection.observe(element);
    resize.observe(element);
    signal.addEventListener("abort", () => {
      stop();
      near.disconnect();
      intersection.disconnect();
      resize.disconnect();
      print?.dispose();
      print = undefined;
    });
    return () => controller.abort();
  }, []);

  const { mode, playing, name } = status === "ready" ? settings : initial;
  return (
    <figure className="my-10" data-anya-print aria-describedby={id}>
      <div className="relative aspect-2/1">
        <Image
          unoptimized
          width={1344}
          height={672}
          src="/projects/anya-kasuri/write-up/marbling.webp"
          alt={
            status === "ready"
              ? `${treatments[mode].label}: scarlet, pink and violet print ${name ? "with Anya Kasuri’s lettering in reversed colours" : "without lettering"}.`
              : "Anya Kasuri’s lettering reverses the colours of a scarlet, pink and violet print."
          }
          className="size-full"
        />
        <canvas
          ref={canvas}
          aria-hidden="true"
          className={`absolute inset-0 size-full ${status === "ready" ? "" : "invisible"}`}
        />
      </div>
      {status === "ready" && (
        <>
          <div
            role="group"
            aria-label="Print treatment"
            className="grid grid-cols-3 divide-x divide-ink border border-ink"
          >
            {(Object.keys(treatments) as Mode[]).map((key) => (
              <button
                type="button"
                key={key}
                className={optionStyle}
                aria-pressed={mode === key}
                onClick={() => update.current({ mode: key })}
              >
                {treatments[key].label}
              </button>
            ))}
          </div>
          <div
            role="group"
            aria-label="Print controls"
            className="flex flex-wrap justify-between gap-x-4 text-sm"
          >
            <button
              type="button"
              className={actionStyle}
              onClick={() => update.current({ playing: !playing })}
            >
              {playing ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              className={actionStyle}
              onClick={() => update.current({ name: !name })}
            >
              {name ? "Hide name" : "Show name"}
            </button>
          </div>
        </>
      )}
      <figcaption
        id={id}
        className="mt-3 text-[0.8125rem] leading-[1.6] text-muted"
      >
        <span role="status">
          {status === "failed"
            ? "Interactive print unavailable. Showing a still of the marbling."
            : treatments[mode].caption}
        </span>{" "}
        The comparison uses the site’s shaders with the current lettering and a
        fixed composition.
      </figcaption>
    </figure>
  );
}
