# From colour difference to graph link

Scope: replace only `NeighboursDemo` in the Photo Graph write-up. Visitor mode:
Read. The owner selected a fixed worked animation, not adjustable graph controls.

## Direction contract

**THESIS:** Construct a sparse graph from colour differences. The signature moment
removes Performance's nomination of Harbour while the undirected link survives
through Harbour's reverse nomination.

**OWN-WORLD:** Inherit article typography and canvas/ink/muted tokens. Native
Manim geometry uses 1px lines and square endpoints; only local photographs carry
colour. All formulae are LaTeX. No cards, decorative gradients or new typefaces.

**STORY:** Rank, select, weight, merge, test the cutoff boundary, reveal the graph.
Carry the previous distance into the weight input; fade the new result in only
after arrival. Keep the numerical explanation beside the construction.

**FIRST VIEWPORT:** Performance at left, five candidate thumbnails and distances
at right within the diagram, mathematical explanation alongside. A shared playback
rail follows. Stack the explanation beneath the diagram on narrow screens.

**FORM:** Fixed two-dimensional mathematical construction. Positions are not a
colour-space embedding. seed: none (pinned): “fixed worked animation”, “proper
LaTeX”, and the existing monochrome 1px Manim treatment.

**FINISH:** Verify production-rule agreement, exact cutoff equality, actual
intermediate states, interrupted seeks/reset, light/dark desktop/mobile,
keyboard/reduced-motion, no-JavaScript/WebGL failure and native cleanup.

## Motion and mathematical boundaries

The existing AnimationPlayer supplies the only clock. Six stages last 27 seconds:
Rank, Keep, Weight, Link, Cutoff and Graph. No library play loop or independent
wall clock starts. Static holds skip redundant rendering.

Performance (112) and Harbour (27) use the unchanged 4 November fixture. The
production generator verifies default, k=2, exact-equality and tau=15.4 scenarios.
At k=4/tau=16, Performance nominates three candidates. At k=2 it nominates two but
has three undirected links. Harbour nominates Performance at rank two. At exact
cutoff equality the nomination remains, but its zero weight prevents a graph edge.
Below it, nomination also disappears. Final defaults restore 100 nodes/252 links.

Graph generation and typesetting happen once on the server. The client receives
only the selected photos, fixed positions, final edges and small verified traces,
not the full pair matrix. The fixed demonstration ignores other inspectors'
query/configuration changes and never mutates shared context or production.

Maths is pre-rendered as KaTeX HTML/MathML; moving numeric glyphs use native Manim
MathTex and FadeIn. Image overlays preserve original aspect ratios. Native line
and arrowhead paths stay registered rather than using the resource-rebuilding
Arrow update API. The final graph has an HTML/SVG fallback with recorded evidence.

Both illustrations share `manim-math-runtime.ts`: CDN fallback is disabled exactly
once before either starts typesetting. manim-web rejects late MathJax configuration,
so individual scene factories must not repeat that configuration call.
Pixel-coordinate camera dimensions are set before scene resize refreshes native
stroke contexts. Live nomination/degree counts follow the same state as the
geometry; the persistent weight readout shares the result-only fade timing.

The moving value has a canvas-coloured, square backing so it stays legible while
crossing written equations. Inactive MathTex copies move outside the camera:
zero-opacity meshes can otherwise write depth and clip the landed value. Brackets
and arrowhead paths explicitly disable fill. Performance stays labelled through
the local construction; rejected candidates dim after the cutoff is applied.
The mobile rail reclaims unused end padding and centres its first label so the
six stage names fit the narrow reading column without changing the shared player.

## Verification

Local checks on 26 November 2026:

- 54 focused arithmetic, timeline, shared-runtime and LaTeX tests passed, plus two
  targeted ranking/server-rendered-fallback tests. Three unrelated article-copy
  cases in the older inspector unit file were not part of that targeted run.
- The combined desktop/mobile browser run passed 16 cases: the 12 new neighbour
  cases plus the colour scene's reduced-motion and loop/pause regression cases.
  A further six stage/carry capture reruns passed after the glyph-depth correction.
  Both final mobile stage cases also passed after compacting the rail labels;
  adjacent label boxes retain at least 4px clearance at 320px and 390px.
- Light/dark layouts include 320px and 390px mobile widths, no-JavaScript and
  WebGL-denied fallbacks, paused theme changes, interrupted keyboard seeks, actual
  carry/result progression, the reverse nomination and an exact-equality hold.
- TypeScript, scoped ESLint/Prettier and an isolated production build passed.
  The mechanical UI detector reported no findings.
- Independent source review's three findings were resolved; resize probes measured
  1px native strokes at 400×800, 800×400 and 375×700.
- A fresh independent visual review returned **ship**, bounded to rendered-state
  continuity, the main desktop/mobile construction and the updated mobile rail. The general reviewer was
  substituted for the unavailable named motion reviewer; frame pacing and a
  matched temporal reduced-motion comparison were not certified.

The full repository check passes safety/lint/typecheck and remains blocked by
existing formatting in `app/components/projects/project-catalog.ts`,
`app/components/projects/project-preview-controls.tsx` and
`app/components/ui/animation-player.tsx`. No unrelated edits were reformatted.
The old comparison-dependent browser cases were not used as acceptance for this
fixed animation; the MDX article is being edited independently.

Browser artifacts are under `.tmp/neighbours-manim-final/` and
`.tmp/neighbours-manim-polished/`; the final mobile rail captures are in
`.tmp/neighbours-manim-mobile-verified/`. Capture names identify thresholds, not exact
timestamps; each real-playback sample attaches its actual pose. Stills establish
rendered states and ordering, not a device frame-rate guarantee. The unused
upstream `pptxgenjs` export warning is unchanged; production compilation succeeds.

To repeat the primary checks:

```sh
npx vitest run tests/unit/photo-graph-neighbours-animation.test.ts tests/unit/manim-math-runtime.test.ts tests/unit/photo-graph-nomination-semantics.test.ts tests/unit/animation-timeline.test.ts
PORTFOLIO_TEST_PORT=3181 npx playwright test tests/e2e/photo-graph-neighbours-animation.spec.ts
```

No production data, graph settings, image objects, deployment or publication
state changed. No new package was required beyond the already approved Manim pin.
