"use client";

import Image from "next/image";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import AnimationPlayer from "@/app/components/ui/animation-player";
import type { AnimationFrame } from "@/lib/animation/timeline";
import {
  CLUSTER_STAGES,
  VECTOR_STAGES,
  contactSheetPosition,
  createWorkedRenderer,
  equationTransfer,
  interpolatePosition,
  mix,
  phaseIndex,
  phaseProgress,
  type SamplePixel,
  type MathematicalExample,
  type WeightedColour,
} from "@/lib/elliot-mairet/mathematical-model";
import type { Formula, MathematicalStep } from "./demonstration-math";
import type { ElliotScene } from "./manim-elliot-scenes";
import styles from "./colour-demonstrations.module.css";

type PaletteRecording = {
  photograph: { asset: string; width: number; height: number; pageUrl: string };
  palette: WeightedColour[];
  tiles: { x: number; y: number; hex: string; group: number }[];
};
export type DemoProps = {
  kind: "vectors" | "clustering";
  example: MathematicalExample;
  recording: PaletteRecording;
  math: MathematicalStep[];
  arrow: Formula;
  pixelFocus?: SamplePixel;
};
function MathFormula({
  value,
  className,
}: {
  value: Formula;
  className?: string;
}) {
  return (
    <span
      className={className}
      data-tex={value.tex}
      dangerouslySetInnerHTML={{ __html: value.html }}
    />
  );
}

