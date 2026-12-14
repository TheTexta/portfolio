import { printGeometry, treatments, type Mode } from "./demo-model";

const vertex = `#version 300 es
uniform vec2 uVisibleArea;
out vec2 vUv;
out vec2 vScreenUv;
void main() {
  vec2 uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = (uv - 0.5) * uVisibleArea + 0.5;
  vScreenUv = vec2(uv.x, 1.0 - uv.y);
  gl_Position = vec4(2.0 * uv - 1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
#define varying in
out vec4 inkColor;
#define gl_FragColor inkColor
`;

const base = "/projects/anya-kasuri/write-up/";

export async function createPrint(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const image = new Image();
  image.src = base + "portfolio-wordmark.svg";
  signal.addEventListener("abort", () => image.removeAttribute("src"), {
    once: true,
  });
  const [response] = await Promise.all([
    fetch(base + "folded-stripes.frag", { signal }),
    image.decode(),
  ]);
  if (!response.ok) throw Error("Missing print shader");
  const source = await response.text();
  signal.throwIfAborted();

  const mask = document.createElement("canvas");
  mask.width = 1640;
  mask.height = 292;
  const context = mask.getContext("2d");
  if (!context) throw Error("Missing mask context");
  context.drawImage(image, 0, 0, mask.width, mask.height);

  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
  });
  if (!gl) throw Error("WebGL2 unavailable");
  const programs: WebGLProgram[] = [];
  const texture = gl.createTexture();
  if (!texture) throw Error("Missing mask texture");
  const dispose = () => {
    gl.useProgram(null);
    programs.forEach((program) => gl.deleteProgram(program));
    gl.deleteTexture(texture);
  };

  const compile = (type: number, code: string) => {
    const shader = gl.createShader(type);
    if (!shader) throw Error("Could not allocate shader");
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw Error(log ?? "Could not compile shader");
    }
    return shader;
  };

  const link = (defines: string) => {
    const program = gl.createProgram();
    if (!program) throw Error("Could not allocate program");
    programs.push(program);
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment + defines + source],
    ] as const) {
      const part = compile(type, code);
      gl.attachShader(program, part);
      gl.deleteShader(part);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(program) ?? "Could not link print");
    const uniform = (key: string) => gl.getUniformLocation(program, key);
    gl.useProgram(program);
    gl.uniform1i(uniform("uLettering"), 0);
    gl.uniform1f(uniform("uScroll"), 0);
    gl.uniform1f(uniform("uNameSweep"), 0);
    return {
      program,
      time: uniform("uTime"),
      seed: uniform("uFoldSeed"),
      visible: uniform("uVisibleArea"),
      buffer: uniform("uBufferSize"),
      heading: uniform("uHeadingRect"),
      pointer: uniform("uPointer"),
      hover: uniform("uHover"),
    };
  };

  try {
    const stripes = link("");
    const marble = link("#define MARBLED_INK\n#define DISC_FINISH\n");
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (const param of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, param, gl.LINEAR);
    for (const param of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, param, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
    let first = true;
    return {
      dispose,
      draw(
        time: number,
        mode: Mode,
        name: boolean,
        pointer: { x: number; y: number } | null,
      ) {
        const { width, height } = canvas;
        const { visible, bufferHeight, heading } = printGeometry(
          width,
          height,
          name,
        );
        const u = mode === "stripes" ? stripes : marble;
        gl.viewport(0, 0, width, height);
        gl.useProgram(u.program);
        gl.uniform1f(u.time, time);
        gl.uniform4fv(u.seed, treatments[mode].seed);
        gl.uniform2f(u.visible, 1, visible);
        gl.uniform2f(u.buffer, width, bufferHeight);
        gl.uniform4fv(u.heading, heading);
        gl.uniform2f(
          u.pointer,
          pointer?.x ?? 0.5,
          0.5 + (0.5 - (pointer?.y ?? 0.5)) * visible,
        );
        gl.uniform1f(u.hover, pointer ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (first && gl.getError() !== gl.NO_ERROR)
          throw Error("Could not draw print");
        first = false;
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
