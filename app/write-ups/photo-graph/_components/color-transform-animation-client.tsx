"use client";

import Image from "next/image";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import AnimationPlayer from "@/app/components/ui/animation-player";
import type { AnimationFrame } from "@/lib/animation/timeline";
import {
  COLOR_TRANSFORM_STAGES,
  COLOR_TRANSFORM_DURATION,
  colorTransformExample,
  colorEquationTransfer,
  colorTransformCoordinates,
  colorResultPose,
  colorTransformPoseAt,
  createColorTransformRenderer,
  imageAveragingLevels,
  mix,
  type ColorTransformExample,
  type ColorTransformPose,
} from "@/lib/photo-graph/color-transform-animation";
import { useExample } from "./example-context";
import styles from "./color-transform-animation.module.css";
import type { EquationLayout, ManimColorScene } from "./manim-color-scene";
import type { ColorTransformMath, RenderedMath } from "./color-transform-math";

const fixed = (n: number, digits = 2) =>
  (Math.abs(n) < 0.5 * 10 ** -digits ? 0 : n).toFixed(digits);
const vectorText = (values: number[]) =>
  `[${values.map((value) => fixed(value)).join(", ")}]`;
function equationResults(model: ColorTransformExample) {
  return [
    vectorText(model.rgb),
    vectorText(model.rgb),
    vectorText(model.lab),
    `[${fixed(model.adjusted[0])}, ${fixed(model.adjusted[1])}, ${fixed(model.adjusted[2])}°]`,
    vectorText([
      model.trace.normalizedL,
      model.trace.normalizedChroma,
      model.trace.normalizedHue,
    ]),
    model.trace.distance.toFixed(3),
  ];
}

