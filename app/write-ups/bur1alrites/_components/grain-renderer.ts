import {
  GRAIN_STRENGTH,
  revealGeometry,
  type RevealPoint,
} from "./grain-model";

const vertex = `
  attribute vec2 aPosition;
  varying vec2 vUv;
  void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

const fragment = `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uVideo;
  uniform vec2 uResolution;
  uniform vec2 uCenter;
  uniform float uRadius;
  uniform float uHardness;
  uniform float uTime;
  uniform float uOriginal;

  // Same hash as the projection material; strength is amplified for this demo.
  float grainHash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453 + uTime);
  }
  void main() {
    vec3 source = texture2D(uVideo, vUv).rgb;
    vec2 pixel = vec2(vUv.x, 1.0 - vUv.y) * uResolution;
    float distanceToPointer = distance(pixel, uCenter);
    float innerEdge = mix(0.25, 0.9, uHardness);
    float outerEdge = mix(1.5, 1.05, uHardness);
    float grainMask = smoothstep(uRadius * innerEdge, uRadius * outerEdge, distanceToPointer);
    float grain = (grainHash(floor(pixel)) - 0.5) * ${GRAIN_STRENGTH.toFixed(3)};
    gl_FragColor = vec4(source + grain * grainMask * (1.0 - uOriginal), 1.0);
  }
`;

type Source = HTMLImageElement | HTMLVideoElement;

export function createGrainRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  if (!gl) throw new Error("WebGL unavailable");
  const program = gl.createProgram()!;
  const buffer = gl.createBuffer()!;
  const texture = gl.createTexture()!;
  const shaders: WebGLShader[] = [];
  const destroy = () => {
    shaders.forEach((shader) => gl.deleteShader(shader));
    gl.deleteTexture(texture);
    gl.deleteBuffer(buffer);
    gl.useProgram(null);
    gl.deleteProgram(program);
  };
  try {
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw new Error("Grain shader unavailable");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error("Grain program unavailable");
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const position = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.uniform1i(gl.getUniformLocation(program, "uVideo"), 0);
  } catch (error) {
    destroy();
    throw error;
  }
  const uniforms = Object.fromEntries(
    [
      "uResolution",
      "uCenter",
      "uRadius",
      "uHardness",
      "uTime",
      "uOriginal",
    ].map((name) => [name, gl.getUniformLocation(program, name)]),
  );
  let lastSource: Source | null = null;
  let lastVideoTime = -1;
  return {
    draw(
      source: Source,
      width: number,
      height: number,
      point: RevealPoint,
      seconds: number,
      original: boolean,
      revealScale: number,
      hardness: number,
    ) {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const pixelsWide = Math.round(width * ratio);
      const pixelsHigh = Math.round(height * ratio);
      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
        canvas.width = pixelsWide;
        canvas.height = pixelsHigh;
        gl.viewport(0, 0, pixelsWide, pixelsHigh);
      }
      const videoTime =
        source instanceof HTMLVideoElement ? source.currentTime : -1;
      if (source !== lastSource || videoTime !== lastVideoTime) {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGB,
          gl.RGB,
          gl.UNSIGNED_BYTE,
          source,
        );
        lastSource = source;
        lastVideoTime = videoTime;
      }
      const circle = revealGeometry(width, height, point);
      gl.uniform2f(uniforms.uResolution, width, height);
      gl.uniform2f(uniforms.uCenter, circle.x, circle.y);
      gl.uniform1f(uniforms.uRadius, circle.radius * revealScale);
      gl.uniform1f(uniforms.uHardness, hardness);
      gl.uniform1f(uniforms.uTime, seconds);
      gl.uniform1f(uniforms.uOriginal, Number(original));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy,
  };
}
