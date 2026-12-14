export function filmLayout(a: number, b: number) {
  const smaller = Math.min(a, b);
  return smaller < 1 || Math.max(a, b) > 2 * smaller ? "stack" : "row";
}

const marble = [-0.62, 0.23, 0.63, -0.2];
export const treatments = {
  stripes: {
    label: "Stripes",
    caption: "The original folded stripes.",
    seed: [0, 0, 0, 0],
    rate: 0.0005,
  },
  slow: {
    label: "Marbling · 1×",
    caption: "The marbled print at the earlier speed.",
    seed: marble,
    rate: 0.0005,
  },
  fast: {
    label: "Marbling · 2×",
    caption: "The marbled print at the final speed.",
    seed: marble,
    rate: 0.001,
  },
};
export type Mode = keyof typeof treatments;

export function advance(time: number, mode: Mode, elapsed: number) {
  return time + Math.min(100, Math.max(0, elapsed)) * treatments[mode].rate;
}

export function drawingSize(width: number, height: number, dpr: number) {
  if (width <= 0 || height <= 0) return null;
  const w = Math.max(1, Math.min(1344, Math.round(width * Math.min(dpr, 2))));
  return { width: w, height: Math.max(1, Math.round((w * height) / width)) };
}

export function printGeometry(width: number, height: number, name: boolean) {
  const visible = Math.min(1, ((682 / 1200) * height) / width);
  const n = (((0.835 * width) / height) * 203.688) / 1143.5;
  return {
    visible,
    bufferHeight: height / visible,
    heading: [name ? 0.0825 : 2, (1 - n) / 2, 0.835, n],
  };
}
