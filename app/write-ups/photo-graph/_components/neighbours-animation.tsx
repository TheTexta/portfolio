"use client";

import Image from "next/image";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import AnimationPlayer from "@/app/components/ui/animation-player";
import type { AnimationFrame } from "@/lib/animation/timeline";
import {
  NEIGHBOUR_DURATION,
  NEIGHBOUR_STAGES,
  createNeighboursRenderer,
  interpolate,
  neighbourPhotoPoint,
  neighboursPoseAt,
  neighboursState,
  neighboursTransfer,
  type NeighboursExample,
  type NeighboursPose,
} from "./neighbours-model";
import type { NeighboursMath } from "./neighbours-math";
import type { ManimNeighboursScene } from "./manim-neighbours-scene";
import styles from "./neighbours-animation.module.css";

const titles = [
  "Start with the closest candidates",
  "Up to four, not necessarily four",
  "Turn the difference into a weight",
  "Either photograph can create the link",
  "At the cutoff, the weight is zero",
  "The same rules across the archive",
];
const explanations = [
  "Order the other 99 photographs by colour difference. These are Performance’s five closest candidates.",
  "Three candidates lie within the cutoff of 16. The fourth-nearest is already too far away.",
  "Harbour’s distance becomes the input. The new weight appears only after the input arrives.",
  "Reduce k to 2. Performance no longer selects Harbour, but Harbour still selects Performance. The link survives.",
  "A nomination at exact equality has zero weight, so it cannot become a link. Below that distance, the nomination disappears too.",
  "Restore k = 4 and the cutoff of 16. These are the frozen archive’s relationships, not a colour-space plot.",
];
type Formula = NeighboursMath["distance"];
function MathFormula({ value }: { value: Formula }) {
  return (
    <span
      className={styles.math}
      data-tex={value.tex}
      dangerouslySetInnerHTML={{ __html: value.html }}
    />
  );
}

