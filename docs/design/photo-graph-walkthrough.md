# Photo Graph engineering write-up

The article at `/write-ups/photo-graph` explains how Dexter built the gallery.

## Editorial direction

The owner-supplied origin is a wall of printed photographs in their bedroom.
Similar colours worked well within groups; complementary colours worked well at
the borders between differently coloured sections. The digital project grew from
wanting to represent those relationships numerically and recreate the arrangement.
Keep that physical motivation in the opening. Complementary-colour grouping is
part of the inspiration, not a claim about the current similarity-based algorithm.
The owner's replacement wall photograph (`IMG_0708.jpeg`) appears with that
origin story, after the live graph. `bedroom-wall.webp` preserves the full 4:3
composition through the shared responsive `Figure`; `wall-source.json` records
the original and prepared checksums separately from generated benchmark assets.

The article is organised around five consequential engineering decisions:

1. Browsing by colour: the experience and authored work, with the actual graph first.
2. Defining similarity: compact mean RGB → LAB descriptors, CIEDE2000 and tested alternatives.
3. Graph construction: sparse nominations, cutoff/weight tradeoffs and the marginal Harbour link.
4. Browsing implementation: precomputation, competing forces, image dimensions and responsive rendering.
5. Archive operations: recoverable uploads, stable batch identity, revision checks and transactional registration.

Keep the portfolio's shared editorial column, typography, themes and square-edged
controls. Main prose explains choices, mechanisms or evidence. Do not narrate the
article's assembly, define elementary vector arithmetic, or present extraction
bookkeeping as the central engineering story. The former six-stage teaching
sequence and looping layout miniature have been removed.

## Frozen illustrations and the real graph

The opening `ProjectPreview` uses the existing production `PhotoGraphCanvas`
with embedded navigation hidden. It requests the public graph API independently
of the frozen examples. The full experience remains a separate link. No shared
canvas behavior or production pipeline is changed by the article.

Dexter chose two fixed illustrations. The [colour animation](photo-graph-color-animation.md)
compares Performance and Harbour. The [neighbour animation](photo-graph-neighbours-animation.md)
shows a reverse nomination at k=2. At the exact cutoff, the nomination remains.
Its zero weight prevents a link.
Use the saved full-precision descriptors. Round only the displayed values.
The adjustable comparison inspector runs on a local fixture route only.

## Evidence contract and supporting detail

`public/projects/photo-graph/worked-example/fixture.json` freezes a new extraction
on 2026-11-04. Its 100 IDs come from the saved colour-feature catalogue. Historical
Oklab features are not inverted to invent baseline RGB/LAB. The source catalogue
binds IDs to public original R2 URLs, including photograph 83's actual JPEG path.

The preparation script decodes originals with recorded Chromium and the upload
Canvas2D policy: no upscale, longest side 1024, rounded dimensions, RGBA8. Shared
`measureMeanRgb` accumulates opacity-weighted encoded RGB; `featureFromRgb` converts
that mean to LAB. The three lossless analysis PNGs and all saved weighted sums
remain supporting evidence, not visible tutorial steps. Thumbnails are display-only.
Checksums cover originals, prepared assets and descriptors. The 4,950-pair audit
matrix stays server-side, outside the client hydration payload.

Performance is 112, Harbour is 27 and Amber interior is 65. In this extraction
Harbour ranks third at CIEDE2000 15.466751538016895, with retained weight
0.03332802887394404; the interior ranks 60th at 41.03793273065684. Default links
from Performance go to 75, 24 and 27; the entire snapshot has 252 undirected links.
Harbour illustrates a marginal relationship near cutoff 16.

Keep the August review separate: seven queries, sixteen judged candidates per
query, 25/28 positive top-four judged slots for CIEDE2000 versus 24/28 for CIE76.
Histogram, palette and mean Oklab yielded 23, 20 and 21 respectively. Model-specific
cutoffs differ. The same judgments informed model selection; no held-out evaluation
established general accuracy. The optional methodology retains its historical
seven-image review gallery and source links.

### Local asset regeneration

Only regenerate the November example for an intentional evidence update.
Keep it out of installation and builds. Follow the
[worked-example README](../../public/projects/photo-graph/worked-example/README.md)
for browser requirements, cache replay, checksums and `--refresh`.

The historical August gallery is a separate preparation path:

```bash
node scripts/photo-graph/prepare-write-up-media.mjs
```

It reads public transformed images and writes only local presentation assets,
`sources.json` and `gallery.json` under `public/projects/photo-graph/write-up/`.
It does not supply baseline descriptors or modify remote data/storage. The
manifest records downloaded/prepared checksums. Legacy composites remain
available but are not displayed. Commit prepared assets so static article
content/builds need no media service; the opening interactive preview still
requests its public graph service independently.

## Operational claims

For [recoverable uploads](../photo-graph-admin.md#recoverable-uploads),
distinguish the database transaction from object storage. The server publishes
objects before committing graph changes and cleans up sources afterwards.
A failed request can still require recovery.

## Verification

The [walkthrough tests](../../tests/e2e/photo-graph-walkthrough.spec.ts) exercise
pair selection and arithmetic on the fixture route. Check the public article
separately for the live preview, recorded evidence and fixed animations.

Changes stay local until publication is separately authorised.
