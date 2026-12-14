"use client";

import { useId, useState } from "react";
import { filmLayout } from "./demo-model";
import { optionStyle } from "./options";

export default function FilmPairDemo() {
  const id = useId();
  const [portrait, setPortrait] = useState(false);
  const a = 2.35;
  const b = portrait ? 9 / 16 : 16 / 9;
  const stack = filmLayout(a, b) === "stack";

  return (
    <figure className="my-10" data-anya-film-pair aria-describedby={id}>
      <div
        role="group"
        aria-label="Film selection"
        className="grid grid-cols-2 divide-x divide-ink border border-b-0 border-ink [@media(scripting:none)]:hidden"
      >
        {["Two landscapes", "Swap in a portrait"].map((label, i) => (
          <button
            key={label}
            type="button"
            className={optionStyle}
            aria-pressed={portrait === (i === 1)}
            onClick={() => setPortrait(i === 1)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="border border-ink p-[4%]">
        <div
          className={
            stack ? "grid justify-items-center gap-3" : "grid gap-[2.2%]"
          }
          style={{ gridTemplateColumns: stack ? undefined : `${a}fr ${b}fr` }}
        >
          {[a, b].map((ratio, i) => (
            <div
              key={i}
              data-film-frame
              className={`relative grid min-w-0 place-items-center outline-1 -outline-offset-1 outline-ink ${stack ? "w-[58%] sm:w-[35%]" : "w-full"}`}
              style={{ aspectRatio: ratio }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 size-full text-muted/60"
              >
                <path
                  d="M0 0L100 100M0 100L100 0"
                  stroke="currentColor"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <span className="relative bg-canvas px-2 text-sm tabular-nums">
                {i === 0 ? "2.35 ∶ 1" : portrait ? "9 ∶ 16" : "16 ∶ 9"}
              </span>
            </div>
          ))}
        </div>
        <div
          role="status"
          className="mt-4 text-center text-[0.8125rem] leading-snug"
        >
          {stack
            ? "The portrait stacks below."
            : "Both frames share one height."}
        </div>
      </div>
      <figcaption
        id={id}
        className="mt-3 text-[0.8125rem] leading-[1.6] text-muted"
      >
        How the second row responds to a new selection. These sample frames use
        the desktop layout rule.
      </figcaption>
    </figure>
  );
}