export default function NeighboursAnimation({
  model,
  math,
}: {
  model: NeighboursExample;
  math: NeighboursMath;
}) {
  const root = useRef<HTMLDivElement>(null);
  const renderer = useRef<ReturnType<typeof createNeighboursRenderer> | null>(
    null,
  );
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const onFrame = useCallback(
    (frame: AnimationFrame) => renderer.current?.(frame),
    [],
  );
  useLayoutEffect(() => {
    const element = root.current!;
    const host = element.querySelector<HTMLElement>("[data-neighbour-native]")!;
    const plot = element.querySelector<HTMLElement>("[data-neighbour-plot]")!;
    const fallback = element.querySelector<SVGElement>(
      "[data-relationship-map]",
    )!;
    const panels = Array.from(
      element.querySelectorAll<HTMLElement>("[data-rule-panel]"),
    );
    const photos = Array.from(
      element.querySelectorAll<HTMLElement>("[data-rule-photo]"),
    );
    const values = Array.from(
      element.querySelectorAll<HTMLElement>("[data-rule-value]"),
    );
    const selected = element.querySelector<HTMLElement>(
      "[data-selection-label]",
    )!;
    const boundary = element.querySelector<HTMLElement>(
      "[data-boundary-status]",
    )!;
    const nominationCount = element.querySelector<HTMLElement>(
      "[data-nomination-count]",
    )!;
    const degreeCount = element.querySelector<HTMLElement>(
      "[data-degree-count]",
    )!;
    const abort = new AbortController();
    let native: ManimNeighboursScene | null = null;
    let disposed = false;
    let pose = neighboursPoseAt(NEIGHBOUR_DURATION);
    const completed = pose;
    const draw = (next: NeighboursPose) => {
      if (disposed || !element.isConnected) return;
      pose = next;
      const state = neighboursState(model, pose);
      element.dataset.pose = JSON.stringify(pose);
      element.dataset.rule = NEIGHBOUR_STAGES[state.phase].id;
      element.dataset.limit = String(state.limit);
      element.dataset.cutoff = String(state.cutoff);
      element.dataset.weight = String(state.weight);
      element.dataset.outgoing = String(state.outgoing);
      element.dataset.degree = String(state.degree);
      element.dataset.harbourLinked = String(state.linked);
      element.dataset.harbourNominated = String(state.nominated);
      panels.forEach((panel, i) => {
        panel.style.visibility = state.phase === i ? "visible" : "hidden";
        panel.setAttribute("aria-hidden", String(state.phase !== i));
      });
      fallback.style.opacity = native ? "0" : "1";
      fallback.setAttribute("aria-hidden", String(!!native));
      const scale = plot.clientWidth / 400;
      photos.forEach((photo, i) => {
        const index = i - 1;
        const point = neighbourPhotoPoint(model, pose, index);
        photo.style.transform = `translate(${point[0] * scale}px,${point[1] * scale}px) translate(-50%,-50%)`;
        photo.style.width = `${interpolate(index < 0 ? 60 : 40, 20, pose.graph) * scale}px`;
        photo.style.opacity = String(
          native
            ? index >= 3
              ? (1 - pose.merge) * (1 - pose.select * 0.8)
              : 1
            : 0,
        );
      });
      plot.style.setProperty(
        "--metadata-opacity",
        String((1 - pose.merge) * (1 - pose.graph)),
      );
      plot.style.setProperty(
        "--label-opacity",
        String(pose.merge * (1 - pose.graph)),
      );
      plot.style.setProperty("--query-label-opacity", String(1 - pose.graph));
      selected.style.opacity = String(pose.select * (1 - pose.merge));
      values[0].textContent = String(state.limit);
      values[1].textContent = state.cutoff.toFixed(3);
      values[2].textContent = state.weight.toFixed(4);
      boundary.textContent =
        state.cutoff === model.distance
          ? "Still nominated. No link: weight is exactly zero."
          : state.cutoff < model.distance
            ? "Beyond the cutoff. No nomination and no link."
            : "Inside the cutoff. The link still has positive weight.";
      const { carry, result } = neighboursTransfer(pose);
      values[2].style.opacity = String(state.phase >= 2 ? result : 0);
      values[2].setAttribute(
        "aria-hidden",
        String(state.phase < 2 || result === 0),
      );
      nominationCount.textContent = String(state.outgoing);
      degreeCount.textContent = String(state.degree);
      element.dataset.carry = String(carry);
      element.dataset.resultOpacity = String(result);
      native?.draw(pose);
    };
    renderer.current = createNeighboursRenderer(draw);
    const resize = () => {
      if (disposed || !element.isConnected) return;
      native?.resize();
      draw(pose);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    const theme = new MutationObserver(() => draw(pose));
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    // Wait until the article reaches this figure before allocating another GPU scene.
    const visibility = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      visibility.disconnect();
      setLoading(true);
      void import("./manim-neighbours-scene")
        .then(({ createManimNeighboursScene }) =>
          createManimNeighboursScene(element, model, abort.signal),
        )
        .then((scene) => {
          if (disposed) {
            scene.dispose();
            return;
          }
          native = scene;
          native.resize();
          native.draw({
            ...completed,
            graph: 0,
            boundary: 0,
            reverse: 0,
            merge: 0,
            weight: 0.8,
          });
          element.dataset.renderer = "manim-web";
          host.style.opacity = "1";
          resize();
          setLoading(false);
          setReady(true);
        })
        .catch((error: unknown) => {
          if (
            disposed ||
            (error instanceof DOMException && error.name === "AbortError")
          )
            return;
          native?.dispose();
          native = null;
          delete element.dataset.renderer;
          element.dataset.rendererError =
            error instanceof Error
              ? error.message
              : "Renderer initialization failed";
          host.style.opacity = "0";
          draw(completed);
          setLoading(false);
          setFailed(true);
        });
    });
    visibility.observe(element);
    void document.fonts.ready.then(resize);
    draw(pose);
    return () => {
      disposed = true;
      abort.abort();
      native?.dispose();
      renderer.current = null;
      observer.disconnect();
      visibility.disconnect();
      theme.disconnect();
    };
  }, [model]);

  return (
    <figure
      className={styles.figure}
      data-demo="rules"
      aria-label="From colour difference to graph link"
    >
      <AnimationPlayer
        label="Neighbour selection"
        stages={NEIGHBOUR_STAGES}
        onFrame={onFrame}
        ready={ready}
      >
        <div ref={root} className={styles.stage} data-neighbour-scene>
          <div
            className={styles.native}
            data-neighbour-native
            aria-hidden
            style={{ opacity: 0 }}
          />
          <div className={styles.plot} data-neighbour-plot>
            <svg
              viewBox="0 0 400 360"
              className={styles.fallback}
              data-relationship-map
              role="img"
              aria-label="100 photographs and 252 links. Fixed relationship layout, not colour-space coordinates."
            >
              {model.edges.map((edge) => {
                const a = model.nodes.find((node) => node.id === edge.source)!;
                const b = model.nodes.find((node) => node.id === edge.target)!;
                return (
                  <line
                    key={`${edge.source}:${edge.target}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="currentColor"
                    opacity={0.08 + edge.weight * 0.5}
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                    data-edge-source={edge.source}
                    data-edge-target={edge.target}
                    data-edge-weight={edge.weight}
                  />
                );
              })}
              {model.nodes.map((node) => (
                <rect
                  key={node.id}
                  x={node.x - 1.5}
                  y={node.y - 1.5}
                  width="3"
                  height="3"
                  fill="currentColor"
                  data-node-id={node.id}
                />
              ))}
            </svg>
            {[model.query, ...model.rows].map((photo, i) => (
              <div
                key={photo.id}
                className={styles.photo}
                data-rule-photo={photo.id}
                style={{ opacity: 0 }}
              >
                <Image
                  src={photo.src}
                  width={photo.width}
                  height={photo.height}
                  alt={photo.alt}
                  unoptimized
                />
                {i === 0 ? (
                  <span className={styles.queryLabel}>Performance</span>
                ) : (
                  <>
                    <span className={styles.metadata}>
                      <span>
                        {model.rows[i - 1].rank}. {photo.label}
                      </span>
                      <span data-rule-distance={photo.id}>
                        {model.rows[i - 1].distance.toFixed(3)}
                      </span>
                    </span>
                    <span className={styles.photoLabel}>
                      {photo.id === "27" ? "Harbour" : photo.label}
                    </span>
                  </>
                )}
              </div>
            ))}
            <div
              className={styles.selection}
              data-selection-label
              style={{ opacity: 0 }}
            >
              <MathFormula value={math.bracket} />; three qualify
            </div>
          </div>
          <div className={styles.explanation}>
            {math.panels.map((formulas, i) => (
              <div
                key={i}
                className={styles.panel}
                data-rule-panel={i}
                style={{ visibility: i === 5 ? "visible" : "hidden" }}
                aria-hidden={i !== 5}
              >
                <div className={styles.title}>{titles[i]}</div>
                <p>{explanations[i]}</p>
                <div className={styles.formulas}>
                  {formulas.map((formula, j) => (
                    <MathFormula key={j} value={formula} />
                  ))}
                </div>
                {i === 2 ? (
                  <div className={styles.substitution}>
                    <div>
                      <MathFormula value={math.distanceLabel} />
                      <span className={styles.numericSlot} data-weight-input>
                        <MathFormula value={math.distance} />
                      </span>
                    </div>
                    <div>
                      <MathFormula value={math.weightLabel} />
                      <span className={styles.numericSlot} data-weight-output>
                        <MathFormula value={math.weight} />
                      </span>
                    </div>
                  </div>
                ) : null}
                {i === 4 ? (
                  <p data-boundary-status>
                    Beyond the cutoff. No nomination and no link.
                  </p>
                ) : null}
                {i === 3 ? (
                  <div className={styles.formulas}>
                    <span>
                      <MathFormula value={math.nominations} />
                      <output data-nomination-count>3</output>
                    </span>
                    <span>
                      <MathFormula value={math.degree} />
                      <output data-degree-count>3</output>
                    </span>
                  </div>
                ) : null}
                {i === 5 ? (
                  <p>
                    <span data-edge-count>{model.edges.length}</span> undirected
                    links. Image positions express relationships, not measured
                    colour differences.
                  </p>
                ) : null}
              </div>
            ))}
          </div>
          <dl className={styles.readout}>
            <div>
              <dt>
                <MathFormula value={math.limit} />
              </dt>
              <dd data-rule-value>4</dd>
            </div>
            <div>
              <dt>
                <MathFormula value={math.cutoff} />
              </dt>
              <dd data-rule-value>16.000</dd>
            </div>
            <div>
              <dt>
                <MathFormula value={math.weightLabel} />
              </dt>
              <dd data-rule-value>{model.weight.toFixed(4)}</dd>
            </div>
          </dl>
        </div>
      </AnimationPlayer>
      {failed ? (
        <p role="status" className={styles.caption}>
          The mathematical renderer could not start. The recorded graph and
          explanation remain available.
        </p>
      ) : loading ? (
        <p role="status" className={styles.caption}>
          Preparing the mathematical animation…
        </p>
      ) : null}
      <details className={styles.caption}>
        <summary>Read the selection rules</summary>
        <ol>
          <li>Rank the 99 other photographs by CIEDE2000 difference.</li>
          <li>
            At k = 4 and cutoff 16, Performance nominates Photograph 75,
            Photograph 24 and Harbour. Only three qualify.
          </li>
          <li>
            Harbour’s difference is {model.distance.toFixed(3)}; its link weight
            is {model.weight.toFixed(4)}.
          </li>
          <li>
            At k = 2, Performance nominates two photographs but has three links:
            Harbour still selects Performance.
          </li>
          <li>
            At exact cutoff equality, the nomination has weight zero and no
            graph link. At cutoff 15.4, Harbour is no longer nominated.
          </li>
          <li>
            Default rules produce 100 photographs and 252 undirected links in
            this frozen extraction.
          </li>
        </ol>
      </details>
    </figure>
  );
}
