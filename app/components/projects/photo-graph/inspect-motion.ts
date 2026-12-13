import {
  cancelFrame,
  frame,
  spring,
  type FrameData,
  type MotionValue,
} from "framer-motion";
import {
  pinchSpan,
  wheelPixels,
  type InspectMotion,
  type ZoomGesture,
} from "./inspect-view";

export const origin: InspectMotion = {
  zoom: 0,
  centre: 0,
  bar: 0,
  dx: 0,
  dy: 0,
};
const fitted: InspectMotion = { ...origin, zoom: 1, centre: 1, bar: 1 };
const axes = ["zoom", "centre", "bar", "dx", "dy"] as const;
const follow = { stiffness: 4900, damping: 140 };
const open = { stiffness: 395, damping: 32 };
const close = { stiffness: 620, damping: 48 };
const attraction = 0.24;

export function bindInspectMotion(
  pane: HTMLElement,
  gesture: ZoomGesture | undefined,
  reducedMotion: boolean,
  motion: MotionValue<InspectMotion>,
  onClose: () => void,
) {
  motion.set(origin);
  const velocity = { ...origin };
  let elapsed = 0;
  let springs: ReturnType<typeof spring>[] = [];
  let goal = origin;
  let tracking = false;
  let inward = true;
  let pullingBack = false;
  let release: number;
  let span = gesture?.span;
  let midpoint = gesture && span ? { x: gesture.x, y: gesture.y } : null;

  // Sample all channels at the same instant and repaint the graph just once.
  // Retain the spring's actual velocity, even for sub-frame input bursts.
  function tick({ delta }: FrameData) {
    elapsed += delta;
    const current = { ...goal };
    let settled = true;
    for (const [index, axis] of axes.entries()) {
      const channel = springs[index];
      const { value, done } = channel.next(elapsed);
      current[axis] = value;
      velocity[axis] = done ? 0 : (channel.velocity?.(elapsed) ?? 0);
      if (!done) settled = false;
    }
    if (settled && goal === fitted) pullingBack = false;
    motion.set(current);
    if (!settled) frame.update(tick);
    else if (goal === origin) onClose();
  }

  function move(next: InspectMotion, physics: typeof follow) {
    goal = next;
    if (reducedMotion) {
      if (next === fitted) pullingBack = false;
      motion.set(next);
      if (next === origin) onClose();
      return;
    }
    elapsed = 0;
    const current = motion.get();
    springs = axes.map((axis) => {
      const pixels = axis === "dx" || axis === "dy";
      // Cap large discrete wheel impulses when the softer spring takes over.
      const limit = pixels ? 1800 : physics === follow ? 25 : 6;
      return spring({
        keyframes: [current[axis], next[axis]],
        ...physics,
        velocity: Math.max(-limit, Math.min(limit, velocity[axis])),
        restDelta: pixels ? 0.2 : 0.0004,
        restSpeed: pixels ? 4 : 0.01,
      });
    });
    frame.update(tick);
  }

  function settle() {
    window.clearTimeout(release);
    tracking = false;
    move(inward ? fitted : origin, inward ? open : close);
  }
  function waitForRelease() {
    window.clearTimeout(release);
    release = window.setTimeout(settle, 60);
  }
  function drag(amount: number, dx = 0, dy = 0) {
    // A new grab starts at the rendered position, not the old destination.
    // Accumulate successive deltas against the goal even between frames.
    const nextInward = amount === 0 ? inward : amount > 0;
    if (!tracking || inward !== nextInward) {
      goal = motion.get();
      // Only a gesture leaving a centred photo takes over the camera.
      // A reversal before centring still retraces the unfinished approach.
      if (amount < 0 && goal.centre >= 0.999 && goal.zoom >= 0.999)
        pullingBack = true;
    }
    tracking = true;
    inward = nextInward;
    const remaining = Math.exp(-Math.abs(amount));
    const zoom = inward
      ? 1 - (1 - goal.zoom) * remaining
      : goal.zoom * remaining;
    const centre = inward
      ? goal.centre +
        (1 - goal.centre) * attraction * (zoom ** 2 - goal.zoom ** 2)
      : goal.centre * remaining;
    move(
      {
        zoom,
        centre,
        bar: inward ? 1 - (1 - goal.bar) * remaining : goal.bar * remaining,
        dx: (goal.dx + dx) * remaining,
        dy: (goal.dy + dy) * remaining,
      },
      follow,
    );
  }

  let last = 0;
  let slowing = 0;
  function wheel(event: WheelEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (
      span ||
      !event.deltaY ||
      Math.abs(event.deltaX) > Math.abs(event.deltaY)
    )
      return;
    const delta = -wheelPixels(event);
    const speed = Math.abs(delta);
    // Let go early on the inertial tail. A reversal always takes priority.
    const reversed = inward ? delta < 0 : delta > 0;
    if (reversed || speed > last * 1.15) slowing = 0;
    else if (speed < last) slowing++;
    last = speed;
    if (slowing >= 3) {
      if (tracking) settle();
      return;
    }
    drag(delta * 0.003);
    waitForRelease();
  }
  function touch(event: TouchEvent) {
    const touches = event.touches;
    if (touches.length !== 2 || event.type === "touchcancel") {
      if (span) settle();
      span = undefined;
      midpoint = null;
      return;
    }
    const bounds = pane.getBoundingClientRect();
    const x = (touches[0].clientX + touches[1].clientX) / 2 - bounds.left;
    const y = (touches[0].clientY + touches[1].clientY) / 2 - bounds.top;
    const next = Math.max(1, pinchSpan(touches));
    if (!span || !midpoint || event.type === "touchstart") {
      window.clearTimeout(release);
      tracking = false;
      drag(0);
    } else {
      event.preventDefault();
      event.stopPropagation();
      // Ignore finger jitter without losing a slow deliberate pinch.
      if (
        Math.abs(next - span) < 2 &&
        Math.hypot(x - midpoint.x, y - midpoint.y) < 2
      )
        return;
      drag(Math.log(next / span) * 1.6, x - midpoint.x, y - midpoint.y);
    }
    span = next;
    midpoint = { x, y };
  }

  if (gesture) {
    tracking = true;
    const zoom = gesture.pull;
    move({ ...origin, zoom, centre: attraction * zoom ** 2, bar: 1 }, follow);
    if (!span) waitForRelease();
  } else {
    move(fitted, open);
  }
  // The original canvas can retain the input stream after showModal().
  // Listen on its common ancestor with the dialog, never on adjacent panes.
  const options = { capture: true, passive: false };
  const events = [
    "touchstart",
    "touchmove",
    "touchend",
    "touchcancel",
  ] as const;
  pane.addEventListener("wheel", wheel, options);
  for (const type of events) pane.addEventListener(type, touch, options);
  return {
    get pullingBack() {
      return pullingBack;
    },
    close() {
      inward = false;
      settle();
    },
    destroy() {
      window.clearTimeout(release);
      pane.removeEventListener("wheel", wheel, true);
      for (const type of events) pane.removeEventListener(type, touch, true);
      cancelFrame(tick);
    },
  };
}
