# Photo Graph colour transformation

Scope: the local animation in the similarity explanation in
`app/write-ups/photo-graph/write-up.mdx`. Visitor mode: Read.

## Direction contract

**THESIS:** Follow one photograph from pixels to mean RGB, D65 CIELAB,
pair-adjusted cylindrical coordinates and a scalar pair score.

**OWN-WORLD:** Inherit the 672px article measure, Red Hat typography and existing
canvas/ink/muted tokens. Photographs and their averaged blocks carry colour;
native manim-web diagrams have calibrated 1px strokes, sharp arrowheads and square
endpoints. No decorative cards, rounded corners or gradients. A slow continuous
3D camera orbit runs at one turn per 96 seconds of active playback.

**STORY:** See the full-image averaging, then follow corresponding coordinates in
a persistent right-hand readout. Harbour enters for the pair-dependent step.
The final readout shows scaled differences and their CIEDE2000 result. Equations
form a continuous written calculation: the same result element moves from the
previous output into the next input only. After the inputs land, the newly
computed output fades in using manim-web's `FadeIn`; it does not fly across the
equation or replace the carried value in flight. Previous lines stay printed.

**FIRST VIEWPORT:** An image/construction on the left, bracketed numeric vector on
the right, then the shared playback rail and an evidence caption. Below 480px the
readout follows the plot, keeping both large enough to read.

**FORM:** Extend Elliot's native animation adapter and shared player.
seed: none (pinned): “1px lines; no round edges; black and white vectors”.

**FINISH:** Check exact endpoints, actual intermediate frames, interrupted seeks,
loop/reset, visibility, keyboard control, reduced motion, light/dark mobile and
desktop layouts, image failure and server-rendered fallback.

## Data and mathematical boundaries

The fixed example uses Performance (112) and Harbour (27) from the unchanged
4 November 2026 worked-example fixture. Only existing local assets are requested.
The full lossless `analysis/112.png` raster supplies the averaging animation.
Opacity-weighted channel sums are aggregated through square blocks with clipped
edge cells; parent blocks retain actual populations rather than averaging block
means. The last block matches the saved full-raster RGB descriptor.

`rgbToLab` and `traceDeltaE2000` are the production mathematical source. The trace
additionally exposes its already-calculated G, adjusted a/chroma and hue values;
neither distance calculation nor persisted graph features change.

In Lab, the diagram's Cartesian coordinates are `[a*, b*, L*]`. Adjustment changes
only a*. Chroma is drawn as radius and hue as an angle in the adjusted plane, not
as a Cartesian third axis. The real small G is not visually amplified. CIEDE2000
is not shown as the straight-line distance between those vectors. Numeric and
spatial interpolation explains endpoints; it does not represent intermediate
algorithm iterations or processing latency.

Plots fit the frozen example rather than the entire nominal colour range.
RGB uses the next 25-unit bound above its largest channel (150 here).
Lab uses the next 20-unit bound above the pair's largest absolute Cartesian
coordinate, including adjusted a* (60 here). All three axes in a representation
share that unit scale. The native perspective camera uses a 42° field of view,
distance 6.5 and 25° elevation. The axis scale remains visible while it orbits.
This is a camera/axis zoom, not an amplification of G or a change to coordinates.

## manim-web runtime

The owner-approved dependency is pinned to `manim-web@0.42.0`. The scene adapter is
dynamically imported only on this article after image decoding. `ThreeDScene`
owns the camera, native lines/arrows, square endpoints and polar construction.
A separate transparent `Scene` renders cached `MathTex` numeric groups over
the semantic equation layout. HTML retains formula context and the accessible
right-hand vector. The image averaging canvas retains the exact domain data.
The previous hand-projected SVG renderer has been removed.

The article imports `color-transform-animation.tsx`, a Server Component wrapper.
It typesets all written mathematics once with strict KaTeX and passes the rendered
HTML/MathML to `color-transform-animation-client.tsx`; KaTeX's JavaScript is not
added to the animation's client bundle. Formula names, primes, powers, radicals,
fractions, modulo, degree symbols, readout labels and the scalar score all use
LaTeX, including the recorded no-JavaScript values. Related substitutions are
separate mathematical groups that wrap on narrow screens without splitting a
radical or fraction. Native glyph slots are remeasured after the web fonts settle.
Equation rows use their natural content height. On resize and font settlement,
the viewport reserves enough room for any single step or the final printed pair,
then keeps that height through every playback stage. Earlier steps scroll away
as the input arrives. This removes the previous fixed 252/280px viewport and
100px row minimums without reserving two tall intermediate steps at mobile widths.
Without JavaScript the equations remain in ordinary document flow.
The animated numeric groups remain native Manim `MathTex`; their carry/fade
timing is unchanged. There is no per-frame LaTeX parsing.

