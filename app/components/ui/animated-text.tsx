"use client";

import { motion } from "framer-motion";

import { useReducedMotion } from "@/app/hooks/use-reduced-motion";

function getCharacterDelays(key: string, count: number): number[] {
  // Seed the jitter from the content so rerenders and hydration stay stable.
  let seed = 0;
  for (const character of key) {
    seed = (Math.imul(seed, 31) + character.charCodeAt(0)) | 0;
  }

  let elapsed = 0;
  return Array.from({ length: count }, () => {
    const delay = elapsed;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    elapsed += 0.02 + (seed / 0x100000000) * 0.01;
    return delay;
  });
}

/** Types raw text one character at a time while keeping its accessible name. */
export function AnimatedText({
  children,
  animationKey,
  animateOnMount = true,
  characterOffset = 0,
  className,
  speed = 1,
  "aria-hidden": ariaHidden,
}: {
  children: string | number;
  /** Change this to replay unchanged text. Defaults to the text itself. */
  animationKey?: string;
  /** Set false to show newly mounted characters immediately. */
  animateOnMount?: boolean;
  /** Continue a sequence split across multiple text wrappers, as in the header. */
  characterOffset?: number;
  className?: string;
  /** Positive playback multiplier: 2 is twice as fast, 0.5 is half speed. */
  speed?: number;
  "aria-hidden"?: boolean;
}) {
  const shouldReduceMotion = useReducedMotion();
  const text = String(children);
  const revealKey = animationKey ?? text;
  const speedMultiplier = Number.isFinite(speed) && speed > 0 ? speed : 1;
  const characters = Array.from(text);
  const characterDelays = getCharacterDelays(
    revealKey,
    characterOffset + characters.length,
  );

  return (
    <span aria-hidden={ariaHidden} className={className}>
      {!ariaHidden && <span className="sr-only">{text}</span>}
      {characters.map((character, index) => (
        <motion.span
          key={`${revealKey}-${text}-${index}`}
          aria-hidden
          data-animated-text-character
          className="motion-reduce:inline!"
          initial={animateOnMount ? { display: "none" } : false}
          animate={{ display: "inline" }}
          transition={{
            duration: 0,
            delay: shouldReduceMotion
              ? 0
              : characterDelays[characterOffset + index] / speedMultiplier,
          }}
        >
          {character}
        </motion.span>
      ))}
    </span>
  );
}
