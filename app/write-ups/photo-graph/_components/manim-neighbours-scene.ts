import {
  FadeIn,
  Line,
  MathTex,
  Rectangle,
  Scene,
  Square,
  VMobject,
  type Vector3Tuple,
} from "manim-web";
import {
  interpolate,
  neighbourPhotoPoint,
  neighboursState,
  neighboursTransfer,
  type NeighboursExample,
  type NeighboursPose,
} from "./neighbours-model";
import { configureManimMath } from "./manim-math-runtime";

export async function createManimNeighboursScene(
  element: HTMLElement,
  model: NeighboursExample,
  signal: AbortSignal,
) {
  if (signal.aborted)
    throw new DOMException("Animation disposed", "AbortError");
  configureManimMath();
  const host = element.querySelector<HTMLElement>("[data-neighbour-native]")!;
  const plot = element.querySelector<HTMLElement>("[data-neighbour-plot]")!;
  const previous = element.querySelector<HTMLElement>(
    '[data-rule-distance="27"]',
  )!;
  const inputSlot = element.querySelector<HTMLElement>(
    "[data-weight-input] [data-tex]",
  )!;
  const outputSlot = element.querySelector<HTMLElement>(
    "[data-weight-output] [data-tex]",
  )!;
  const scene = new Scene(host, {
    autoRender: false,
    autoResize: false,
    width: element.clientWidth,
    height: element.clientHeight,
    frameWidth: element.clientWidth,
    frameHeight: element.clientHeight,
    backgroundOpacity: 0,
    powerPreference: "low-power",
    preserveDrawingBuffer: false,
  });
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    scene.dispose();
    signal.removeEventListener("abort", dispose);
  };
  signal.addEventListener("abort", dispose, { once: true });
  let color = getComputedStyle(element).color;
  const canvasColor = () =>
    `rgb(${getComputedStyle(element).getPropertyValue("--canvas-rgb").trim().replace(/\s+/g, ",")})`;
  const line = () => new Line({ color, strokeWidth: 100 });
  const edges = model.edges.map(line);
  const dots = model.nodes.map(
    () => new Square({ sideLength: 3, color, fillOpacity: 1, strokeWidth: 0 }),
  );
  const links = Array.from({ length: 3 }, line);
  const outgoing = Array.from({ length: 3 }, () =>
    new VMobject().setColor(color).setStrokeWidth(100).setFillOpacity(0),
  );
  const incoming = Array.from({ length: 3 }, () =>
    new VMobject().setColor(color).setStrokeWidth(100).setFillOpacity(0),
  );
  const bracket = new VMobject()
    .setColor(color)
    .setStrokeWidth(100)
    .setFillOpacity(0);
  const cutoff = line();
  const carryBackground = new Rectangle({
    color: canvasColor(),
    fillOpacity: 1,
    strokeWidth: 0,
  });
  const carry = new MathTex({ latex: model.distance.toFixed(3), color });
  const input = new MathTex({ latex: model.distance.toFixed(3), color });
  const output = new MathTex({ latex: model.weight.toFixed(4), color });
  const objects = [
    ...edges,
    ...dots,
    ...links,
    ...outgoing,
    ...incoming,
    bracket,
    cutoff,
    carryBackground,
    carry,
    input,
    output,
  ];
  scene.add(...objects);
  const fade = new FadeIn(output);
  try {
    await Promise.all(
      [carry, input, output].map((object) => object.waitForRender()),
    );
    if (signal.aborted)
      throw new DOMException("Animation disposed", "AbortError");
    fade.begin();
    let bounds = element.getBoundingClientRect();
    let plotBounds = plot.getBoundingClientRect();
    let width = element.clientWidth;
    let height = element.clientHeight;
    let inputBounds = inputSlot.getBoundingClientRect();
    let outputBounds = outputSlot.getBoundingClientRect();
    let last = "";
    const glyphWidths = new Map<MathTex, number>();
    const vector = (x: number, y: number): Vector3Tuple => [
      x - bounds.left - width / 2,
      height / 2 - y + bounds.top,
      0,
    ];
    const point = (xy: number[]): Vector3Tuple =>
      vector(
        plotBounds.left + (xy[0] * plotBounds.width) / 400,
        plotBounds.top + (xy[1] * plotBounds.height) / 360,
      );
    const segment = (object: Line, a: number[], b: number[]) =>
      object.setPointsAsCorners([point(a), point(b)]);
    const head = (object: VMobject, a: number[], b: number[], t: number) => {
      const end = a.map((n, i) => interpolate(n, b[i], t));
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const wing = (sign: number) =>
        end.map(
          (n, i) =>
            n -
            7 *
              (i ? Math.sin(angle + sign * 0.4) : Math.cos(angle + sign * 0.4)),
        );
      object.setPointsAsCorners([point(wing(-1)), point(end), point(wing(1))]);
    };
    const fit = (object: MathTex, slot: DOMRect) => {
      object.setHeight(Math.min(17, slot.height * 0.68));
      if (object.getWidth() > slot.width) object.setWidth(slot.width);
      glyphWidths.set(object, object.getWidth());
    };
    const place = (object: MathTex, x: number, y: number, h: number) => {
      const position = vector(
        x + (glyphWidths.get(object) ?? 0) / 2,
        y + h / 2,
      );
      position[2] = 0.02;
      object.moveTo(position);
      return position;
    };
    return {
      resize() {
        if (disposed) return;
        bounds = element.getBoundingClientRect();
        plotBounds = plot.getBoundingClientRect();
        width = Math.max(1, element.clientWidth);
        height = Math.max(1, element.clientHeight);
        scene.camera.frameWidth = width;
        scene.camera.frameHeight = height;
        scene.resize(width, height);
        for (const object of [
          ...edges,
          ...links,
          ...outgoing,
          ...incoming,
          bracket,
          cutoff,
        ])
          object.setStrokeWidth((100 * scene.camera.frameWidth) / width);
        inputBounds = inputSlot.getBoundingClientRect();
        outputBounds = outputSlot.getBoundingClientRect();
        fit(input, inputBounds);
        fit(output, outputBounds);
        fit(carry, previous.getBoundingClientRect());
        carryBackground.setWidth((glyphWidths.get(carry) ?? 0) + 6);
        carryBackground.setHeight(carry.getHeight() + 4);
        const byId = new Map(model.nodes.map((node) => [node.id, node]));
        edges.forEach((edge, i) => {
          const a = byId.get(model.edges[i].source)!;
          const b = byId.get(model.edges[i].target)!;
          segment(edge, [a.x, a.y], [b.x, b.y]);
        });
        dots.forEach((dot, i) =>
          dot.moveTo(point([model.nodes[i].x, model.nodes[i].y])),
        );
        last = "";
      },
      draw(pose: NeighboursPose) {
        if (disposed || !element.isConnected) return;
        const ink = getComputedStyle(element).color;
        const key = `${JSON.stringify(pose)}/${ink}`;
        if (key === last) return;
        last = key;
        // Coordinates are relative to a scrolling article, never the viewport.
        bounds = element.getBoundingClientRect();
        plotBounds = plot.getBoundingClientRect();
        inputBounds = inputSlot.getBoundingClientRect();
        outputBounds = outputSlot.getBoundingClientRect();
        if (ink !== color) {
          color = ink;
          for (const object of objects)
            object.setColor(object === carryBackground ? canvasColor() : ink);
        }
        const state = neighboursState(model, pose);
        edges.forEach(
          (edge, i) =>
            (edge.opacity = pose.graph * (0.08 + model.edges[i].weight * 0.5)),
        );
        dots.forEach((dot) => (dot.opacity = pose.graph));
        const source = neighbourPhotoPoint(model, pose, -1);
        for (let i = 0; i < 3; i++) {
          const target = neighbourPhotoPoint(model, pose, i);
          const distance = model.rows[i].distance;
          const weight = Math.max(0, 1 - distance / state.cutoff);
          const end = source.map((n, j) =>
            interpolate(n, target[j], pose.select),
          );
          segment(links[i], source, end);
          links[i].opacity =
            (1 - pose.graph) * (weight > 0 ? 0.2 + weight * 0.8 : 0);
          head(outgoing[i], source, target, 0.65);
          head(incoming[i], target, source, 0.65);
          const arrows =
            pose.merge *
            (1 - Math.max(0, (pose.reverse - 0.7) / 0.3)) *
            (1 - pose.boundary) *
            (1 - pose.graph);
          outgoing[i].opacity = arrows * (i === 2 ? 1 - pose.reverse : 1);
          incoming[i].opacity = arrows * (i === 1 ? 0 : 1);
        }
        bracket.setPointsAsCorners(
          [
            [123, 35],
            [115, 35],
            [115, interpolate(258, 197, pose.select)],
            [123, interpolate(258, 197, pose.select)],
          ].map(point),
        );
        bracket.opacity = pose.select * (1 - pose.merge) * (1 - pose.graph);
        segment(cutoff, [135, 208], [390, 208]);
        cutoff.opacity =
          pose.select * (1 - pose.merge) * (1 - pose.graph) * 0.4;
        const { carry: carried, result } = neighboursTransfer(pose);
        const active = state.phase === 2;
        const start = previous.getBoundingClientRect();
        carry.opacity = active && carried < 1 ? 1 : 0;
        carryBackground.opacity = carry.opacity;
        input.opacity = active && carried === 1 ? 1 : 0;
        fade.interpolate(active ? result : 0);
        const carryPosition = place(
          carry,
          interpolate(start.left, inputBounds.left, carried),
          interpolate(start.top, inputBounds.top, carried),
          interpolate(start.height, inputBounds.height, carried),
        );
        carryBackground.moveTo([carryPosition[0], carryPosition[1], 0.01]);
        place(input, inputBounds.left, inputBounds.top, inputBounds.height);
        place(output, outputBounds.left, outputBounds.top, outputBounds.height);
        // Transparent MathTex meshes can still write depth. Keep inactive
        // copies outside the camera so a hidden carry cannot punch holes in
        // the landed input's glyphs.
        const outside: Vector3Tuple = [width * 2, height * 2, 0];
        if (carry.opacity === 0) {
          carry.moveTo(outside);
          carryBackground.moveTo(outside);
        }
        if (input.opacity === 0) input.moveTo(outside);
        if (!active || result === 0) output.moveTo(outside);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
export type ManimNeighboursScene = Awaited<
  ReturnType<typeof createManimNeighboursScene>
>;
