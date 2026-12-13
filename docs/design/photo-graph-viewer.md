# Photo Graph viewer

## Interaction

At `/projects/photo-graph/experience`, **3D** is on by default. Turn it off
in graph controls for 2D. Homepage and article previews also default to 3D
with a 2D fallback. The admin preview uses 2D. The mode
choice lasts only while the experience is mounted. The standalone route retains
compact controls and an icon-only return link. Its focus-revealed photograph browser
works in both modes and survives renderer loading/fallback without resetting
selection. Shared keyboard browsing is described in
[navigation and previews](navigation-and-previews.md#loading-controls-and-scrolling).

The loading screen shows a thin, square-edged indeterminate bar beneath
**Loading photographs**. It fades away when the graph and renderer load;
reduced motion uses a static indicator and an immediate reveal.

In both modes, hovering a photograph pulls opacity towards its connections
over 280ms. A shared Motion timeline starts at the most distant links, measured
in graph hops, and sweeps inward along every branch. Each link holds its normal
opacity ahead of a moving edge and drops to 3% immediately behind it. Crossings
take 132ms per link and overlap across hops. Links with equally distant ends
split from the middle towards both ends. The selected links briefly gain
opacity, then settle at their normal, uniform strength. Other links settle at
12% of their usual opacity.

Dragging a photograph keeps the wave focused on it until release, even when
the renderer temporarily clears its hover hit. Moving away sends the wave back
out over 200ms after a 60ms allowance for crossing gaps between photos.
Changing targets carries the current bright portions of links along the
shortest paths to the next photograph, including from partway along a link.
Its other connections light outward as the wave reaches it. Reduced motion shows the
final states immediately. Line widths and photograph opacities stay constant.

Canvas and WebGL interpolate the same opacity samples along each hairline.
In both modes, pointer movement tests the photographs directly between the
renderer’s throttled hover checks.

Hover, touch and pinch request the inspector preview (up to 1280px) through the renderer's
existing queue. Only the latest eager preview is retained in 2D; 3D applies its
normal texture budget. Hover alone does not fetch a download.

In 3D, photographs are camera-facing rectangles in an XYZ force simulation:

- Drag empty space to orbit, scroll/pinch to zoom, and right-drag or use two
  fingers to pan.
- Hold **Shift** during a left-mouse camera drag to pan; releasing Shift resumes
  orbit without releasing the mouse. Mid-drag changes are supported without
  changing photograph dragging or Ctrl/Meta-started panning.
- Drag photographs to reposition them; select one for inspection/download.
- **Reset**, beside the top-right compact control, fits the current graph over
  900ms in either mode without changing settings. It remains visible with graph
  controls closed.

Distance settings use world units in 3D, not screen pixels. Reduced motion
disables camera damping/reset animation and pre-settles the initial layout;
there is no automatic orbit. Bounding-sphere collision prevents world-space
intersections, not every screen-space overlap.

Sliders support square-handle dragging, horizontal trackpad scrolling over the
field and keyboard input. Horizontal motion changes the value in the swipe
direction; vertical scrolling/pinch remain native. Track clicks/drags do not
change the value. Control text uses 12px desktop/14px mobile, medium weight,
8px/12px spacing and minimum 32px/44px control rows.

## Inspection

Click or tap a photograph or choose **Open selected photograph**. The graph
springs to the node, or opens immediately with reduced motion. The whole
photograph fits above a 48px bottom bar with Close, resolution, original file
size and **Download Original**. The decoded original replaces the preview in
place. If the request fails the preview stays visible and download is disabled.
Close, Escape or a click outside the photograph and controls reverses the
zoom to the previous view. All exits restore focus.

Wheel, trackpad zoom or spreading two fingers over a photograph reveals the bar
at 60% of the fitted scale, or at the 2D zoom limit for smaller photos. The
photo follows the pointer or moving pinch midpoint with a progressively
stronger pull towards centre. Lifting a finger, decelerating wheel input or
a 60ms pause carries the current velocity into a softer centring spring.
Scroll out or pinch fingers together to pull the photo and bar back towards
the graph. Reverse the gesture before or during settling to reclaim the
same photo. Reduced motion follows direct input and skips the settling motion.

The standalone viewer uses a modal dialog. Embedded inspection stays within
the graph pane and leaves page navigation and scrolling available outside it.
Narrow panes use labelled icon buttons and stacked metadata. The standalone
bar also reserves the device's bottom safe area.

The 2D renderer repaints its nodes and lines
in the dialog using coordinates relative to the pane. The
3D renderer turns a clone of its perspective camera to place the centre of
the whole photo cloud behind the selected photograph. The turn follows zoom
progress. A photo already at the centre keeps the current orientation.
Scrolling or pinching out from a centred 3D photo moves the camera back
without rotating. The live graph continues at that angle, orbiting around
the selected photo. Reversing before centring returns to the previous view.
Both renderers use `inspectFrame` to align the original to the node.
The image queues measure the temporary view every 100ms during motion and
once after settling. Decoded neighbours trigger a redraw even when the
simulation and camera are still.
Normal zoom limits and graph layout survive closing.

## Renderer boundaries

`PhotoGraphCanvas` owns loading, settings and inspection. `PhotoGraph2DRenderer`
and lazily imported `PhotoGraph3DRenderer` own independent mutable graphs and
save numeric camera/layout snapshots in memory across mode switches. Both use
the same payload, links and provider-aware media URLs. If force settings changed
in the other mode, the returning renderer settles/fits the changed layout rather
than freezing old coordinates.

Retained renderers pause the canvas/simulation and any unfinished 2D connection intro
when CSS-hidden, offscreen or in a hidden document. Reappearing resumes the same
renderer, camera and selection without reheating or refetching. Hidden previews
retain their last non-zero viewport rather than refitting to a 1px canvas.

The standalone route and both public previews opt in with `allow3D`. Three.js
and `react-force-graph-3d` load on the client. Switching modes does not refetch
the graph. Disabling 3D aborts texture requests/releases its WebGL context;
the graph library disposes attached scene resources. Unsupported WebGL,
initialization/import failure or context loss restores 2D. The standalone
viewer also shows a retry explanation.

## Rendering budgets and image delivery

These are implementation limits, not measured performance claims:

- 2D images use one five-request queue for initial thumbnails and later upgrades.
  Initial prioritized photographs load at no more than 192px before larger
  visible-image requests begin. Pending upgrades deduplicate by photograph and
  never cancel an active thumbnail; demand is rechecked before upgrades.
- Bounded image concurrency; screen-projected texture demand, limited to a
  3840px longest side and the GPU's limit.
- 48 MiB retained RGBA texture budget. Small background photographs do not reduce
  close-up resolution unless combined demand exceeds it. Under pressure,
  dimensions scale proportionally; superseded textures shrink before upgrades
  and offscreen allocations are evicted.
- Native pixel ratio within a 16-megapixel drawing-buffer budget and native
  WebGL antialiasing. Viewport/density changes resize the buffer; texture requests
  use its actual pixel ratio.
- Resolution tracking uses uploaded dimensions so downscaled textures can
  upgrade after zooming without repeatedly requesting rounded image tiers.
- 3D photograph textures use nearest-neighbour minification/magnification and
  disabled canvas smoothing during preparation. Geometry antialiasing and memory
  limits remain; 2D uses normal smoothing. Inspection retains original resolution.

The 1536/1920/2560/3200/3840px request tiers are 3D-only. Before releasing an app
change depending on them, verify the matching Photo Graph allowlist in
`dextery-infrastructure/cloudflare-assets/worker.mjs`. If publishing is needed,
obtain separate deployment approval and publish the Worker first; an older
allowlist can reject widths and cause fallback to archival originals. Do not
change other projects' transform allowances, routes or private staging.
See [media migration](../photo-graph-r2-migration.md) for delivery and rollback.

## Checks

```bash
npm run test:e2e -- tests/e2e/photo-graph-3d.spec.ts
```

The suite uses intercepted local graph/image fixtures and real Chromium WebGL,
not production services. Crowded-scene cases zoom a foreground photograph with
102 background photographs at normal/Retina density, check uploaded resolution
and retained texture memory, then reset/upgrade without repeated requests.
Other cases cover nearest-neighbour GPU samplers, mid-drag Shift changes
with/without damping, cancelled gestures, touch navigation and responsive controls.
`tests/e2e/photo-graph-keyboard.spec.ts` covers native keyboard browsing, modal
focus recovery, local graph replacement, opt-outs and responsive disclosure
states using intercepted graph/image fixtures. Its embedded test route exists
only in the disposable browser fixture, never in the deployed application.
`tests/e2e/photo-graph-keyboard-layout.spec.ts` checks both-open settings/browsing
hit targets in short viewports and visible focus recovery after resizing an open
inspector, in both renderers. Narrow-view theme checks retain the existing
system-theme behavior rather than expecting manual theme overrides.
`tests/e2e/photo-graph-loading.spec.ts` checks the loading bar and reveal in light,
dark and reduced-motion modes on desktop and mobile.
`tests/e2e/photo-graph-performance.spec.ts` checks retained-canvas suspension,
document visibility, interrupted intros and bounded thumbnail-first requests.
See [test setup](../development.md#tests).
