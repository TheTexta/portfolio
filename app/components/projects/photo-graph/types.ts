import type {
  ForceGraphMethods,
  LinkObject,
  NodeObject,
} from "react-force-graph-2d";

import type {
  PhotoGraphRuntimeControls,
  PhotoGraphPayloadLink,
  PhotoGraphPayloadNode,
} from "@/lib/photo-graph/types";
import type { InspectViewRef, ZoomGesture } from "./inspect-view";

type PhotoGraphNodeRuntimeState = {
  image?: HTMLImageElement;
  loadedWidth?: number;
  z?: number;
  vz?: number;
  fz?: number;
};

export type PhotoGraphNode = NodeObject<
  PhotoGraphPayloadNode & PhotoGraphNodeRuntimeState
> &
  PhotoGraphPayloadNode &
  PhotoGraphNodeRuntimeState;

type PhotoGraphLinkBase = {
  source: string | PhotoGraphNode;
  target: string | PhotoGraphNode;
  value: number;
  baseValue: number;
};

export type PhotoGraphLink = LinkObject<PhotoGraphNode, PhotoGraphLinkBase> &
  PhotoGraphLinkBase;

export type PhotoGraphData = {
  nodes: PhotoGraphNode[];
  links: PhotoGraphLink[];
};

export type PhotoGraphInstance = ForceGraphMethods<
  PhotoGraphNode,
  PhotoGraphLink
>;

export type RuntimeForce = Parameters<PhotoGraphInstance["d3Force"]>[1];

export type RectangleCollisionForce = {
  (alpha: number): void;
  initialize: (nodes: PhotoGraphNode[] | ArrayLike<PhotoGraphNode>) => void;
};

export type GraphTransform = { k: number; x: number; y: number };

export type PhotoGraphCanvasProps = {
  allow3D?: boolean;
  controls?: GraphControls;
  defaultControls?: GraphControls;
  forcedDarkMode?: boolean;
  fitToCanvas?: boolean;
  graphUrl?: string;
  onControlsChange?: (controls: GraphControls) => void;
  onPreviewReady?: () => void;
  showControls?: boolean;
  showNavigation?: boolean;
};

export type PhotoGraphRendererProps = {
  graphData: PhotoGraphData;
  dimensions: { width: number; height: number };
  controls: GraphControls;
  activeDarkMode: boolean;
  reducedMotion: boolean;
  onInspect: (node: PhotoGraphNode) => void;
  onZoomInspect?: (node: PhotoGraphNode, gesture: ZoomGesture) => void;
  inspecting: boolean;
  inspectViewRef: InspectViewRef;
  resetViewKey: number;
};

export type GraphControls = PhotoGraphRuntimeControls;

export type GraphSliderConfig = {
  key: Exclude<keyof GraphControls, "hideConnections">;
  label: string;
  min: number;
  max: number;
  scale?: number;
  formatValue: (value: number) => string;
};

export type InspectTarget = {
  id: string;
  gesture?: ZoomGesture;
  w: number;
  h: number;
  originalUrl: string;
  previewUrl: string;
};

export type InspectMetadata = {
  resolution: { width: number; height: number } | null;
  sizeMb: number | null;
  downloadUrl: string | null;
  filename: string;
  status: "loading" | "ready" | "error";
};

export function toPhotoGraphData(
  payload: Readonly<{
    nodes: PhotoGraphPayloadNode[];
    links: PhotoGraphPayloadLink[];
  }>,
): PhotoGraphData {
  return {
    nodes: payload.nodes.map((node) => ({ ...node })),
    links: payload.links.map((link) => ({ ...link })),
  };
}
