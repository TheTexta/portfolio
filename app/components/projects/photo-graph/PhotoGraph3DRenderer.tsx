"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import ForceGraph3D, { type ForceGraphMethods } from "react-force-graph-3d";
import {
  Matrix4,
  PerspectiveCamera,
  Raycaster,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
} from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { animate } from "framer-motion";

import {
  computePhotoGraphLinkDistance,
  computePhotoGraphLinkStrength,
  getPhotoGraphLinkValue,
} from "@/lib/photo-graph/force-graph";
import { createSphereCollideForce } from "@/lib/photo-graph/sphere-collision";
import { GRAPH_CONFIG, PHOTO_GRAPH_ALPHA_DECAY } from "./config";
import type {
  PhotoGraphData,
  PhotoGraphLink,
  PhotoGraphNode,
  PhotoGraphRendererProps,
} from "./types";
import {
  createThreeDRendererData,
  snapshotPositions,
  type PhotoGraphViewSnapshot,
  photoGraphForceSettingsKey,
  fitPhotoGraph3DView,
} from "./view-state";
import { usePhotoGraphTextures } from "./usePhotoGraphTextures";
import { observeProjectVisibility } from "../observe-project-visibility";
import { usePhotoGraphHover } from "./usePhotoGraphHover";
import { LINK_CUT, LINK_STOPS } from "./link-flow";
import { usePhotoGraphZoomInspect } from "./usePhotoGraphZoomInspect";
import { wheelPixels } from "./inspect-view";
import { photoGraphRenderPixelRatio } from "./render-quality";
import { attachPhotoGraphPanModifier } from "./drag-pan-modifier";

const EMPTY_GRAPH: PhotoGraphData = { nodes: [], links: [] };
const RENDERER_CONFIG = { antialias: true, alpha: false };

export type PhotoGraph3DRendererProps = PhotoGraphRendererProps & {
  snapshot: PhotoGraphViewSnapshot | null;
  onSaveSnapshot: (snapshot: PhotoGraphViewSnapshot) => void;
  onFailure: () => void;
};

