// Loaded only when an example approaches the viewport. The shared player owns time.
import {
  Line,
  MathTex,
  Scene,
  Square,
  ThreeDScene,
  VMobject,
  type Vector3Tuple,
} from "manim-web";
import {
  clamp,
  contactSheetPosition,
  interpolatePosition,
  mix,
  phaseProgress,
  type MathematicalExample,
  type WeightedColour,
} from "@/lib/elliot-mairet/mathematical-model";
import { configureManimMath } from "../../photo-graph/_components/manim-math-runtime";

export type ElliotScene = {
  draw: (pose: number, time: number) => void;
  resize: () => void;
  dispose: () => void;
};
const options = {
  autoRender: false,
  autoResize: false,
  backgroundOpacity: 0,
  powerPreference: "low-power" as const,
  preserveDrawingBuffer: false,
};
const world = ([l, a, b]: number[]): Vector3Tuple => [
  a * 4.5,
  b * 4.5,
  l * 4.5,
];
const origin: Vector3Tuple = [0, 0, 0];

export async function createElliotScene(
  plot: HTMLElement,
  kind: "vectors" | "clustering",
  example: MathematicalExample,
  recording: { palette: WeightedColour[] },
  signal: AbortSignal,
): Promise<ElliotScene> {
  if (signal.aborted)
    throw new DOMException("Animation disposed", "AbortError");
  return kind === "vectors"
    ? createVectorScene(plot, example, recording.palette, signal)
    : createClusterScene(plot, example, signal);
}

