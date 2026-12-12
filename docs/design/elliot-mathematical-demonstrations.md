# Elliot: vectors and colour neighbourhoods

Scope: two additional demonstrations on `/write-ups/elliot-mairet`. The original
[palette animation](elliot-palette-animation.md) remains in the article and its
recordings/assets are unchanged. Visitor mode: Read.

## Presentation and playback

The demonstrations extend the current Photo Graph treatment: native Manim
constructions with 1px monochrome lines, square endpoints, real photographs and
swatches, and server-rendered LaTeX/MathML beside the diagram. When the figure is
narrower than 600px, the calculation follows the diagram. The shared `AnimationPlayer` is the only clock;
manual stages settle at their endpoints and interrupted seeks start from the
currently rendered pose. Carried numeric values arrive before the new result fades
in. The diagrams do not represent processing latency.

The vector demonstration has Pixels, MMCQ, OKLab, Select, Assign and Weight stages.
It starts with the intact photograph and marks one actual gold pixel at (181, 55)
in the 256×171 analysis raster. A thin square-cornered leader connects that marker
to a separate enlarged swatch and its RGB values below the image. The photograph
is never partly pixelated or covered by a display-sample mosaic. RGB
[206, 160, 30] persists into the outlined candidate and then its outlined OKLab
point; it is not an unexplained final swatch supplied at the start. The second
stage labels the 64-colour grid **“candidate colours — not the final palette”**.
MMCQ acts on all 43,776 pixels, not just that highlighted pixel or the display
blocks. No five-swatch palette appears before the Select stage.
The sequence then plots the candidates in three-dimensional OKLab, reveals the
five real selected vectors in order, illustrates final nearest-vector pixel
assignment, and calculates population weights. Axes share the same world-unit
scale; their displayed ranges differ. Candidate and sample squares carry their
real colours. It is not a k-means animation or a recorded sequence of median-cut
box splits.

The focal motion is photograph → one pixel’s RGB → candidate colours → OKLab.
The source marker, leader and pixel callout retire during the initial quarter of the
MMCQ handoff, before the photograph contracts and the candidate grid arrives; the
photograph contracts into a source thumbnail as the same outlined gold colour
enters colour space. Only the shared clock drives these bounded opacity and
position changes; no runtime sampling or additional rendering loop is introduced.
Future equation inputs remain hidden with their rows; they must not leak into
the opening as unexplained duplicate RGB values.

The neighbourhood demonstration has Palettes, Compare, Group, Area, Place and
Finish stages. Nine real photographs start in an uncropped contact sheet, then
move to the three-column masonry result. The example compares seed E with D;
A fails the hue gate. B is colour-compatible but cannot join the first patch:
its area would increase from 2.836809 to 3.503523, beyond the 3.5 target.
The example contains two connected colour patches and three neutral photographs.
Grouping and placement motion explain the rules; they are not a recording of
every greedy proposal or repair. Final positions include the actual planner's
bounded repair.

## Evidence and source boundaries

`public/projects/elliot-mairet/mathematical-examples/v1/fixture.json` pins source
revision `aef9eb2cc1cde3b9c79e738fd27ed34ddc03c74a` and source SHA-256 values.
Preparation uses only local bytes, with no credentials, HTTP or database access:

- The existing checksum-verified golden-leaves original supplies the same
  256×171, 43,776-pixel sample as the current recorded production extraction.
- Explicit asserted-once in-memory instrumentation observes the real extractor's
  64 candidates and greedy winning scores, separation and coverage. Its result
  must exactly equal the untouched production extractor and existing recording.
  No owning application source is edited.
- The 110 displayed sample points are a subset of the existing real display
  samples. All 43,776 pixels determine the five population counts and weights;
  the displayed dots do not supply those counts.
- `pixel-focus.json` records the highlighted pixel's coordinate, RGB values and
  original/raster checksums. The offline recorder locates it in the verified
  analysis raster. The existing extraction fixture, historical recording and
  preview bytes remain unchanged; no colour is sampled from the lossy WebP.
- Existing local public-catalogue cache bodies supply filenames, dimensions,
  public alt text and stored original-analysis OKLab palettes, including weights.
  Cache envelopes, request headers and unrelated catalogue fields are not copied.
  Recorded hashes identify the input cache bytes, not a live catalogue claim.
- Existing local catalogue-review JPEGs supply display previews only. Palette
  analysis is never rerun on those lossy previews. Their source hashes and public
  photograph URLs are recorded. Shipping WebPs are resized locally to 480px wide.
- The real pinned planner runs on these nine complete inputs. Reversing input
  order must produce exactly the same output; all nine remain, and no patch is
  disconnected. It is not a crop of the full live catalogue's composition.

The planner converts hex values to OKLab and normalises weights. Its nearest-colour
distance discounts lightness by 0.45, unlike extraction's unscaled Euclidean
OKLab distance. Hue gating, stable filename priority, RMS-chroma neutrality,
height/width area, geometry, connectivity and column balance are preserved.

## Runtime and failure handling