export default function ColorTransformAnimation({
  math,
}: {
  math: ColorTransformMath;
}) {
  const { data } = useExample();
  const photograph = data.nodes.find((photo) => photo.id === "112")!;
  const candidate = data.nodes.find((photo) => photo.id === "27")!;
  const model = useMemo(
    () => colorTransformExample(photograph.rgb, candidate.lab),
    [photograph.rgb, candidate.lab],
  );
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const source = useRef<HTMLImageElement | null>(null);
  const renderer = useRef<ReturnType<
    typeof createColorTransformRenderer
  > | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [manimReady, setManimReady] = useState(false);
  const [engineFailed, setEngineFailed] = useState(false);
  const onFrame = useCallback(
    (frame: AnimationFrame) => renderer.current?.(frame),
    [],
  );

  useLayoutEffect(() => {
    const element = root.current;
    const surface = canvas.current;
    const image = source.current;
    if (!element || !surface || !image || !ready) return;
    const context = surface.getContext("2d");
    if (!context) return;
    // Analyse the exact, local lossless raster once, never the display thumbnail.
    const raster = document.createElement("canvas");
    raster.width = image.naturalWidth;
    raster.height = image.naturalHeight;
    const pixels = raster.getContext("2d", { willReadFrequently: true });
    if (!pixels) return;
    pixels.drawImage(image, 0, 0);
    const levels = imageAveragingLevels(
      pixels.getImageData(0, 0, raster.width, raster.height).data,
      raster.width,
      raster.height,
    );
    let disposed = false;
    const completed = colorTransformPoseAt(COLOR_TRANSFORM_DURATION);
    let pose = colorTransformPoseAt(0);
    let rotation = 0;
    let native: ManimColorScene | null = null;
    const abort = new AbortController();
    const plot = element.querySelector<HTMLElement>("[data-manim-plot]")!;
    const equationSurface = element.querySelector<HTMLElement>(
      "[data-manim-equations]",
    )!;
    const values = Array.from(
      element.querySelectorAll<HTMLElement>("[data-vector-value]"),
    );
    const symbols = Array.from(
      element.querySelectorAll<HTMLElement>("[data-vector-symbol]"),
    );
    const name = element.querySelector<HTMLElement>("[data-vector-name]")!;
    const operation = element.querySelector<HTMLElement>("[data-operation]")!;
    const operations = Array.from(
      operation.querySelectorAll<HTMLElement>("[data-operation-state]"),
    );
    const pair = element.querySelector<HTMLElement>("[data-comparison-photo]")!;
    const score = element.querySelector<HTMLElement>("[data-transform-score]")!;
    const equationArea = element.querySelector<HTMLElement>(
      "[data-equation-area]",
    )!;
    const track = element.querySelector<HTMLElement>("[data-equation-track]")!;
    const carried = element.querySelector<HTMLElement>(
      "[data-carried-result]",
    )!;
    const equations = Array.from(
      track.querySelectorAll<HTMLElement>("[data-equation-step]"),
    );
    const inputs = equations.map((row) =>
      row.querySelector<HTMLElement>("[data-input]")!,
    );
    const outputs = equations.map((row) =>
      row.querySelector<HTMLElement>("[data-output]")!,
    );
    const results = equationResults(model);
    const scaleLabel = element.querySelector<HTMLElement>("[data-axis-scale]")!;
    let positions: EquationLayout = [];
    const draw = (next: ColorTransformPose, nextRotation: number) => {
      if (disposed || !element.isConnected) return;
      pose = next;
      rotation = nextRotation;
      const display = colorResultPose(pose);
      const geometry = colorTransformCoordinates(model, display);
      element.dataset.pose = JSON.stringify(pose);
      element.dataset.rotation = String(rotation);
      const isAdjusted = display.adjust > 0.5;
      const isLab = display.lab > 0.5;
      const isDistance = display.distance > 0.5;
      element.dataset.representation = isDistance
        ? "difference"
        : isAdjusted
          ? "adjusted"
          : isLab
            ? "lab"
            : "rgb";
      image.style.opacity = native ? "0" : "1";
      surface.style.opacity = native ? "1" : "0";
      scaleLabel.textContent = `${isLab ? "Lab" : "RGB"} · ${isLab ? model.labExtent : model.rgbExtent} units / axis`;
      scaleLabel.style.opacity = String(native ? pose.rgb : 0);
      const representation = isDistance
        ? "difference"
        : isAdjusted
          ? "adjusted"
          : isLab
            ? "lab"
            : "rgb";
      values.forEach((node, i) => {
        node.textContent =
          fixed(geometry.values[i]) +
          (isAdjusted && !isDistance && i === 2 ? "°" : "");
        const symbol = math.symbols[representation][i];
        if (symbols[i].dataset.tex !== symbol.tex) {
          symbols[i].innerHTML = symbol.html;
          symbols[i].dataset.tex = symbol.tex;
        }
      });
      name.textContent = isDistance
        ? "Scaled pair differences"
        : isAdjusted
          ? "Adjusted for Harbour"
          : isLab
            ? "CIELAB"
            : "Mean RGB";
      const operationState =
        representation === "rgb" && pose.rgb === 0 ? "average" : representation;
      operation.dataset.state = operationState;
      operations.forEach((node) => {
        node.hidden = node.dataset.operationState !== operationState;
      });
      pair.style.opacity = String(pose.adjust);
      const transfer = colorEquationTransfer(pose);
      const scoreOpacity = transfer.step === 5 ? transfer.result : 0;
      score.style.opacity = String(scoreOpacity);
      pair.style.visibility = pose.adjust > 0 ? "visible" : "hidden";
      score.style.visibility = scoreOpacity > 0 ? "visible" : "hidden";
      if (positions.length) {
        const { step, progress, carry, result } = colorEquationTransfer(pose);
        const previous = Math.max(0, step - 1);
        const start = positions[previous].output;
        const input = positions[step].input;
        const shift = mix(
          positions[previous].top,
          positions[step === 5 ? previous : step].top,
          progress,
        );
        track.style.transform = `translateY(${-shift}px)`;
        carried.style.transform = `translate(${mix(start.x, input.x, carry)}px, ${mix(start.y, input.y, carry) - shift}px)`;
        carried.textContent = results[previous];
        carried.style.visibility = "hidden";
        carried.dataset.step = String(step);
        equations.forEach((equation, i) => {
          equation.style.visibility = i <= step ? "visible" : "hidden";
          inputs[i].style.visibility =
            i <= step && (i !== step || carry === 1) ? "visible" : "hidden";
          outputs[i].style.visibility = i <= step ? "visible" : "hidden";
          outputs[i].style.opacity = String(
            i < step ? 1 : i === step ? result : 0,
          );
        });
      }
      native?.draw(display, rotation, pose);

      const sx = surface.width / 400;
      const sy = surface.height / 340;
      context.resetTransform();
      context.clearRect(0, 0, surface.width, surface.height);
      const photo = {
        x: mix(24, 20, pose.rgb),
        y: mix(56, 292, pose.rgb),
        width: mix(352, 24, pose.rgb),
        height: mix((352 * raster.height) / raster.width, 24, pose.rgb),
      };
      context.drawImage(
        image,
        photo.x * sx,
        photo.y * sy,
        photo.width * sx,
        photo.height * sy,
      );
      const step = pose.average * levels.length;
      const current = Math.min(
        levels.length - 1,
        Math.max(0, Math.ceil(step) - 1),
      );
      const drawLevel = (index: number, alpha: number) => {
        context.globalAlpha = alpha;
        for (const cell of levels[index].cells) {
          const left = Math.round(
            (photo.x + (cell.x / raster.width) * photo.width) * sx,
          );
          const top = Math.round(
            (photo.y + (cell.y / raster.height) * photo.height) * sy,
          );
          const right = Math.round(
            (photo.x + ((cell.x + cell.width) / raster.width) * photo.width) *
              sx,
          );
          const bottom = Math.round(
            (photo.y +
              ((cell.y + cell.height) / raster.height) * photo.height) *
              sy,
          );
          context.fillStyle = `rgb(${cell.rgb.join(" ")})`;
          context.fillRect(left, top, right - left, bottom - top);
        }
      };
      if (step > 1) drawLevel(Math.max(0, current - 1), 1);
      if (step > 0) drawLevel(current, Math.min(1, step - current));
      context.globalAlpha = 1;
    };
    renderer.current = createColorTransformRenderer(draw);
    const resize = () => {
      if (disposed || !element.isConnected) return;
      const bounds = surface.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, 2);
      surface.width = Math.round(bounds.width * dpr);
      surface.height = Math.round(bounds.height * dpr);
      track.style.transform = "none";
      // Earlier steps scroll away; only the final two stay printed together.
      // Measure only on resize/font load, never from the current playback stage.
      const heights = equations.map(
        (row) => row.getBoundingClientRect().height,
      );
      equationArea.style.height = `${Math.ceil(
        Math.max(...heights, heights.at(-2)! + heights.at(-1)!),
      )}px`;
      const area = equationArea.getBoundingClientRect();
      const position = (node: HTMLElement) => {
        const rect = node.getBoundingClientRect();
        return { x: rect.left - area.left, y: rect.top - area.top };
      };
      positions = inputs.map((input, i) => ({
        top: equations[i].getBoundingClientRect().top - area.top,
        input: {
          ...position(input),
          width: input.offsetWidth,
          height: input.offsetHeight,
        },
        output: {
          ...position(outputs[i]),
          width: outputs[i].offsetWidth,
          height: outputs[i].offsetHeight,
        },
      }));
      native?.resize(positions);
      draw(pose, rotation);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    // Canvas colours do not follow currentColor automatically while paused.
    const themeObserver = new MutationObserver(() => draw(pose, rotation));
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    resize();
    void document.fonts.ready.then(resize);
    void import("./manim-color-scene")
      .then(({ createManimColorScene }) =>
        createManimColorScene({
          plot,
          equations: equationSurface,
          model,
          signal: abort.signal,
        }),
      )
      .then((scene) => {
        if (disposed) {
          scene.dispose();
          return;
        }
        native = scene;
        // Compile the visible glyph/vector materials before the shared clock
        // starts, so a cold GPU cannot consume the short averaging sequence.
        native.resize(positions);
        native.draw(colorResultPose(completed), rotation, completed);
        equationArea.dataset.manimReady = "true";
        element.dataset.renderer = "manim-web";
        resize();
        setEngineFailed(false);
        setManimReady(true);
      })
      .catch((error: unknown) => {
        if (
          !disposed &&
          !(error instanceof DOMException && error.name === "AbortError")
        ) {
          native?.dispose();
          native = null;
          delete equationArea.dataset.manimReady;
          delete element.dataset.renderer;
          plot.style.opacity = "0";
          draw(completed, 0);
          setEngineFailed(true);
        }
      });
    return () => {
      disposed = true;
      abort.abort();
      native?.dispose();
      renderer.current = null;
      observer.disconnect();
      themeObserver.disconnect();
    };
  }, [math, model, ready]);

  return (
    <figure
      className={styles.figure}
      aria-label="From photograph to colour difference"
    >
      <AnimationPlayer
        label="Colour transformation"
        stages={COLOR_TRANSFORM_STAGES}
        onFrame={onFrame}
        ready={ready && manimReady && !failed && !engineFailed}
      >
        <div
          ref={root}
          data-color-transform-scene
          data-loading-photo={!ready && !failed ? "" : undefined}
        >
          <div className={styles.scene}>
            <div className={styles.plot}>
              <Image
                ref={source}
                src={photograph.analysis.src!}
                alt="Performance: blue and magenta stage lighting reduced to its average colour."
                width={photograph.analysis.width}
                height={photograph.analysis.height}
                unoptimized
                className={styles.photograph}
                onLoad={() => setReady(true)}
                onError={() => setFailed(true)}
              />
              <canvas
                ref={canvas}
                width={400}
                height={340}
                className={styles.surface}
                aria-hidden
              />
              <div
                className={`${styles.surface} ${styles.manimSurface}`}
                data-manim-plot
                aria-hidden
                style={{ opacity: 0 }}
              />
              <div className={styles.axisScale} data-axis-scale />
            </div>
            <div className={styles.readout}>
              <div>
                <div className={styles.name} data-vector-name>
                  Scaled pair differences
                </div>
                <div
                  className={styles.vector}
                  aria-label="Colour transformation values"
                >
                  {[
                    model.trace.normalizedL,
                    model.trace.normalizedChroma,
                    model.trace.normalizedHue,
                  ].map((value, i) => (
                    <div key={i} className={styles.row}>
                      <span
                        className={`${styles.symbol} ${styles.math}`}
                        data-vector-symbol
                        data-tex={math.symbols.difference[i].tex}
                        dangerouslySetInnerHTML={{
                          __html: math.symbols.difference[i].html,
                        }}
                      />
                      <span data-vector-value>{fixed(value)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className={styles.operation} data-operation>
                <div data-operation-state="average" hidden>
                  Average the encoded RGB channels across the whole analysis
                  image.
                </div>
                <div data-operation-state="rgb" hidden>
                  One colour, represented by three channel values (0–255).
                </div>
                <div data-operation-state="lab" hidden>
                  <MathFormula value={math.conversion} />. A nonlinear colour
                  conversion.
                </div>
                <div data-operation-state="adjusted" hidden>
                  <MathFormula value={math.g} />.{" "}
                  <MathFormula value={math.chroma} /> is radius;{" "}
                  <MathFormula value={math.hue} /> is angle.
                </div>
                <div data-operation-state="difference">
                  Chroma–hue interaction:{" "}
                  <MathFormula value={math.interaction[0]} />{" "}
                  <MathFormula value={math.interaction[1]} />.
                </div>
              </div>
              <div className={styles.comparison} data-comparison-photo>
                <Image
                  src={candidate.src}
                  width={candidate.width}
                  height={candidate.height}
                  alt="Harbour, the comparison photograph."
                  unoptimized
                />
                <span>
                  Compared with
                  <br />
                  Harbour
                  <br />
                  <span className={styles.symbol}>Dashed vector</span>
                </span>
              </div>
              <div className={styles.score} data-transform-score>
                <div>Colour difference</div>
                <strong>
                  <MathFormula value={math.score} />
                </strong>
              </div>
            </div>
          </div>
          <TransformEquations math={math} />
        </div>
      </AnimationPlayer>
      {failed ? (
        <p role="status" className={styles.caption}>
          The photograph could not load. Its recorded vector and pair score
          remain available.
        </p>
      ) : null}
      {engineFailed ? (
        <p role="status" className={styles.caption}>
          The interactive renderer could not start. The photograph and recorded
          calculations remain available.
        </p>
      ) : ready && !manimReady && !failed ? (
        <p role="status" className={styles.caption}>
          Preparing the mathematical animation…
        </p>
      ) : null}
      <details className={styles.caption}>
        <summary>Read the recorded values</summary>
        <div>
          Mean RGB: <MathFormula value={math.results[0]} />.
        </div>
        <div>
          Lab: <MathFormula value={math.results[2]} />.
        </div>
        <div>
          Adjusted for Harbour: <MathFormula value={math.results[3]} />,{" "}
          <MathFormula value={math.g} />.
        </div>
        <div>
          Scaled differences: <MathFormula value={math.results[4]} />.{" "}
          <MathFormula value={math.score} />.
        </div>
      </details>
    </figure>
  );
}

function MathFormula({ value }: { value: RenderedMath }) {
  return (
    <span
      className={styles.math}
      data-tex={value.tex}
      dangerouslySetInnerHTML={{ __html: value.html }}
    />
  );
}

function TransformEquations({ math }: { math: ColorTransformMath }) {
  const input = (i: number) => (
    <span className={styles.equationSlot} data-input>
      <MathFormula value={math.results[Math.max(0, i - 1)]} />
    </span>
  );
  const output = (i: number) => (
    <span className={styles.equationSlot} data-output>
      <MathFormula value={math.results[i]} />
    </span>
  );
  return (
    <div
      className={styles.equations}
      data-equation-area
      aria-label="Continuous colour calculation"
    >
      <div
        className={`${styles.surface} ${styles.manimSurface}`}
        data-manim-equations
        aria-hidden
      />
      <div className={styles.equationTrack} data-equation-track>
        {math.prefixes.map((prefix, i) => (
          <div key={i} className={styles.equationRow} data-equation-step={i}>
            <div className={styles.equationLine}>
              <MathFormula value={prefix} />
              {i < 2 ? (
                <span className={styles.equationSlot} data-input data-output>
                  <MathFormula value={math.results[i]} />
                </span>
              ) : (
                <>
                  {input(i)}
                  <MathFormula value={math.suffixes[i]} />
                  {output(i)}
                </>
              )}
            </div>
            <div className={styles.substitution}>
              {math.substitutions[i].map((value, j) => (
                <MathFormula key={j} value={value} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <span className={styles.carriedResult} data-carried-result aria-hidden>
        <MathFormula value={math.results[5]} />
      </span>
    </div>
  );
}