async function createVectorScene(
  plot: HTMLElement,
  example: MathematicalExample,
  palette: WeightedColour[],
  signal: AbortSignal,
): Promise<ElliotScene> {
  configureManimMath();
  const host = plot.querySelector<HTMLElement>("[data-elliot-native]")!;
  const graph = new ThreeDScene(host, {
    ...options,
    width: Math.max(1, plot.clientWidth),
    height: Math.max(1, plot.clientHeight),
    frameWidth: 7,
    fov: 42,
    enableOrbitControls: false,
    setupLighting: false,
    orbitControlsUp: "z",
  });
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    graph.dispose();
    signal.removeEventListener("abort", dispose);
  };
  signal.addEventListener("abort", dispose, { once: true });
  let ink = getComputedStyle(plot).color;
  const axes = Array.from(
    { length: 3 },
    () => new Line({ color: ink, strokeWidth: 1 }),
  );
  const grid = Array.from(
    { length: 10 },
    () => new Line({ color: ink, strokeWidth: 1 }),
  );
  const arrows = palette.map(() => new Line({ color: ink, strokeWidth: 1 }));
  const tips = palette.map(() =>
    new VMobject().setColor(ink).setFillOpacity(0),
  );
  const ends = palette.map(
    (colour) =>
      new Square({
        sideLength: 0.075,
        color: colour.hex,
        fillOpacity: 1,
        strokeWidth: 0,
      }),
  );
  const dots = example.extraction.candidates.map(
    (colour) =>
      new Square({
        sideLength: 0.035,
        color: colour.hex,
        fillOpacity: 1,
        strokeWidth: 0,
      }),
  );
  const focus = new Square({
    sideLength: 0.1,
    color: ink,
    fillOpacity: 0,
    strokeWidth: 1,
  });
  focus.moveTo(world(palette[0].oklab));
  const samples = example.extraction.samples.map(
    (colour) =>
      new Square({
        sideLength: 0.025,
        color: colour.hex,
        fillOpacity: 1,
        strokeWidth: 0,
      }),
  );
  const separation = new Line({ color: ink, strokeWidth: 1 });
  const labels = ["a", "b", "L", "-0.25", "0.25", "1.0"].map(
    (latex) => new MathTex({ latex, color: ink }),
  );
  const numbers = palette.map(
    (_, i) => new MathTex({ latex: String(i + 1), color: ink }),
  );
  const objects = [
    ...axes,
    ...grid,
    ...arrows,
    ...tips,
    ...ends,
    ...dots,
    focus,
    ...samples,
    separation,
    ...labels,
    ...numbers,
  ];
  graph.add(...objects);
  graph.addFixedOrientationMobjects(
    ...labels,
    ...numbers,
    ...ends,
    ...dots,
    focus,
    ...samples,
  );
  try {
    await Promise.all(
      [...labels, ...numbers].map((label) => label.waitForRender()),
    );
    if (signal.aborted)
      throw new DOMException("Animation disposed", "AbortError");
    labels.forEach((label) => label.setHeight(0.16));
    numbers.forEach((label) => label.setHeight(0.12));
    const segment = (line: Line, a: Vector3Tuple, b: Vector3Tuple) =>
      line.setPointsAsCorners([a, b]);
    const axisEnds: Vector3Tuple[] = [
      [1.3, 0, 0],
      [0, 1.3, 0],
      [0, 0, 4.65],
    ];
    axes.forEach((axis, i) =>
      segment(
        axis,
        i === 2 ? origin : i === 0 ? [-1.125, 0, 0] : [0, -1.125, 0],
        axisEnds[i],
      ),
    );
    labels[0].moveTo([1.8, 0, 0]);
    labels[1].moveTo([0, 1.5, 0]);
    labels[2].moveTo([0, 0, 4.9]);
    labels[3].moveTo([-1.125, 0, -0.22]);
    labels[4].moveTo([1.125, 0, -0.22]);
    labels[5].moveTo([0, 0.24, 4.5]);
    [-1.125, -0.5625, 0, 0.5625, 1.125].forEach((value, i) => {
      segment(grid[i * 2], [value, -1.125, 0], [value, 1.125, 0]);
      segment(grid[i * 2 + 1], [-1.125, value, 0], [1.125, value, 0]);
    });
    dots.forEach((dot, i) =>
      dot.moveTo(world(example.extraction.candidates[i].oklab)),
    );
    let last = "";
    return {
      resize() {
        if (disposed) return;
        graph.resize(
          Math.max(1, plot.clientWidth),
          Math.max(1, plot.clientHeight),
        );
        for (const line of [
          ...axes,
          ...grid,
          ...arrows,
          ...tips,
          separation,
          focus,
        ])
          line.setStrokeWidth(
            (100 * graph.camera.frameWidth) / Math.max(1, plot.clientWidth),
          );
        last = "";
      },
      draw(pose, time) {
        if (disposed || !plot.isConnected) return;
        const color = getComputedStyle(plot).color;
        const key = `${pose}/${time}/${color}`;
        if (key === last) return;
        last = key;
        if (color !== ink) {
          ink = color;
          for (const object of [
            ...axes,
            ...grid,
            ...arrows,
            ...tips,
            separation,
            ...labels,
            ...numbers,
            focus,
          ])
            object.setColor(ink);
        }
        const space = phaseProgress(pose, 2);
        const selection = phaseProgress(pose, 3);
        const assign = phaseProgress(pose, 4);
        host.style.opacity = String(space);
        // The photograph/candidate strip owns Sample. Do not submit an entirely
        // invisible WebGL scene or collapse every native arrow to a zero-length path.
        if (space === 0) return;
        graph.setCameraState({
          phi: (Math.PI * 65) / 180,
          theta: -Math.PI / 3 + (time / 96000) * Math.PI * 2,
          distance: 9,
          lookAt: [0, 0, 1.9],
        });
        for (const axis of axes) axis.opacity = space;
        for (const line of grid) line.opacity = space * 0.14;
        for (const label of labels) label.opacity = space;
        dots.forEach((dot) => {
          dot.opacity = space * (1 - selection * 0.8) * (1 - assign);
        });
        focus.opacity = space * (1 - selection);
        let selectedCount = 0;
        palette.forEach((colour, i) => {
          const reveal = clamp(selection * palette.length - i);
          if (reveal > 0) selectedCount++;
          const point = world(colour.oklab);
          const end = point.map((n) => n * reveal) as Vector3Tuple;
          if (reveal > 0) segment(arrows[i], origin, end);
          arrows[i].opacity = reveal;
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
            end.map(
              (n, j) =>
                n -
                direction[j] * 0.11 +
                ((sign * perpendicular[j]) / normal) * 0.045,
            );
          if (reveal > 0) tips[i].setPointsAsCorners([wing(-1), end, wing(1)]);
          tips[i].opacity = reveal;
          ends[i].moveTo(end);
          ends[i].opacity = reveal;
          numbers[i].moveTo([point[0] + 0.09, point[1], point[2] + 0.1]);
          numbers[i].opacity = reveal;
        });
        const lastVector = world(palette[4].oklab);
        const closest = palette
          .slice(0, 4)
          .map((c) => world(c.oklab))
          .sort(
            (a, b) =>
              Math.hypot(...a.map((v, i) => v - lastVector[i])) -
              Math.hypot(...b.map((v, i) => v - lastVector[i])),
          )[0];
        segment(separation, closest, lastVector);
        separation.opacity = clamp(selection * 5 - 4) * (1 - assign) * 0.55;
        samples.forEach((square, i) => {
          if (assign === 0 || assign === 1) {
            square.opacity = 0;
            return;
          }
          const sample = example.extraction.samples[i];
          const start = world(sample.oklab);
          const target = world(palette[sample.group].oklab);
          const t = clamp(assign * 1.3 - (i % 7) * 0.04);
          square.moveTo(
            start.map((n, j) => mix(n, target[j], t)) as Vector3Tuple,
          );
          square.opacity =
            assign > 0 && assign < 1 ? Math.sin(Math.PI * assign) * 0.9 : 0;
        });
        plot.dataset.selectedCount = String(selectedCount);
        graph.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

function createClusterScene(
  plot: HTMLElement,
  example: MathematicalExample,
  signal: AbortSignal,
): ElliotScene {
  const host = plot.querySelector<HTMLElement>("[data-elliot-native]")!;
  const scene = new Scene(host, {
    ...options,
    width: 400,
    height: 370,
    frameWidth: 400,
    frameHeight: 370,
  });
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    scene.dispose();
    signal.removeEventListener("abort", dispose);
  };
  signal.addEventListener("abort", dispose, { once: true });
  let ink = getComputedStyle(plot).color;
  const line = () => new Line({ color: ink, strokeWidth: 100 });
  const comparisons = [line(), line()];
  const frames = example.clustering.photos.map(() =>
    new VMobject().setColor(ink).setFillOpacity(0),
  );
  const cross = [line(), line()];
  const palettes = example.clustering.photos.flatMap((photo) =>
    photo.palette.map(
      (colour) =>
        new Square({
          sideLength: 8,
          color: colour.hex,
          fillOpacity: 1,
          strokeWidth: 0,
        }),
    ),
  );
  const objects = [...comparisons, ...frames, ...cross, ...palettes];
  scene.add(...objects);
  let last = "";
  const point = (x: number, y: number): Vector3Tuple => [x - 200, 185 - y, 0];
  return {
    resize() {
      if (disposed) return;
      scene.resize(
        Math.max(1, plot.clientWidth),
        Math.max(1, plot.clientHeight),
      );
      for (const object of [...comparisons, ...frames, ...cross])
        object.setStrokeWidth(
          (100 * scene.camera.frameWidth) / Math.max(1, plot.clientWidth),
        );
      last = "";
    },
    draw(pose) {
      if (disposed || !plot.isConnected) return;
      const color = getComputedStyle(plot).color;
      const key = `${pose}/${color}`;
      if (key === last) return;
      last = key;
      if (color !== ink) {
        ink = color;
        for (const object of [...comparisons, ...frames, ...cross])
          object.setColor(ink);
      }
      const compare = phaseProgress(pose, 1);
      const group = phaseProgress(pose, 2);
      const area = phaseProgress(pose, 3);
      const place = phaseProgress(pose, 4);
      const finish = phaseProgress(pose, 5);
      const data = example.clustering;
      const positions = data.photos.map((photo, i) =>
        interpolatePosition(
          contactSheetPosition(photo, i),
          data.positions[i],
          place,
        ),
      );
      const center = (i: number) => {
        const p = positions[i];
        return [p.x + p.width / 2, p.y + p.height / 2];
      };
      const source = center(data.seed);
      [data.accepted, data.rejected].forEach((index, i) => {
        const target = center(index);
        comparisons[i].setPointsAsCorners([
          point(...(source as [number, number])),
          point(
            mix(source[0], target[0], compare),
            mix(source[1], target[1], compare),
          ),
        ]);
        comparisons[i].opacity = compare * (1 - group) * (i ? 0.28 : 0.7);
      });
      let paletteIndex = 0;
      positions.forEach((p, i) => {
        const member = data.groups[0].includes(i);
        const frame = frames[i];
        frame.setPointsAsCorners(
          [
            [p.x - 3, p.y - 3],
            [p.x + p.width + 3, p.y - 3],
            [p.x + p.width + 3, p.y + p.height + 3],
            [p.x - 3, p.y + p.height + 3],
            [p.x - 3, p.y - 3],
          ].map(([x, y]) => point(x, y)),
        );
        frame.opacity =
          data.photos[i].group < 0
            ? 0
            : (member ? group : place) * (1 - finish * 0.65);
        const count = data.photos[i].palette.length;
        for (let j = 0; j < count; j++) {
          const square = palettes[paletteIndex++];
          square.moveTo(point(p.x + 5 + j * 10, p.y + p.height + 10));
          square.opacity = phaseProgress(pose, 0) * (1 - place);
        }
      });
      const rejected = positions[data.areaCandidate];
      cross[0].setPointsAsCorners([
        point(rejected.x - 4, rejected.y - 5),
        point(rejected.x + 5, rejected.y - 14),
      ]);
      cross[1].setPointsAsCorners([
        point(rejected.x - 4, rejected.y - 14),
        point(rejected.x + 5, rejected.y - 5),
      ]);
      cross.forEach((object) => {
        object.opacity = area * (1 - place);
      });
      plot.dataset.patchMembers = String(data.groups[0].length);
      plot.dataset.disconnected = String(data.diagnostics.disconnectedBlobs);
      scene.render();
    },
    dispose,
  };
}