export default function PhotoGraph3DRenderer({
  graphData: sourceData,
  dimensions,
  controls,
  activeDarkMode,
  reducedMotion,
  onInspect,
  onZoomInspect,
  inspecting,
  inspectViewRef,
  snapshot,
  onSaveSnapshot,
  resetViewKey,
  onFailure,
}: PhotoGraph3DRendererProps) {
  const graphRef = useRef<
    ForceGraphMethods<PhotoGraphNode, PhotoGraphLink> | undefined
  >(undefined);
  const restoredSnapshot = useMemo(
    () => (snapshot?.data === sourceData ? snapshot : null),
    [snapshot, sourceData],
  );
  const data = useMemo(
    () => createThreeDRendererData(sourceData, restoredSnapshot),
    [sourceData, restoredSnapshot],
  );
  const spritesRef = useRef(new Map<string, Sprite>());
  const rootRef = useRef<HTMLDivElement>(null);
  const invalidate = useCallback(() => {
    const pass = graphRef.current?.postProcessingComposer().passes[0];
    if (pass) pass.enabled = true;
  }, []);
  const pickPhoto = (camera: PerspectiveCamera, x: number, y: number) => {
    const ray = new Raycaster();
    ray.setFromCamera(
      new Vector2(
        (2 * x) / dimensions.width - 1,
        1 - (2 * y) / dimensions.height,
      ),
      camera,
    );
    const hit = ray.intersectObjects(
      [...spritesRef.current.values()],
      false,
    )[0];
    if (!hit) return null;
    const node = data.nodes.find(
      (item) => spritesRef.current.get(item.id) === hit.object,
    );
    return node ? { node, hit } : null;
  };
  const { touchPreview, onNodeClick } = usePhotoGraphZoomInspect(
    rootRef,
    onZoomInspect,
    onInspect,
    (x, y, touch) => {
      const graph = graphRef.current;
      const camera = graph?.camera();
      if (!graph || !(camera instanceof PerspectiveCamera)) return null;
      const orbit = graph.controls() as OrbitControls;
      if (!touch && (!orbit.enabled || !orbit.enableZoom)) return null;
      const photo = pickPhoto(camera, x, y);
      if (!photo) return null;
      const { node, hit } = photo;
      const depth = -hit.point.clone().applyMatrix4(camera.matrixWorldInverse)
        .z;
      if (depth <= camera.near || depth >= camera.far) return null;
      const focal =
        dimensions.height /
        (2 * Math.tan((camera.getEffectiveFOV() * Math.PI) / 360));
      // Orbit's normal centre dolly can move a peripheral sprite out from under
      // the pointer. Aim this wheel step at the hit plane instead.
      return {
        node,
        scale: focal / depth,
        wheelFactor: (event) =>
          0.95 ** (wheelPixels(event) * 0.01 * orbit.zoomSpeed),
        pinch(scale, x, y) {
          const distance = focal / Math.max(0.001, scale);
          const forward = camera.getWorldDirection(new Vector3());
          const offset = new Vector3(
            dimensions.width / 2 - x,
            y - dimensions.height / 2,
            0,
          )
            .multiplyScalar(distance / focal)
            .applyQuaternion(camera.quaternion);
          orbit.target.copy(hit.point).add(offset);
          camera.position
            .copy(orbit.target)
            .addScaledVector(forward, -distance);
          orbit.update();
        },
        beforeNativeZoom() {
          const forward = camera.getWorldDirection(new Vector3());
          orbit.target.copy(camera.position).addScaledVector(forward, depth);
          orbit.zoomToCursor = true;
          const restore = () => {
            orbit.zoomToCursor = false;
            orbit.removeEventListener("end", restore);
          };
          orbit.addEventListener("end", restore);
        },
      };
    },
  );
  const {
    hovered,
    getLinkStops,
    onNodeHover,
    onNodeDrag,
    onNodeDragEnd,
    pointerHandlers,
  } = usePhotoGraphHover(
    data,
    reducedMotion,
    (x, y) => {
      const camera = graphRef.current?.camera();
      return camera instanceof PerspectiveCamera && !inspecting
        ? (pickPhoto(camera, x, y)?.node ?? null)
        : null;
    },
    invalidate,
  );
  const [ready, setReady] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const configuredRef = useRef<string | null>(null);
  const initializedCameraRef = useRef(false);
  const resetRef = useRef(resetViewKey);
  const resetAnimationRef = useRef<ReturnType<typeof animate> | null>(null);
  const forceSettings = photoGraphForceSettingsKey(controls);
  const retainLayout = restoredSnapshot?.forceSettings === forceSettings;
  const [visible, setVisible] = useState(false);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return observeProjectVisibility(root, setVisible);
  }, []);

  const { inspection, refresh, schedule } = usePhotoGraphTextures({
    graphRef,
    invalidate,
    hovered: touchPreview ?? hovered,
    nodes: data.nodes,
    spritesRef,
    dimensions,
    enabled: ready && visible,
  });

  // The graph's frame loop also drives damping, hit tests and tooltips.
  // Skip just the scene pass between changes, leaving inspection independent.
  useLayoutEffect(() => {
    const graph = graphRef.current;
    if (!ready || !graph) return;
    const scene = graph.scene();
    const pass = graph.postProcessingComposer().passes[0];
    if (!pass || !("isRenderPass" in pass)) return;
    const afterRender = scene.onAfterRender;
    scene.onAfterRender = function (...args) {
      if (args[2] === graph.camera()) pass.enabled = false;
      afterRender.apply(this, args);
    };
    const orbit = graph.controls() as OrbitControls;
    orbit.addEventListener("change", invalidate);
    const resize = new MutationObserver(invalidate);
    resize.observe(graph.renderer().domElement, {
      attributeFilter: ["width", "height"],
    });
    invalidate();
    return () => {
      resize.disconnect();
      orbit.removeEventListener("change", invalidate);
      scene.onAfterRender = afterRender;
      pass.enabled = true;
    };
  }, [ready, invalidate]);

  useEffect(() => {
    // The graph batches background and link property updates asynchronously.
    const frame = requestAnimationFrame(invalidate);
    return () => cancelAnimationFrame(frame);
  }, [activeDarkMode, controls.hideConnections, invalidate]);

  useLayoutEffect(() => {
    const graph = graphRef.current;
    if (!graph || !ready) return;
    if (visible && !inspecting) {
      invalidate();
      graph.resumeAnimation();
      return;
    }
    resetAnimationRef.current?.stop();
    resetAnimationRef.current = null;
    const orbit = graph.controls() as OrbitControls;
    orbit.enableDamping = !reducedMotion;
    graph.pauseAnimation();
  }, [inspecting, ready, reducedMotion, visible, invalidate]);

  useImperativeHandle(
    inspectViewRef,
    () => (id, invalidate) => {
      const graph = graphRef.current;
      const source = graph?.camera();
      const sprite = spritesRef.current.get(id);
      if (!graph || !(source instanceof PerspectiveCamera) || !sprite)
        return null;
      const renderer = graph.renderer();
      const camera = source.clone();
      camera.updateMatrixWorld();
      const point = sprite.getWorldPosition(new Vector3());
      const projected = point.clone().project(camera);
      if (projected.z < -1 || projected.z > 1) return null;
      const forward = camera.getWorldDirection(new Vector3());
      const start = camera.quaternion.clone();
      const centre = new Vector3();
      const position = new Vector3();
      for (const photo of spritesRef.current.values()) {
        centre.add(photo.getWorldPosition(position));
      }
      centre.divideScalar(spritesRef.current.size);
      const end = start.clone();
      if (centre.distanceToSquared(point) > 1e-8) {
        // Match OrbitControls' world-up basis so resuming cannot undo a roll.
        end.setFromRotationMatrix(
          new Matrix4().lookAt(point, centre, camera.up),
        );
      }
      const depth = point.clone().sub(camera.position).dot(forward);
      const focal = 0.5 / Math.tan((camera.getEffectiveFOV() * Math.PI) / 360);
      const offsetX = projected.x * camera.aspect;
      return {
        surface: renderer.domElement,
        refreshImages: () => refresh.current?.(),
        dispose() {
          inspection.current = null;
          refresh.current?.();
        },
        origin: (width, height) => ({
          x: (width + offsetX * height) / 2,
          y: ((1 - projected.y) * height) / 2,
          scale: (height * focal) / depth,
        }),
        paint({ width, height, x, y, scale, zoom, pullingBack }) {
          if (
            !renderer.domElement.isConnected ||
            renderer.getContext().isContextLost()
          )
            return;
          // Rotate around the photograph, then invert its projection in that
          // basis so the sprite stays exactly under the original, even on reversal.
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          camera.quaternion.slerpQuaternions(
            start,
            end,
            pullingBack ? 1 : Math.max(0, Math.min(1, zoom)),
          );
          camera.position
            .set(width / 2 - x, y - height / 2, height * focal)
            .multiplyScalar(1 / scale)
            .applyQuaternion(camera.quaternion)
            .add(point);
          if (pullingBack && zoom === 0) {
            // Commit only the completed exit. Clear any residual pan/orbit
            // inertia before handing the final frame to the live controls.
            const orbit = graph.controls() as OrbitControls;
            const damping = orbit.enableDamping;
            orbit.enableDamping = false;
            orbit.update();
            orbit.enableDamping = damping;
            source.position.copy(camera.position);
            orbit.target.copy(point);
            orbit.update();
          }
          inspection.current = { camera, id, invalidate };
          renderer.render(graph.scene(), camera);
        },
      };
    },
    [inspection, refresh],
  );

  const nodeObject = useCallback((node: PhotoGraphNode) => {
    let sprite = spritesRef.current.get(node.id);
    if (!sprite) {
      sprite = new Sprite(
        new SpriteMaterial({
          color: 0x888888,
          alphaTest: 0.01,
          toneMapped: false,
        }),
      );
      // three-forcegraph draws links at order 10. Paint sprites afterwards so
      // even a coplanar link can only change pixels outside the photographs.
      sprite.renderOrder = 11;
      sprite.scale.set(node.w, node.h, 1);
      spritesRef.current.set(node.id, sprite);
    }
    return sprite;
  }, []);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    const collision = createSphereCollideForce(
      controls.collidePad,
      controls.collideBoxScale,
      controls.collideStrength,
      controls.collideIterations,
    );
    graph.d3Force("collide", collision);
    const link = graph.d3Force("link");
    link?.distance((edge: PhotoGraphLink) =>
      computePhotoGraphLinkDistance(
        edge,
        GRAPH_CONFIG.distMin * controls.distMinMult,
        GRAPH_CONFIG.distMax * controls.distMaxMult,
      ),
    );
    link?.strength(computePhotoGraphLinkStrength);
    graph
      .d3Force("charge")
      ?.strength(GRAPH_CONFIG.charge * controls.chargeMult);
    const changed =
      configuredRef.current !== null && configuredRef.current !== forceSettings;
    configuredRef.current = forceSettings;
    if (changed) {
      graph.d3ReheatSimulation();
    }
    let disposed = false;
    queueMicrotask(() => {
      if (!disposed) {
        setReady(true);
        if (changed) setInteracted(true);
      }
    });
    return () => {
      disposed = true;
    };
  }, [
    controls.collidePad,
    controls.collideBoxScale,
    controls.collideStrength,
    controls.collideIterations,
    controls.distMinMult,
    controls.distMaxMult,
    controls.chargeMult,
    forceSettings,
  ]);

  const fitView = useCallback(
    (duration = 0) => {
      const graph = graphRef.current;
      const camera = graph?.camera();
      if (!graph || !(camera instanceof PerspectiveCamera)) return;
      const view = fitPhotoGraph3DView(
        data.nodes,
        dimensions.width / dimensions.height,
        camera.fov,
      );
      if (!view) return;
      resetAnimationRef.current?.stop();
      resetAnimationRef.current = null;
      const orbit = graph.controls() as OrbitControls;
      orbit.enableDamping = !reducedMotion;
      if (!duration) {
        graph.cameraPosition(view.camera, view.target, 0);
        return;
      }
      const fromCamera = camera.position.clone();
      const fromTarget = orbit.target.clone();
      orbit.enableDamping = false;
      resetAnimationRef.current = animate(0, 1, {
        duration: duration / 1000,
        ease: [0.22, 1, 0.36, 1],
        onUpdate: (progress) => {
          camera.position.lerpVectors(fromCamera, view.camera, progress);
          orbit.target.lerpVectors(fromTarget, view.target, progress);
          orbit.update();
        },
        onComplete: () => {
          orbit.enableDamping = !reducedMotion;
          resetAnimationRef.current = null;
        },
      });
    },
    [data.nodes, dimensions.width, dimensions.height, reducedMotion],
  );

  useEffect(() => {
    if (resetRef.current === resetViewKey) return;
    resetRef.current = resetViewKey;
    fitView(reducedMotion ? 0 : GRAPH_CONFIG.resetViewDurationMs);
  }, [resetViewKey, fitView, reducedMotion]);

  useLayoutEffect(() => {
    const graph = graphRef.current;
    if (!ready || !graph) return;
    let resolutionQuery: MediaQueryList | undefined;
    const updateResolution = () => {
      const dpr = window.devicePixelRatio || 1;
      const pixelRatio = photoGraphRenderPixelRatio(
        dimensions.width,
        dimensions.height,
        dpr,
      );
      const renderer = graph.renderer();
      const composer = graph.postProcessingComposer();
      const currentSize = renderer.getSize(new Vector2());
      // Lower density before changing dimensions. Cover both axes' old/new
      // maxima so canvas width/height setters cannot briefly over-allocate.
      const transitionRatio = Math.min(
        renderer.getPixelRatio(),
        photoGraphRenderPixelRatio(
          Math.max(currentSize.x, dimensions.width),
          Math.max(currentSize.y, dimensions.height),
          pixelRatio,
        ),
      );
      if (renderer.getPixelRatio() !== transitionRatio) {
        renderer.setPixelRatio(transitionRatio);
        composer.setPixelRatio(transitionRatio);
      }
      if (
        currentSize.x !== dimensions.width ||
        currentSize.y !== dimensions.height
      ) {
        renderer.setSize(dimensions.width, dimensions.height);
        composer.setSize(dimensions.width, dimensions.height);
      }
      if (pixelRatio !== transitionRatio) {
        renderer.setPixelRatio(pixelRatio);
        composer.setPixelRatio(pixelRatio);
      }
      schedule.current?.();
      resolutionQuery?.removeEventListener("change", updateResolution);
      resolutionQuery = window.matchMedia(`(resolution: ${dpr}dppx)`);
      resolutionQuery.addEventListener("change", updateResolution);
    };
    updateResolution();
    window.addEventListener("resize", updateResolution);
    return () => {
      resolutionQuery?.removeEventListener("change", updateResolution);
      window.removeEventListener("resize", updateResolution);
    };
  }, [ready, dimensions.width, dimensions.height, schedule]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!ready || !graph) return;
    const renderer = graph.renderer();
    const orbit = graph.controls() as OrbitControls;
    orbit.enableDamping = !reducedMotion;
    orbit.autoRotate = false;
    const stopReset = () => {
      resetAnimationRef.current?.stop();
      resetAnimationRef.current = null;
      orbit.enableDamping = !reducedMotion;
    };
    if (reducedMotion) stopReset();
    orbit.addEventListener("start", stopReset);
    const canvas = renderer.domElement;
    const detachPanModifier = attachPhotoGraphPanModifier(orbit, canvas);
    const contextLost = (event: Event) => {
      if (!canvas.isConnected) return;
      event.preventDefault();
      onFailure();
    };
    canvas.addEventListener("webglcontextlost", contextLost);
    return () => {
      detachPanModifier();
      stopReset();
      orbit.removeEventListener("start", stopReset);
      canvas.removeEventListener("webglcontextlost", contextLost);
    };
  }, [ready, reducedMotion, onFailure]);

  useLayoutEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    const renderer = graph.renderer();
    return () => {
      const orbit = graph.controls() as OrbitControls;
      const saved = {
        data: sourceData,
        positions: snapshotPositions(data.nodes),
        camera: { ...graph.camera().position },
        target: { ...orbit.target },
        forceSettings,
      };
      // The wrapper owns scene/material/renderer disposal. Release only the
      // owned WebGL context, after React's Strict Mode replay has had a chance
      // to reconnect the canvas. Do not call the private graph destructor.
      queueMicrotask(() => {
        if (!renderer.domElement.isConnected) {
          onSaveSnapshot(saved);
          renderer.forceContextLoss();
        }
      });
    };
  }, [data, onSaveSnapshot, sourceData, forceSettings]);

  const handleEngineStop = useCallback(() => {
    invalidate();
    schedule.current?.();
    const graph = graphRef.current;
    if (
      !ready ||
      !graph ||
      initializedCameraRef.current ||
      !data.nodes.length ||
      !Number.isFinite(data.nodes[0].x)
    )
      return;
    initializedCameraRef.current = true;
    if (restoredSnapshot && retainLayout) {
      const camera = restoredSnapshot.camera;
      const target = restoredSnapshot.target ?? { x: 0, y: 0, z: 0 };
      graph.cameraPosition(
        { ...camera, z: camera.z ?? 0 },
        { ...target, z: target.z ?? 0 },
        0,
      );
    } else {
      fitView();
    }
  }, [
    ready,
    data.nodes,
    restoredSnapshot,
    retainLayout,
    fitView,
    invalidate,
    schedule,
  ]);

  // The default renderer shares materials by colour, but equal-weight links
  // can have different hover states. Keep one material per renderer link.
  const materials = useRef(new WeakMap<PhotoGraphLink, ShaderMaterial>());
  const linkMaterial = useCallback(
    (link: PhotoGraphLink) => {
      let material = materials.current.get(link);
      if (!material) {
        material = new ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: {
            ink: { value: 0 },
            strength: { value: 1 },
            stops: { value: getLinkStops(link) },
          },
          // ForceGraph's straight hairlines have two vertices: source, target.
          // Interpolate alpha on that same line without changing its geometry.
          vertexShader: `
            varying float along;
            void main() {
              along = float(gl_VertexID);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            varying float along;
            uniform float ink, strength;
            uniform float stops[${LINK_STOPS}];
            void main() {
              float p = clamp(along, 0.0, 1.0) * ${LINK_STOPS - 1}.0;
              int i = min(int(p), ${LINK_STOPS - 2});
              float t = p - float(i);
              if (abs(stops[i+1] - stops[i]) > ${LINK_CUT}) t = step(0.5, t);
              float alpha = mix(stops[i], stops[i+1], t);
              gl_FragColor = vec4(vec3(ink), strength * alpha);
            }
          `,
        });
        material.onBeforeRender = function () {
          this.uniforms.stops.value = getLinkStops(link);
        };
        materials.current.set(link, material);
      }
      material.uniforms.ink.value = activeDarkMode ? 1 : 0;
      material.uniforms.strength.value =
        getPhotoGraphLinkValue(link) * (activeDarkMode ? 0.72 : 1);
      return material;
    },
    [activeDarkMode, getLinkStops],
  );
  const linkVisibility = useCallback(
    (link: PhotoGraphLink) =>
      !controls.hideConnections && getPhotoGraphLinkValue(link) > 0,
    [controls.hideConnections],
  );

  return (
    <div
      ref={rootRef}
      className="size-full"
      data-graph-mode="3d"
      {...pointerHandlers}
    >
      <ForceGraph3D
        ref={graphRef}
        graphData={ready ? data : EMPTY_GRAPH}
        width={dimensions.width}
        height={dimensions.height}
        backgroundColor={activeDarkMode ? "#000000" : "#ffffff"}
        controlType="orbit"
        rendererConfig={RENDERER_CONFIG}
        showNavInfo={false}
        numDimensions={3}
        nodeThreeObject={nodeObject}
        nodeLabel={() => ""}
        linkMaterial={linkMaterial}
        linkVisibility={linkVisibility}
        linkWidth={0}
        d3AlphaMin={0}
        d3AlphaDecay={PHOTO_GRAPH_ALPHA_DECAY}
        warmupTicks={
          retainLayout
            ? 0
            : reducedMotion
              ? GRAPH_CONFIG.settleTicks
              : GRAPH_CONFIG.warmupTicks
        }
        cooldownTicks={
          retainLayout && !interacted
            ? 0
            : reducedMotion
              ? 60
              : GRAPH_CONFIG.settleTicks - GRAPH_CONFIG.warmupTicks
        }
        cooldownTime={Infinity}
        onEngineStop={handleEngineStop}
        onEngineTick={handleEngineStop}
        onNodeDrag={(node) => {
          invalidate();
          setInteracted(true);
          onNodeDrag(node);
        }}
        onNodeDragEnd={onNodeDragEnd}
        onNodeHover={onNodeHover}
        onNodeClick={onNodeClick}
        showPointerCursor={(object) => Boolean(object && "sourceUrl" in object)}
      />
    </div>
  );
}
