export const GRAIN_STRENGTH = 0.16;
export const PULSE_EXPAND_SECONDS = 0.2;
export const PULSE_WOBBLE_SECONDS = 0.04;
export const PULSE_RETURN_SECONDS = 1.7;
export const PULSE_DURATION_SECONDS =
  PULSE_EXPAND_SECONDS + PULSE_WOBBLE_SECONDS + PULSE_RETURN_SECONDS;

const EXPANDED_SCALE = 2.4;

/** Ease from soft to firm, briefly flex the edge, then soften it over the return. */
export function pulseHardness(
  seconds: number,
  from = 0,
  reducedMotion = false,
) {
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  if (reducedMotion) return seconds < PULSE_RETURN_SECONDS ? 1 : 0;
  if (seconds >= PULSE_DURATION_SECONDS) return 0;
  if (seconds < PULSE_EXPAND_SECONDS) {
    const progress = seconds / PULSE_EXPAND_SECONDS;
    const easeOut = 1 - (1 - progress) ** 3;
    return from + (1 - from) * easeOut;
  }
  const settling = seconds - PULSE_EXPAND_SECONDS;
  if (settling < PULSE_WOBBLE_SECONDS)
    return (
      1 - 0.06 * Math.sin((settling / PULSE_WOBBLE_SECONDS) * Math.PI) ** 2
    );
  const progress = (settling - PULSE_WOBBLE_SECONDS) / PULSE_RETURN_SECONDS;
  return 1 - progress ** 2;
}

/** Expansion, brief settling wobble and slow return have independent timings. */
export function revealPulse(seconds: number, from = 1, reducedMotion = false) {
  if (!Number.isFinite(seconds) || seconds < 0) return 1;
  // Keep the comparison available without spatial animation or a bouncing edge.
  if (reducedMotion) return seconds < PULSE_RETURN_SECONDS ? EXPANDED_SCALE : 1;
  if (seconds >= PULSE_DURATION_SECONDS) return 1;
  if (seconds < PULSE_EXPAND_SECONDS) {
    const progress = seconds / PULSE_EXPAND_SECONDS;
    return from + (EXPANDED_SCALE - from) * (1 - (1 - progress) ** 3);
  }
  const settling = seconds - PULSE_EXPAND_SECONDS;
  if (settling < PULSE_WOBBLE_SECONDS) {
    const progress = settling / PULSE_WOBBLE_SECONDS;
    const wobble =
      0.2 *
      Math.sin(2 * Math.PI * progress) *
      Math.sin(Math.PI * progress) *
      (1 - progress);
    return EXPANDED_SCALE + wobble;
  }
  const progress = (settling - PULSE_WOBBLE_SECONDS) / PULSE_RETURN_SECONDS;
  return EXPANDED_SCALE + (1 - EXPANDED_SCALE) * progress ** 2;
}

export type RevealPoint = { x: number; y: number };

/** A slow, non-circular path, inset so the idle clearing stays inside the image. */
export function idleReveal(seconds: number): RevealPoint {
  return {
    x: 0.5 + 0.25 * Math.sin(seconds * 0.43) + 0.07 * Math.sin(seconds * 0.91),
    y: 0.5 + 0.22 * Math.cos(seconds * 0.37) + 0.06 * Math.sin(seconds * 0.73),
  };
}

export function revealGeometry(
  width: number,
  height: number,
  point: RevealPoint,
) {
  return {
    x: point.x * width,
    y: point.y * height,
    radius: Math.min(64, height * 0.24, width * 0.24),
  };
}

export function followReveal(
  current: RevealPoint,
  target: RevealPoint,
  delta: number,
): RevealPoint {
  const amount = 1 - Math.exp(-12 * Math.max(0, delta));
  return {
    x: current.x + (target.x - current.x) * amount,
    y: current.y + (target.y - current.y) * amount,
  };
}
