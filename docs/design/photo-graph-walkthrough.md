# Photo Graph engineering write-up

## Editorial direction

Dexter grouped prints on his bedroom wall by similar colours and used
complementary colours where groups met. The graph models similarity alone.
Dexter supplied `IMG_0708.jpeg` as the replacement wall photograph.
Keep the full composition. `wall-source.json` records both checksums.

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

Harbour illustrates a marginal relationship near cutoff 16.
See the [worked example](../../public/projects/photo-graph/worked-example/fixture.json)
for the full ranking and weights.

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
