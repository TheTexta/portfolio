"use client";

import { type RefObject, useEffect, useRef } from "react";
import { animate } from "framer-motion";

import styles from "./elastic-corners.module.css";

const corners = ["top-left", "top-right", "bottom-left", "bottom-right"];
const radius = 128;
const maxExtension = 8;
const overhang = 16;

type Point = { x: number; y: number };

function connectFrame(
  frame: HTMLDivElement,
  overlay: HTMLDivElement,
  reduced: boolean,
) {
  const path = overlay.querySelector("path")!;
  const handles = corners.map((corner) => ({
    grip: overlay.querySelector<HTMLButtonElement>(`[data-grip="${corner}"]`)!,
    arms: frame.querySelector<HTMLElement>(`[data-border-corner="${corner}"]`)!,
    left: corner.endsWith("left"),
    top: corner.startsWith("top"),
  }));
  let pointer: Point | null = null;
  let drag: { id: number | null; start: Point } | null = null;
  let moving = -1;
  let offset = { x: 0, y: 0 };
  let spring: { stop: () => void } | undefined;
  let pending = 0;
  let active = false;

  function draw() {
    pending = 0;
    const rect = overlay.getBoundingClientRect();
    const nearby =
      pointer &&
      pointer.x > rect.left - radius &&
      pointer.x < rect.right + radius &&
      pointer.y > rect.top - radius &&
      pointer.y < rect.bottom + radius;
    if (!active && !nearby && moving < 0) return;
    active = Boolean(nearby) || moving >= 0;
    const pulled = handles[moving];
    const cell = pulled?.arms.getBoundingClientRect();
    if (cell) {
      // Keep both lines projecting beyond each crossing, even in narrow gutters.
      const bounds = frame.getBoundingClientRect();
      const sideInset = Math.min(overhang, cell.width / 2);
      offset.x = pulled.left
        ? Math.max(offset.x, bounds.left + sideInset - rect.left)
        : Math.min(offset.x, bounds.right - sideInset - rect.right);
      offset.y = pulled.top
        ? Math.max(offset.y, bounds.top + overhang - rect.top)
        : Math.min(offset.y, bounds.bottom - overhang - rect.bottom);
    }
    const points = handles.map(({ grip, arms, left, top }, i) => {
      // Both crossings on a guide follow the same perpendicular displacement.
      const dx = pulled?.left === left ? offset.x : 0;
      const dy = pulled?.top === top ? offset.y : 0;
      const x = (left ? 0.5 : rect.width - 0.5) + dx;
      const y = (top ? 0.5 : rect.height - 0.5) + dy;
      const distance = pointer
        ? Math.hypot(pointer.x - rect.left - x, pointer.y - rect.top - y)
        : Infinity;
      const strength =
        moving === i && drag ? 1 : Math.max(0, 1 - distance / radius);
      const extra = reduced ? 0 : maxExtension * strength;
      arms.style.setProperty("--corner-offset", `${-extra}px`);
      grip.style.transform = `translate(${dx}px, ${dy}px)`;
      const visible = strength > 0 && (moving < 0 || moving === i);
      grip.toggleAttribute("data-near", visible);
      // A dash straddles each corner: 1px paints a dot, 5px leaves a 2px gap.
      const dash = Math.max(1, Math.min(5, 6 * strength));
      grip.style.setProperty("--grip-dash", `${visible ? dash : 1}px`);
      return { x, y, extra };
    });

    // At rest the original border owns the entrance animation and crisp rules.
    frame.classList.toggle(styles.pulled, moving >= 0);
    if (!cell) {
      frame.style.removeProperty("--frame-shift");
      path.removeAttribute("d");
      return;
    }
    // Only one edge per axis moves, so the midpoint travels half as far.
    frame.style.setProperty(
      "--frame-shift",
      `${offset.x / 2}px ${offset.y / 2}px`,
    );
    const [tl, tr, bl, br] = points;
    const top = Math.min(-cell.height, tl.y - 0.5 - overhang);
    const bottom = Math.max(rect.height + cell.height, bl.y + 0.5 + overhang);
    path.setAttribute(
      "d",
      `M${-cell.width - tl.extra} ${tl.y}H${rect.width + cell.width + tr.extra}` +
        `M${-cell.width - bl.extra} ${bl.y}H${rect.width + cell.width + br.extra}` +
        `M${tl.x} ${top - tl.extra}V${bottom + bl.extra}` +
        `M${tr.x} ${top - tr.extra}V${bottom + br.extra}`,
    );
  }

  function schedule() {
    if (!pending) pending = requestAnimationFrame(draw);
  }

  function hold(index: number, id: number | null, start: Point) {
    spring?.stop();
    if (moving !== index) offset = { x: 0, y: 0 };
    moving = index;
    drag = { id, start: { x: start.x - offset.x, y: start.y - offset.y } };
    handles[index].grip.setAttribute("data-held", "");
    schedule();
  }

  function release() {
    if (!drag) return;
    if (pending) {
      cancelAnimationFrame(pending);
      draw();
    }
    const grip = handles[moving].grip;
    const { id } = drag;
    drag = null;
    grip.removeAttribute("data-held");
    if (id !== null && grip.hasPointerCapture(id))
      grip.releasePointerCapture(id);
    const from = offset;
    const finish = () => {
      moving = -1;
      schedule();
    };
    if (reduced || (!from.x && !from.y)) return finish();
    spring = animate(1, 0, {
      type: "spring",
      stiffness: 1200,
      damping: 34,
      onUpdate: (t) => {
        offset = { x: from.x * t, y: from.y * t };
        schedule();
      },
      onComplete: finish,
    });
  }

  function move(event: PointerEvent) {
    if (drag && event.pointerId !== drag.id) return;
    pointer =
      event.pointerType === "touch"
        ? null
        : { x: event.clientX, y: event.clientY };
    if (drag) {
      const x = event.clientX - drag.start.x;
      const y = event.clientY - drag.start.y;
      // Follow the pointer across the full padding on each axis. Resist only
      // inward pulls so the opposite edges cannot cross.
      const { left, top } = handles[moving];
      const limit = Math.min(44, overlay.clientHeight * 0.45);
      const resist = (delta: number) =>
        limit * Math.tanh((0.85 * delta) / limit);
      offset = {
        x: left === x > 0 ? resist(x) : x,
        y: top === y > 0 ? resist(y) : y,
      };
    }
    schedule();
  }

  const controller = new AbortController();
  const options = { signal: controller.signal };
  handles.forEach(({ grip, left, top }, i) => {
    grip.addEventListener(
      "pointerdown",
      (event) => {
        if (drag || event.button !== 0 || !event.isPrimary) return;
        event.preventDefault();
        grip.setPointerCapture(event.pointerId);
        hold(i, event.pointerId, { x: event.clientX, y: event.clientY });
      },
      options,
    );
    const endPointer = (event: PointerEvent) => {
      if (drag?.id === event.pointerId && moving === i) release();
    };
    grip.addEventListener("pointerup", endPointer, options);
    grip.addEventListener("pointercancel", endPointer, options);
    grip.addEventListener("lostpointercapture", endPointer, options);

    grip.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== " " && event.key !== "Enter") return;
        event.preventDefault();
        if (event.repeat || drag) return;
        hold(i, null, { x: 0, y: 0 });
        offset = { x: left ? -24 : 24, y: top ? -24 : 24 };
      },
      options,
    );
    const endKey = () => {
      if (drag?.id === null && moving === i) release();
    };
    grip.addEventListener("keyup", endKey, options);
    grip.addEventListener("blur", endKey, options);
  });

  function clear() {
    pointer = null;
    release();
    schedule();
  }

  window.addEventListener("pointermove", move, options);
  window.addEventListener("scroll", schedule, options);
  window.addEventListener("resize", schedule, options);
  window.addEventListener("blur", clear, options);
  document.documentElement.addEventListener("pointerleave", clear, options);
  return () => {
    controller.abort();
    if (drag) release();
    spring?.stop();
    cancelAnimationFrame(pending);
    pointer = null;
    moving = -1;
    draw();
  };
}

export function ElasticCorners({
  frameRef,
  reducedMotion,
}: {
  frameRef: RefObject<HTMLDivElement | null>;
  reducedMotion: boolean;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (frameRef.current && overlay.current) {
      return connectFrame(frameRef.current, overlay.current, reducedMotion);
    }
  }, [frameRef, reducedMotion]);

  return (
    <div ref={overlay} className="pointer-events-none absolute inset-0">
      <svg aria-hidden="true" className="absolute size-full overflow-visible">
        <path stroke="currentColor" fill="none" />
      </svg>
      {corners.map((corner) => (
        <button
          key={corner}
          type="button"
          aria-label={`Pull ${corner} corner`}
          data-grip={corner}
          className={styles.grip}
        >
          <svg width="8" height="8" aria-hidden="true">
            <rect
              x=".5"
              y=".5"
              width="7"
              height="7"
              fill="none"
              stroke="currentColor"
            />
          </svg>
        </button>
      ))}
    </div>
  );
}
