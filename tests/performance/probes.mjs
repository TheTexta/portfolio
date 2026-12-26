export function installProbes() {
  const contexts = new Set();
  const owned = new WeakSet();
  const draws = new WeakMap();
  const camera = new WeakMap();
  const placeholders = new WeakMap();
  const work = { cards: 0, sections: 0, webgl: 0, images: 0, clears: 0 };
  const bounds = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    if (["landing-page", "about", "projects", "contact"].includes(this.id))
      work.sections++;
    if (this.hasAttribute("data-card-key") && this.closest(".project-rail"))
      work.cards++;
    return bounds.call(this);
  };

  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const gl = getContext.apply(this, args);
    if (args[0] === "webgl2" && gl && !owned.has(this)) {
      contexts.add(new WeakRef(gl));
      owned.add(this);
    }
    return gl;
  };
  const matrices = new WeakSet();
  const gl = WebGL2RenderingContext.prototype;
  const location = gl.getUniformLocation;
  gl.getUniformLocation = function (program, name) {
    const result = location.call(this, program, name);
    if (result && name === "modelViewMatrix") matrices.add(result);
    return result;
  };
  const matrix = gl.uniformMatrix4fv;
  gl.uniformMatrix4fv = function (...args) {
    if (matrices.has(args[0])) camera.set(this.canvas, args[2][14]);
    return matrix.apply(this, args);
  };

  function observe(prototype, method, counter, mode) {
    const original = prototype[method];
    prototype[method] = function (...args) {
      const canvas = this.canvas;
      if (
        draws.has(canvas) ||
        canvas.closest?.(`[data-graph-mode="${mode}"]`)
      ) {
        work[counter]++;
        if (counter === "clears") placeholders.set(canvas, 0);
        else {
          if (mode === "2d") camera.set(canvas, this.getTransform().a);
          draws.set(canvas, (draws.get(canvas) ?? 0) + 1);
        }
      }
      return original.apply(this, args);
    };
  }
  for (const method of [
    "drawArrays",
    "drawElements",
    "drawArraysInstanced",
    "drawElementsInstanced",
  ])
    observe(WebGL2RenderingContext.prototype, method, "webgl", "3d");
  observe(CanvasRenderingContext2D.prototype, "drawImage", "images", "2d");
  observe(CanvasRenderingContext2D.prototype, "clearRect", "clears", "2d");
  function visiblePlaceholder(context, x, y, width, height) {
    const { a, d, e, f } = context.getTransform();
    return (
      x * a + e < context.canvas.width &&
      y * d + f < context.canvas.height &&
      (x + width) * a + e > 0 &&
      (y + height) * d + f > 0
    );
  }
  const fill = CanvasRenderingContext2D.prototype.fillRect;
  CanvasRenderingContext2D.prototype.fillRect = function (x, y, width, height) {
    const canvas = this.canvas;
    if (
      placeholders.has(canvas) &&
      visiblePlaceholder(this, x, y, width, height)
    )
      placeholders.set(canvas, placeholders.get(canvas) + 1);
    return fill.call(this, x, y, width, height);
  };

  window.probe = {
    work,
    placeholders,
    draws,
    camera,
    contexts,
    async sample(frames = 30) {
      const before = { ...work };
      for (let i = 0; i < frames; i++) await new Promise(requestAnimationFrame);
      return Object.fromEntries(
        Object.entries(work).map(([key, n]) => [key, n - before[key]]),
      );
    },
  };
}
