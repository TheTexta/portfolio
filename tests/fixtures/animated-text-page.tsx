"use client";

import { type ReactNode, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

import { AnimatedText } from "@/app/components/ui/animated-text";

function CounterButton({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      data-count={count}
      onClick={() => setCount((value) => value + 1)}
    >
      {children}
    </button>
  );
}

export default function AnimatedTextFixture() {
  const [label, setLabel] = useState("project");
  const [replay, setReplay] = useState(0);
  return (
    <main>
      <button type="button" onClick={() => setLabel("photographs")}>
        Change text
      </button>
      <button
        type="button"
        data-testid="replay"
        onClick={() => setReplay((value) => value + 1)}
      >
        Replay
      </button>
      <section aria-label="Reusable reveal">
        <h1>
          <AnimatedText>{`Open ${label}`}</AnimatedText>
        </h1>
        <CounterButton>
          <AnimatedText animationKey={String(replay)}>Count</AnimatedText>
        </CounterButton>
        <a href="#destination">
          <AnimatedText>More</AnimatedText>
        </a>
        <AnimatedText>{42}</AnimatedText>
      </section>
      <section aria-label="Speed comparisons">
        {[0.5, 1, 1.5, 2].map((speed) => (
          <p key={speed} data-speed={speed}>
            <AnimatedText speed={speed} animationKey={String(replay)}>
              Adjustable animation
            </AnimatedText>
          </p>
        ))}
      </section>
      <AnimatePresence initial={false}>
        <motion.p key="visible" data-testid="initial-visible">
          <AnimatedText>Initially visible</AnimatedText>
        </motion.p>
      </AnimatePresence>
      <p id="destination">Destination</p>
    </main>
  );
}
