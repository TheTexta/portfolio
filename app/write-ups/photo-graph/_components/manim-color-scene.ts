// Dynamically imported by the client adapter: no WebGL/MathJax in server render.
import {
  FadeIn,
  Line,
  MathTex,
  Scene,
  Square,
  ThreeDScene,
  VMobject,
  type Vector3Tuple,
} from "manim-web";
import {
  colorEquationTransfer,
  colorTransformCoordinates,
  mix,
  type ColorTransformExample,
  type ColorTransformPose,
} from "@/lib/photo-graph/color-transform-animation";
import { configureManimMath } from "./manim-math-runtime";

export type EquationSlot = {
  x: number;
  y: number;
  width: number;
  height: number;
};
export type EquationLayout = {
  top: number;
  input: EquationSlot;
  output: EquationSlot;
}[];
const origin: Vector3Tuple = [0, 0, 0];
const world = (point: number[]): Vector3Tuple =>
  point.map((value) => value * 2) as Vector3Tuple;
const number = (value: number) =>
  (Math.abs(value) < 0.005 ? 0 : value).toFixed(2);
const texVector = (values: number[]) =>
  `\\left[${values.map(number).join(",\\;")}\\right]`;

export async function createManimColorScene({
  plot,
  equations,
  model,
  signal,
}: {
  plot: HTMLElement;
  equations: HTMLElement;
  model: ColorTransformExample;
  signal: AbortSignal;
}) {
  if (signal.aborted)
    throw new DOMException("Animation disposed", "AbortError");
  // Shared with the neighbour illustration; never enable the CDN fallback.
  configureManimMath();
  const options = {
    autoRender: false,
    autoResize: false,
    backgroundOpacity: 0,
    powerPreference: "low-power" as const,
    preserveDrawingBuffer: false,
  };
  const graph = new ThreeDScene(plot, {
    ...options,
    width: Math.max(1, plot.clientWidth),
    height: Math.max(1, plot.clientHeight),
    frameWidth: 8,
    fov: 42,
    enableOrbitControls: false,
    setupLighting: false,
    orbitControlsUp: "z",
  });
  let calculation: Scene;
  try {
    calculation = new Scene(equations, {
      ...options,
      width: Math.max(1, equations.clientWidth),
      height: Math.max(1, equations.clientHeight),
      frameWidth: Math.max(1, equations.clientWidth),
      frameHeight: Math.max(1, equations.clientHeight),
    });
  } catch (error) {
    graph.dispose();
    throw error;
  }
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    graph.dispose();
    calculation.dispose();
    signal.removeEventListener("abort", dispose);
  };
  signal.addEventListener("abort", dispose, { once: true });
  const ink = () => getComputedStyle(plot).color;
  const color = ink();
  const line = () => new Line({ color, strokeWidth: 1 });
  const axes = [line(), line(), line()];
  const grid = Array.from({ length: 8 }, line);
  const projections = Array.from({ length: 3 }, line);
  // Arrow.putStartAndEndOn in 0.42.0 replaces undisposed children and loses
  // their scene context. Keep native Manim paths registered for their lifetime.
  const primary = line();
  const primaryTip = new VMobject().setColor(color);
  const candidate = Array.from({ length: 9 }, line);
  const radius = line();
  const arc = new VMobject().setColor(color);
  const endpoints = [
    new Square({ sideLength: 0.06, color }),
    new Square({ sideLength: 0.06, color }),
  ];
  const results = [
    texVector(model.rgb),
    texVector(model.rgb),
    texVector(model.lab),
    `\\left[${number(model.adjusted[0])},\\;${number(model.adjusted[1])},\\;${number(model.adjusted[2])}^{\\circ}\\right]`,
    texVector([
      model.trace.normalizedL,
      model.trace.normalizedChroma,
      model.trace.normalizedHue,
    ]),
    model.trace.distance.toFixed(3),
  ];
  const bases = results.map((latex) => new MathTex({ latex, color }));
  const labels = ["R", "G", "B", "a^*", "b^*", "L^*", "a'", "C'", "h'"].map(
    (latex) => new MathTex({ latex, color }),
  );
  try {
    await Promise.all(
      [...bases, ...labels].map((value) => value.waitForRender()),
    );
    if (signal.aborted)
      throw new DOMException("Animation disposed", "AbortError");
    const inputs = results.map((_, i) => bases[Math.max(0, i - 1)].copy());
    const outputs = bases.map((base) => base.copy());
    const carried = results.map((_, i) => bases[Math.max(0, i - 1)].copy());
    const fades = outputs.map((output) => {
      const fade = new FadeIn(output);
      fade.begin();
      return fade;
    });
    const graphObjects = [
      ...axes,
      ...grid,
      ...projections,
      primary,
      primaryTip,
      ...candidate,
      radius,
      arc,
      ...endpoints,
      ...labels,
    ];
    graph.add(...graphObjects);
    graph.addFixedOrientationMobjects(...labels, ...endpoints);
    calculation.add(...inputs, ...outputs, ...carried);
    for (const label of labels) label.setHeight(0.18);
    let layout: EquationLayout = [];
    let width = equations.clientWidth;
    let height = equations.clientHeight;
    let colorValue = color;
    let equationKey = "";
    const glyphWidths = new Map<MathTex, number>();
    const segment = (object: Line, start: Vector3Tuple, end: Vector3Tuple) => {
      object.setPointsAsCorners([start, end]);
    };
    const fit = (object: MathTex, slot: EquationSlot) => {
      object.setHeight(Math.min(15, slot.height * 0.72));
      if (object.getWidth() > slot.width) object.setWidth(slot.width);
      glyphWidths.set(object, object.getWidth());
    };
    const place = (object: MathTex, slot: EquationSlot, shift: number) => {
      object.moveTo([
        slot.x + (glyphWidths.get(object) ?? 0) / 2 - width / 2,
        height / 2 - slot.y + shift - slot.height / 2,
        0,
      ]);
    };
    const recolor = () => {
      const next = ink();
      if (next === colorValue) return;
      colorValue = next;
      for (const object of [...graphObjects, ...inputs, ...outputs, ...carried])
        object.setColor(next);
    };
    return {
      resize(next: EquationLayout) {
        if (disposed) return;
        layout = next;
        width = Math.max(1, equations.clientWidth);
        height = Math.max(1, equations.clientHeight);
        graph.resize(
          Math.max(1, plot.clientWidth),
          Math.max(1, plot.clientHeight),
        );
        calculation.resize(width, height);
        calculation.camera.frameWidth = width;
        calculation.camera.frameHeight = height;
        inputs.forEach((input, i) => {
          fit(input, layout[i].input);
          fit(outputs[i], layout[i].output);
          fit(carried[i], layout[Math.max(0, i - 1)].output);
        });
        equationKey = "";
        // Manim stroke units are not CSS pixels. Recalibrate on every resize.
        for (const object of graphObjects) {
          if (!labels.includes(object as MathTex))
            object.setStrokeWidth(
              (100 * graph.camera.frameWidth) / Math.max(1, plot.clientWidth),
            );
        }
      },
      draw(
        pose: ColorTransformPose,
        rotation: number,
        equationPose: ColorTransformPose,
      ) {
        if (disposed || !plot.isConnected) return;
        recolor();
        const data = colorTransformCoordinates(model, pose);
        const point = world(data.position);
        const other = world(data.candidatePosition);
        graph.setCameraState({
          phi: (Math.PI * 65) / 180,
          theta: -Math.PI / 4 + rotation,
          distance: 6.5,
          lookAt: [0, 0, 0.55],
        });
        segment(axes[0], [-2 * pose.lab, 0, 0], [2.1, 0, 0]);
        segment(axes[1], [0, -2 * pose.lab, 0], [0, 2.1, 0]);
        segment(axes[2], origin, [0, 0, 2.1]);
        [-2, -1, 1, 2].forEach((n, i) => {
          segment(grid[i * 2], [n, -2, 0], [n, 2, 0]);
          segment(grid[i * 2 + 1], [-2, n, 0], [2, n, 0]);
        });
        for (const object of grid) object.opacity = pose.lab * 0.15;
        segment(primary, origin, point);
        primary.opacity = pose.rgb;
        const length = Math.hypot(...point) || 1;
        const direction = point.map((n) => n / length);
        const camera = graph.camera3D.position;
        const view = [
          camera.x - point[0],
          camera.y - point[1],
          camera.z - point[2],
        ];
        const perpendicular = [
          direction[1] * view[2] - direction[2] * view[1],
          direction[2] * view[0] - direction[0] * view[2],
          direction[0] * view[1] - direction[1] * view[0],
        ];
        const normal = Math.hypot(...perpendicular) || 1;
        const wing = (sign: number) =>
          point.map(
            (n, i) =>
              n -
              direction[i] * 0.12 +
              ((sign * perpendicular[i]) / normal) * 0.05,
          );
        primaryTip.setPointsAsCorners([wing(-1), point, wing(1)]);
        primaryTip.opacity = pose.rgb;
        for (let i = 0; i < candidate.length; i++) {
          segment(
            candidate[i],
            other.map((n) => (n * i) / 9) as Vector3Tuple,
            other.map((n) => (n * (i + 0.5)) / 9) as Vector3Tuple,
          );
          candidate[i].opacity = pose.adjust;
        }
        segment(projections[0], point, [point[0], point[1], 0]);
        segment(projections[1], [point[0], point[1], 0], [point[0], 0, 0]);
        segment(projections[2], [point[0], point[1], 0], [0, point[1], 0]);
        for (const object of projections) object.opacity = pose.rgb * 0.25;
        segment(radius, [0, 0, point[2]], point);
        radius.opacity = pose.adjust;
        const angle =
          ((model.trace.hue1 > 180
            ? model.trace.hue1 - 360
            : model.trace.hue1) *
            Math.PI) /
          180;
        arc.setPointsAsCorners(
          Array.from({ length: 33 }, (_, i) => {
            const a = ((angle * i) / 32) * pose.adjust;
            return [0.5 * Math.cos(a), 0.5 * Math.sin(a), point[2]];
          }),
        );
        arc.opacity = pose.adjust;
        endpoints.forEach((endpoint, i) => {
          endpoint.moveTo(i ? other : point);
          endpoint.opacity = i ? pose.adjust : pose.rgb;
        });
        const axisPositions: Vector3Tuple[] = [
          [2.35, 0, 0],
          [0, 2.35, 0],
          [0, 0, 2.35],
        ];
        labels.forEach((label, i) => {
          if (i < 3) {
            label.moveTo(axisPositions[i]);
            label.opacity = 1 - pose.lab;
          } else if (i < 6) {
            label.moveTo(axisPositions[i - 3]);
            label.opacity = pose.lab * (i === 3 ? 1 - pose.adjust : 1);
          } else if (i === 6) {
            label.moveTo(axisPositions[0]);
            label.opacity = pose.adjust;
          } else {
            label.moveTo(
              i === 7
                ? [point[0] * 0.65, point[1] * 0.65, point[2] + 0.18]
                : [0.6, -0.05, point[2] + 0.15],
            );
            label.opacity = pose.adjust;
          }
        });
        plot.style.opacity = String(pose.rgb);
        graph.render();
        if (!layout.length) return;
        const { step, progress, carry, result } =
          colorEquationTransfer(equationPose);
        const previous = Math.max(0, step - 1);
        const shift = mix(
          layout[previous].top,
          layout[step === 5 ? previous : step].top,
          progress,
        );
        const nextEquationKey = `${step}/${progress}/${width}/${height}/${colorValue}`;
        if (nextEquationKey === equationKey) return;
        equationKey = nextEquationKey;
        inputs.forEach((input, i) => {
          input.opacity =
            i >= 2 && (i < step || (i === step && carry === 1)) ? 1 : 0;
          place(input, layout[i].input, shift);
          fades[i].interpolate(i < step ? 1 : i === step ? result : 0);
          place(outputs[i], layout[i].output, shift);
          carried[i].opacity = i === step && step > 0 && carry < 1 ? 1 : 0;
        });
        const start = layout[previous].output;
        const end = layout[step].input;
        place(
          carried[step],
          {
            ...end,
            x: mix(start.x, end.x, carry),
            y: mix(start.y, end.y, carry),
          },
          shift,
        );
        equations.dataset.resultOpacity = String(result);
        equations.dataset.carryProgress = String(carry);
        equations.dataset.equationStep = String(step);
        calculation.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  } finally {
    for (const base of bases) base.dispose();
  }
}

export type ManimColorScene = Awaited<ReturnType<typeof createManimColorScene>>;