Server wrappers type-set mathematics once. The client never imports KaTeX's
JavaScript, analyses an original, reads the sibling checkout or contacts a
catalogue API. Native scenes load only as the example approaches the viewport,
after local display images decode. They reuse Photo Graph's once-only bundled
MathJax configuration; no dependency or CDN is added.

Rendering updates refs/DOM/native geometry, not React state each frame. Moving
equation HTML is replaced only when its value changes. Resize and theme changes
update paused scenes. Layout cleanup aborts pending creation and disposes the
scene and observers; callbacks delivered after teardown are inert. Image/module/
WebGL failure or context loss restores the recorded endpoint and disables playback.

Server HTML retains a vector diagram or the final nine-photo arrangement, along
with calculations and a native recorded-values disclosure. Reduced motion
displays completion without autoplay and supports immediate stage selection.
The disclosure's five-vector table preserves selection order, not weight order.

## Reproduction

Ordinary builds and tests need only committed fixtures. Deliberate offline
reproduction additionally needs the pinned owning checkout, the already-verified
original, and the exact local catalogue cache/preview inputs named in the recorder:

```sh
# Reproduction only; checks without writing or downloading.
node --experimental-strip-types scripts/elliot-mairet/freeze-mathematical-examples.mjs \
  ../elliotmairet --check

# Explicit fixture preparation; writes only the versioned local fixture/assets.
node --experimental-strip-types scripts/elliot-mairet/freeze-mathematical-examples.mjs \
  ../elliotmairet

npx vitest run tests/unit/elliot-mathematical-demos.test.ts \
  tests/unit/elliot-palette-animation.test.ts tests/unit/animation-timeline.test.ts
PORTFOLIO_TEST_PORT=3193 npx playwright test \
  tests/e2e/elliot-mathematical-demos.spec.ts --output=.tmp/elliot-math-browser
```

## Opening-sequence verification

Local checks on 26 November 2026:

- 36 focused mathematical-model, original-palette-animation and shared-timeline
  tests passed.
- All 12 desktop/mobile browser cases passed. These cover the new Pixels/MMCQ
  opening at 320px, light/dark states, hidden future equation inputs, no premature
  five-swatch palette, keyboard and interrupted seeks, actual autoplay captures,
  WebGL/image failure, no JavaScript and the unchanged clustering endpoints.
  Final intermediate captures also verify that pixel layers retire before the
  photograph contracts or candidates appear, avoiding an overlapping handoff.
  Following visual feedback, the half-pixelated treatment was removed entirely;
  the final rerun asserts there is no mosaic and captures the intact photograph
  with its linked single-pixel callout.
- The offline recorder's `--check` passed, including the original and analysis
  raster checksums, the new pixel coordinate and the unchanged extraction/planner
  fixtures. No fixture was regenerated during verification.
- TypeScript, scoped ESLint/Prettier and an isolated production build passed.
  The scoped UI detector reported no findings.
- Full `npm run check` remains blocked by the unrelated unescaped apostrophe in
  `app/components/projects/portfolio-design-examples.tsx`.

Current captures are under `.tmp/palette-vectors-clean-opening/`; earlier
half-pixelated captures are superseded. Normal-playback frames
pause at measured pose thresholds; the reduced-motion captures are manually
selected settled stages. These establish rendered states and value continuity,
not frame-rate or matched temporal-motion guarantees.

No production application, catalogue, palette, original image, shared playback
implementation or deployment is changed.

## Local verification — 26 November 2026

- 56 focused unit checks passed, including the new arithmetic/geometry/clock
  tests and unchanged Elliot/Photo Graph/shared-player regressions.
- 20 selected desktop/mobile browser cases passed: all 12 new cases, the existing
  palette's two no-JavaScript cases, and six Photo Graph mathematical-stage cases.
  Coverage includes real intermediate carry/result motion, interrupted seeks,
  320px layout, 480/768px answer visibility, light/dark themes, navigation,
  reduced motion, image failure and WebGL denial.
- Candidate/selection/preview/planner reproduction passed `--check`.
- Scoped ESLint/Prettier and the mechanical UI detector passed.
- An isolated, environment-free Turbopack production build passed, including
  application TypeScript checking and static generation of the Elliot article.
- Independent review's clipped-tablet-answer and inaccessible-photo-identifier
  findings were fixed and re-reviewed; no remaining material findings.

Normal-motion testing also caught a first-playback skip: the native renderer must
not submit an entirely invisible graph or collapse hidden arrows into zero-length
paths. Those submissions are now skipped, and visible candidate/assignment
materials are warmed before readiness. The camera accumulates only normal
shared-clock playback, so seeks and loop returns do not cause a fast reverse orbit.

Repository-wide checks remain limited by unrelated in-progress work: `npm run
check` encountered `react/no-unescaped-entities` in
`app/components/projects/portfolio-design-examples.tsx`; a later standalone
TypeScript run encountered an implicit-`this` annotation in
`tests/e2e/bur1alrites-grain.spec.ts`. `git diff --check` also reports pre-existing
article trailing whitespace. Those files/lines were not repaired as a side effect.
Saved browser captures establish rendered states and ordering, not a real-device
frame-rate guarantee or visitor usefulness result. No deployment was performed.