export default function MathematicalDemo({
  kind,
  example,
  recording,
  math,
  arrow,
  pixelFocus,
}: DemoProps) {
  const root = useRef<HTMLDivElement>(null);
  const renderer = useRef<ReturnType<typeof createWorkedRenderer> | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const stages = kind === "vectors" ? VECTOR_STAGES : CLUSTER_STAGES;
  const label =
    kind === "vectors" ? "Five colour vectors" : "Colour neighbourhoods";
  const onFrame = useCallback(
    (frame: AnimationFrame) => renderer.current?.(frame),
    [],
  );
  const last = math.length - 1;

  useLayoutEffect(() => {
    const element = root.current!;
    const plot = element.querySelector<HTMLElement>("[data-elliot-plot]")!;
    const fallback = element.querySelector<SVGElement>(
      "[data-vector-fallback]",
    );
    const track = element.querySelector<HTMLElement>(
      "[data-calculation-track]",
    )!;
    const area = element.querySelector<HTMLElement>("[data-calculation]")!;
    const carry = element.querySelector<HTMLElement>("[data-math-carry]")!;
    const rows = Array.from(
      element.querySelectorAll<HTMLElement>("[data-math-step]"),
    );
    const inputs = rows.map((row) =>
      row.querySelector<HTMLElement>("[data-math-input]")!,
    );
    const outputs = rows.map((row) =>
      row.querySelector<HTMLElement>("[data-math-output]")!,
    );
    const titles = Array.from(
      element.querySelectorAll<HTMLElement>("[data-demo-title]"),
    );
    const explanations = Array.from(
      element.querySelectorAll<HTMLElement>("[data-demo-explanation]"),
    );
    const photos = Array.from(plot.querySelectorAll<HTMLImageElement>("img"));
    const photoLabels = Array.from(
      plot.querySelectorAll<HTMLElement>("[data-photo-label]"),
    );
    const palette = plot.querySelector<HTMLElement>("[data-vector-palette]");
    const candidates = plot.querySelector<HTMLElement>(
      "[data-candidate-strip]",
    );
    const pixelIntro = Array.from(
      plot.querySelectorAll<HTMLElement | SVGSVGElement>("[data-pixel-intro]"),
    );
    const pixelConnector = plot.querySelector<SVGSVGElement>(
      "[data-pixel-connector]",
    );
    const sourcePixel = plot.querySelector<HTMLElement>("[data-source-pixel]");
    const pixelChip = plot.querySelector<HTMLElement>("[data-pixel-chip]");
    const abort = new AbortController();
    let native: ElliotScene | null = null;
    let disposed = false;
    let restoring = false;
    let pose = stages.length;
    let time = 0;
    let slots: { top: number; input: DOMRect; output: DOMRect }[] = [];
    const fail = (error: unknown) => {
      if (disposed) return;
      native?.dispose();
      native = null;
      delete element.dataset.renderer;
      element.dataset.rendererError =
        error instanceof Error ? error.message : "Renderer unavailable";
      restoring = true;
      draw(stages.length, 0);
      restoring = false;
      setReady(false);
      setFailed(true);
    };
    const draw = (next: number, nextTime: number) => {
      if (disposed || !element.isConnected) return;
      pose = next;
      time = nextTime;
      if (!native && !restoring) return; // Keep the complete server-rendered evidence while loading.
      const phase = phaseIndex(pose, stages.length);
      const transfer = equationTransfer(pose);
      element.dataset.phase = stages[phase].id;
      element.dataset.pose = String(pose);
      element.dataset.carry = String(transfer.carry);
      element.dataset.resultOpacity = String(transfer.result);
      titles.forEach((node, i) => {
        node.hidden = i !== phase;
      });
      explanations.forEach((node, i) => {
        node.hidden = i !== phase;
      });
      if (fallback) fallback.style.opacity = native ? "0" : "1";
      if (kind === "vectors") {
        const sample = phaseProgress(pose, 0);
        const gathering = phaseProgress(pose, 1);
        // Retire the source-sized layers before the photograph contracts.
        const retirePixels = Math.min(1, gathering / 0.25);
        const revealCandidates = Math.max(0, (gathering - 0.25) / 0.75);
        const space = phaseProgress(pose, 2);
        const selection = phaseProgress(pose, 3);
        const image = photos[0];
        image.style.left = `${mix(mix(6, 14, revealCandidates), 4, space)}%`;
        image.style.top = `${mix(5, 73, space)}%`;
        image.style.width = `${mix(mix(88, 72, revealCandidates), 18, space)}%`;
        pixelIntro.forEach((node) => {
          node.style.opacity = String(sample * (1 - retirePixels));
          node.style.visibility =
            sample > 0 && retirePixels < 1 ? "visible" : "hidden";
          node.setAttribute(
            "aria-hidden",
            String(sample === 0 || retirePixels === 1),
          );
        });
        if (palette) {
          palette.style.visibility = selection > 0 ? "visible" : "hidden";
          palette.setAttribute("aria-hidden", String(selection === 0));
          Array.from(palette.children).forEach((node, i) => {
            const reveal = Math.min(
              1,
              Math.max(0, selection * recording.palette.length - i),
            );
            (node as HTMLElement).style.opacity = String(reveal);
            node.setAttribute("aria-hidden", String(reveal === 0));
          });
        }
        if (candidates) {
          candidates.style.opacity = String(revealCandidates * (1 - space));
          candidates.style.visibility =
            revealCandidates > 0 && space < 1 ? "visible" : "hidden";
          candidates.setAttribute(
            "aria-hidden",
            String(revealCandidates === 0 || space === 1),
          );
        }
      } else {
        const placement = phaseProgress(pose, 4);
        const comparisons = phaseProgress(pose, 1);
        const grouping = phaseProgress(pose, 2);
        photos.forEach((image, i) => {
          const photo = example.clustering.photos[i];
          const initial = contactSheetPosition(photo, i);
          const position = interpolatePosition(
            initial,
            example.clustering.positions[i],
            placement,
          );
          const selected =
            i === example.clustering.seed || i === example.clustering.accepted;
          image.style.left = `${position.x / 4}%`;
          image.style.top = `${position.y / 3.7}%`;
          image.style.width = `${position.width / 4}%`;
          image.style.opacity = String(
            selected ? 1 : mix(1, mix(0.25, 1, grouping), comparisons),
          );
          const tag = photoLabels[i];
          tag.style.left = `${position.x / 4}%`;
          tag.style.top = `${position.y / 3.7}%`;
          tag.style.opacity = "1";
        });
      }
      if (slots.length) {
        const previous = Math.max(0, phase - 1);
        const shift = mix(
          slots[previous].top,
          slots[phase].top,
          phaseProgress(pose, phase),
        );
        // Retain the preceding line above the current calculation.
        const offset = Math.max(0, shift - slots[1].top);
        track.style.transform = `translateY(${-offset}px)`;
        rows.forEach((row, i) => {
          row.style.visibility = i <= phase ? "visible" : "hidden";
          inputs[i].style.visibility =
            i > phase ||
            (i === phase &&
              math[i].carryFrom !== undefined &&
              transfer.carry < 1)
              ? "hidden"
              : "visible";
          outputs[i].style.opacity = String(
            i < phase ? 1 : i === phase ? transfer.result : 0,
          );
        });
        const from = math[phase].carryFrom;
        const moving = from !== undefined && transfer.carry < 1;
        carry.style.visibility = moving ? "visible" : "hidden";
        if (moving) {
          if (carry.dataset.tex !== math[from].output.tex) {
            carry.innerHTML = math[from].output.html;
            carry.dataset.tex = math[from].output.tex;
          }
          const start = slots[from].output;
          const end = slots[phase].input;
          carry.style.transform = `translate(${mix(start.x, end.x, transfer.carry)}px,${mix(start.y, end.y, transfer.carry) - offset}px)`;
        }
      }
      try {
        native?.draw(pose, time);
      } catch (error) {
        fail(error);
      }
    };
    renderer.current = createWorkedRenderer(stages, draw);
    const resize = () => {
      if (disposed || !element.isConnected) return;
      track.style.transform = "none";
      const bounds = area.getBoundingClientRect();
      const relative = (node: HTMLElement) => {
        const rect = node.getBoundingClientRect();
        return new DOMRect(
          rect.left - bounds.left,
          rect.top - bounds.top,
          rect.width,
          rect.height,
        );
      };
      slots = rows.map((row, i) => ({
        top: row.getBoundingClientRect().top - bounds.top,
        input: relative(inputs[i]),
        output: relative(outputs[i]),
      }));
      if (pixelConnector && sourcePixel && pixelChip) {
        const plotBounds = plot.getBoundingClientRect();
        const source = sourcePixel.getBoundingClientRect();
        const photo = sourcePixel.parentElement!.getBoundingClientRect();
        const chip = pixelChip.getBoundingClientRect();
        const outsideX = photo.right - plotBounds.left + 8;
        const belowY =
          Math.min(photo.bottom + 12, chip.top - 8) - plotBounds.top;
        const chipX = chip.left + chip.width / 2 - plotBounds.left;
        const chipY = chip.top + chip.height / 2 - plotBounds.top;
        const path = `M ${source.right - plotBounds.left} ${source.top + source.height / 2 - plotBounds.top} H ${outsideX} V ${belowY} H ${chipX} V ${chipY}`;
        pixelConnector.setAttribute(
          "viewBox",
          `0 0 ${plotBounds.width} ${plotBounds.height}`,
        );
        pixelConnector
          .querySelectorAll("path")
          .forEach((line) => line.setAttribute("d", path));
      }
      native?.resize();
      draw(pose, time);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    const theme = new MutationObserver(() => draw(pose, time));
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        near.disconnect();
        void (async () => {
          try {
            const [module] = await Promise.all([
              import("./manim-elliot-scenes"),
              Promise.all(photos.map((image) => image.decode())),
            ]);
            if (disposed) return;
            native = await module.createElliotScene(
              plot,
              kind,
              example,
              recording,
              abort.signal,
            );
            if (disposed) {
              native.dispose();
              return;
            }
            element.dataset.renderer = "manim-web";
            // Warm candidate and assignment materials before the shared clock starts.
            // Cold shader compilation must not consume the short carry/selection poses.
            native.resize();
            native.draw(kind === "vectors" ? 3 : 1, 0);
            native.draw(kind === "vectors" ? 4.5 : 5, 0);
            resize();
            setReady(true);
            await document.fonts.ready;
            if (!disposed) resize();
          } catch (error) {
            fail(error);
          }
        })();
      },
      { rootMargin: "400px" },
    );
    near.observe(element);
    const contextLost = (event: Event) => {
      event.preventDefault();
      fail(new Error("The graphics context was lost"));
    };
    plot.addEventListener("webglcontextlost", contextLost, true);
    resize();
    return () => {
      disposed = true;
      renderer.current = null;
      abort.abort();
      native?.dispose();
      near.disconnect();
      observer.disconnect();
      theme.disconnect();
      plot.removeEventListener("webglcontextlost", contextLost, true);
    };
  }, [example, kind, math, recording, stages]);

  return (
    <figure
      className={styles.figure}
      aria-label={
        kind === "vectors"
          ? "From photograph to five colour vectors"
          : "From palettes to colour neighbourhoods"
      }
    >
      <AnimationPlayer
        label={label}
        stages={stages}
        onFrame={onFrame}
        ready={ready}
      >
        <div
          ref={root}
          className={styles.scene}
          data-elliot-demo={kind}
          data-phase={stages[last].id}
        >
          <div className={styles.plot} data-elliot-plot>
            <div className={styles.native} data-elliot-native aria-hidden />
            {kind === "vectors" ? (
              <>
                <svg
                  className={styles.fallback}
                  viewBox="0 0 400 370"
                  data-vector-fallback
                  aria-hidden
                >
                  <g fill="none" stroke="currentColor" strokeWidth="1">
                    <path d="M170 270H345M170 270L58 192M170 270V35" />
                    {recording.palette.map((colour) => {
                      const [l, a, b] = colour.oklab;
                      const x = 170 + a * 350 - b * 250;
                      const y = 270 - l * 235 - b * 100;
                      return <path key={colour.hex} d={`M170 270L${x} ${y}`} />;
                    })}
                  </g>
                  <g fill="currentColor" fontSize="13">
                    <text x="350" y="274">
                      a
                    </text>
                    <text x="45" y="191">
                      b
                    </text>
                    <text x="164" y="26">
                      L
                    </text>
                  </g>
                  {recording.palette.map((colour) => (
                    <rect
                      key={colour.hex}
                      x={167 + colour.oklab[1] * 350 - colour.oklab[2] * 250}
                      y={267 - colour.oklab[0] * 235 - colour.oklab[2] * 100}
                      width="6"
                      height="6"
                      fill={colour.hex}
                    />
                  ))}
                </svg>
                <Image
                  className={styles.photo}
                  src={recording.photograph.asset}
                  width={recording.photograph.width}
                  height={recording.photograph.height}
                  alt="Golden leaves and dark branches against blue sky, photographed by Elliot Mairet."
                  unoptimized
                  style={{ left: "4%", top: "73%", width: "18%" }}
                />
                {pixelFocus ? (
                  <>
                    <svg
                      className={styles.pixelConnector}
                      data-pixel-intro
                      data-pixel-connector
                      style={{ opacity: 0, visibility: "hidden" }}
                      aria-hidden
                    >
                      <path className={styles.pixelLeaderBacking} />
                      <path className={styles.pixelLeader} />
                    </svg>
                    <div
                      className={styles.pixelSource}
                      data-pixel-intro
                      style={{ opacity: 0, visibility: "hidden" }}
                      aria-hidden
                    >
                      <span
                        className={styles.sourcePixel}
                        data-source-pixel
                        style={{
                          left: `${((pixelFocus.x + 0.5) / pixelFocus.width) * 100}%`,
                          top: `${((pixelFocus.y + 0.5) / pixelFocus.height) * 100}%`,
                        }}
                      />
                    </div>
                    <div
                      className={styles.pixelReadout}
                      data-pixel-intro
                      data-focus-hex={pixelFocus.hex}
                      style={{ opacity: 0, visibility: "hidden" }}
                      aria-hidden
                    >
                      <span
                        className={styles.pixelChip}
                        data-pixel-chip
                        style={{ background: pixelFocus.hex }}
                        aria-hidden
                      />
                      <div>
                        One pixel, enlarged
                        <br />
                        <MathFormula value={math[0].output} />
                      </div>
                    </div>
                  </>
                ) : null}
                <div
                  className={styles.candidateStrip}
                  data-candidate-strip
                  style={{ opacity: 0, visibility: "hidden" }}
                  aria-hidden
                >
                  <div className={styles.candidateLabel}>
                    {example.extraction.candidates.length} candidate colours
                    <br />
                    <span>Not the final palette.</span>
                  </div>
                  <div className={styles.candidateGrid}>
                    {example.extraction.candidates.map((colour) => (
                      <span
                        key={colour.hex}
                        data-candidate-hex={colour.hex}
                        data-highlighted={colour.hex === pixelFocus?.hex}
                        style={{ background: colour.hex }}
                      />
                    ))}
                  </div>
                </div>
                <div
                  className={styles.palette}
                  data-vector-palette
                  aria-label="Five swatches in selection order"
                >
                  {recording.palette.map((colour) => (
                    <span
                      className={styles.swatch}
                      key={colour.hex}
                      style={{ background: colour.hex }}
                    >
                      <span className="sr-only">{colour.hex}</span>
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <>
                {example.clustering.photos.map((photo, i) => {
                  const position = example.clustering.positions[i];
                  return (
                    <Image
                      key={photo.filename}
                      className={styles.photo}
                      src={photo.src}
                      alt={`${String.fromCharCode(65 + i)}. ${photo.alt}`}
                      width={photo.width}
                      height={photo.height}
                      unoptimized
                      style={{
                        left: `${position.x / 4}%`,
                        top: `${position.y / 3.7}%`,
                        width: `${position.width / 4}%`,
                      }}
                    />
                  );
                })}
                <div className={styles.labels} aria-hidden>
                  {example.clustering.photos.map((photo, i) => {
                    const position = example.clustering.positions[i];
                    return (
                      <span
                        key={photo.filename}
                        className={styles.photoLabel}
                        data-photo-label
                        style={{
                          left: `${position.x / 4}%`,
                          top: `${position.y / 3.7}%`,
                        }}
                      >
                        {String.fromCharCode(65 + i)}
                      </span>
                    );
                  })}
                </div>
              </>
            )}
          </div>
          <div className={styles.readout}>
            {math.map((value, i) => (
              <div
                className={styles.title}
                data-demo-title
                key={value.title}
                hidden={i !== last}
              >
                {value.title}
              </div>
            ))}
            {math.map((value, i) => (
              <div
                className={styles.explanation}
                data-demo-explanation
                key={value.title}
                hidden={i !== last}
              >
                {value.description}
              </div>
            ))}
            <div className={styles.calculation} data-calculation>
              <div
                data-calculation-track
                style={{
                  transform: `translateY(calc(var(--equation-height) * -${last - 1}))`,
                }}
              >
                {math.map((value, i) => (
                  <div
                    className={styles.equation}
                    key={value.title}
                    data-math-step
                    style={{ visibility: i < last - 1 ? "hidden" : "visible" }}
                  >
                    {value.formula.map((formula) => (
                      <MathFormula
                        className={styles.formula}
                        value={formula}
                        key={formula.tex}
                      />
                    ))}
                    <div className={styles.substitution}>
                      <span className={styles.input} data-math-input>
                        <MathFormula value={value.input} />
                      </span>
                      {value.carryFrom !== undefined ? (
                        <MathFormula value={arrow} />
                      ) : null}
                      <span className={styles.output} data-math-output>
                        <MathFormula value={value.output} />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className={styles.carry} data-math-carry aria-hidden />
            </div>
          </div>
        </div>
      </AnimationPlayer>
      {failed ? (
        <p className={styles.status} role="status">
          Playback is unavailable. The recorded result and calculations remain
          below.
        </p>
      ) : null}
      <figcaption className={styles.caption}>
        {kind === "vectors" ? (
          <>
            Real MMCQ output from the golden-leaves original, with a locally
            recorded candidate/selection trace. Movement illustrates the
            calculation, not processing time.{" "}
            <a href={recording.photograph.pageUrl}>
              Photography: Elliot Mairet.
            </a>
          </>
        ) : (
          <>
            Nine real photographs and frozen palette metadata, composed by
            Elliot’s pinned masonry planner. The opening contact sheet and
            motion are explanatory; the final geometry is the planner’s result.
            Photography: Elliot Mairet.
          </>
        )}{" "}
        <a href="/projects/elliot-mairet/mathematical-examples/v1/fixture.json">
          Frozen data and provenance
        </a>
        .
      </figcaption>
      <details className={styles.recorded}>
        <summary>Recorded values and calculations</summary>
        {kind === "vectors" ? (
          <table className={styles.vectorTable}>
            <caption className="sr-only">
              Selected OKLab vectors and full-sample population weights
            </caption>
            <thead>
              <tr>
                <th scope="col">Swatch</th>
                <th scope="col">L</th>
                <th scope="col">a</th>
                <th scope="col">b</th>
                <th scope="col">Weight</th>
              </tr>
            </thead>
            <tbody>
              {recording.palette.map((colour) => (
                <tr key={colour.hex}>
                  <td>
                    <span
                      className={styles.chip}
                      style={{ background: colour.hex }}
                    />
                    {colour.hex}
                  </td>
                  {colour.oklab.map((n, i) => (
                    <td key={i}>{n.toFixed(4)}</td>
                  ))}
                  <td>{(colour.weight * 100).toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>
            All nine photographs occur once.{" "}
            {example.clustering.diagnostics.blobCount} colour patches;{" "}
            {example.clustering.diagnostics.disconnectedBlobs} disconnected
            patches. Photographs without a colour group use neutral placement.
          </p>
        )}
        {math.map((value) => (
          <div key={value.title} className="mt-4">
            <strong>{value.title}</strong>
            {value.formula.map((formula) => (
              <MathFormula
                className={styles.formula}
                value={formula}
                key={formula.tex}
              />
            ))}
            <MathFormula value={value.output} />
          </div>
        ))}
      </details>
    </figure>
  );
}