MathTex is prepared once; glyph fitting runs on resize, not every frame.
Visible materials are warmed before playback readiness so cold shader compilation
does not consume the short averaging sequence.
Equation rendering is skipped during static holds while the camera keeps moving.
No library `play()`, `wait()`, ambient wall-clock rotation or built-in player is
started: the existing shared player supplies every timestamp and transition.
Camera pose is derived from that clock, including across loop boundaries.
The primary arrow is composed from persistent native Manim paths: 0.42.0's
`Arrow.putStartAndEndOn()` replaces undisposed child geometry and loses its scene
context. No arrow children are recreated during playback. Stroke units are
calibrated against the graph camera's actual frame width on resize, preserving
1 CSS pixel despite the second scene's independent pixel-coordinate camera.
Theme changes redraw both native scenes even while paused or in reduced motion.
Abort and layout cleanup dispose both WebGL scenes and make late callbacks inert.

MathJax and fonts are npm-bundled; its CDN-script fallback is explicitly disabled.
The SVG-math bundle is substantial and lazy-loaded. WebGL or module-load failure
leaves the original and recorded HTML calculations readable, with playback disabled.
Renderer failure restores the completed numeric vector, visible final score and
ordinary HTML equation slots rather than leaving an incomplete animated state.
manim-web's Three.js 0.186 dependency remains separate from the portfolio's 0.187
renderer; do not override either globally just to deduplicate this illustration.
The upstream optional PowerPoint exporter references undeclared `pptxgenjs`,
causing a webpack development warning. Export is unused; the Turbopack production
build succeeds without installing it or altering the application's bundler config.

## Playback and fallback

The five stages total 16 seconds, plus the shared player's 450ms smooth return.
The player owns the only clock, keyboard stage selection, user pause,
visibility/document gates, and reduced-motion preference. The adapter captures
its current pose for interrupted transitions and holds settled stage selections.
Canvas/Manim/number updates use refs rather than per-frame React state.
The mosaic is prepared once after decoding; canvas DPR is capped at two.
Resize and rendering callbacks become inert during layout cleanup.

Server HTML provides the original, final scaled vector/score, and a native
disclosure containing all recorded endpoints. Image failure preserves those
values and disables playback. Reduced motion displays the completed state and
supports immediate manual stage selection. No per-frame live announcements.

The comparison/graph inspector components, shared player, fixture/original bytes,
other write-ups and production services are not modified by this animation.
Article placement remains authored in MDX.

## Checks

```sh
npx vitest run tests/unit/photo-graph-color-animation.test.ts tests/unit/photo-graph-distance-trace.test.ts tests/unit/animation-timeline.test.ts tests/unit/mdx-math.test.ts
PORTFOLIO_TEST_PORT=3169 npx playwright test tests/e2e/photo-graph-color-animation.spec.ts --output=.tmp/photo-graph-color-animation
```

These are local illustration checks, not a new retrieval evaluation or production
deployment.

Verified locally on 26 November 2026:

- 40 focused unit tests, TypeScript and scoped ESLint/Prettier checks passed.
- All 14 desktop/mobile browser cases passed in the final LaTeX run, including
  capture, WebGL-failure and paused-theme checks. Checks cover exact recorded
  endpoints, actual intermediate playback, carry-before-result ordering, keyboard
  seeks, loop/visibility/user pause, reduced motion and no-JavaScript fallback.
- An isolated production build without production Supabase configuration passed.
- Independent native-geometry probes retained resource identities over 1,201
  frames and measured 1px axis/shaft/tip strokes at desktop and mobile sizes.

Screenshot capture names are progress thresholds, not exact sample timestamps.
Captured frames verify the rendered states; they do not establish a frame-rate
or real-device performance budget. Full repository `npm run check` reaches
formatting but remains blocked by existing formatting in
`project-preview-controls.tsx`, `animation-player.tsx` and the concurrently edited
Photo Graph MDX article; those unrelated edits were left intact.

Spacing follow-up on the same date:

- Removed the fixed equation/row heights; the desktop equation viewport now uses
  138px rather than 252px. Its measured height stays unchanged across all stages.
- All 14 browser cases passed again, with the stage checks covering 320px light,
  390px dark and desktop layouts. Final equations fit completely, and the 320px
  comparison/score readout no longer overflows. Captures are in
  `.tmp/color-transform-spacing-final/`.
- The 40 focused unit tests and scoped ESLint/Prettier checks passed; the UI
  detector returned no findings.
- At this follow-up's check attempt, full `npm run check` stopped at the unrelated
  unescaped apostrophe in `app/components/projects/portfolio-design-examples.tsx`.
  A separate TypeScript run reported the missing `./manim-elliot-scenes` import in
  Elliot's concurrently edited `mathematical-demo.tsx`. Neither file was changed
  for this spacing fix.
