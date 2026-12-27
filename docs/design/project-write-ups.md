# Project write-ups

The [shared article shell](../../app/components/projects/project-write-up.tsx)
places the contents beside the reading column. Each article ends with its
own content. The portfolio header provides site navigation.

## Authoring

Edit `app/write-ups/<project>/write-up.mdx`. Keep metadata and data loading
in `app/(portfolio)/write-ups/<project>/page.tsx`. Use `props.project` for the
title and links. Use one `#` title and `##` or `###` headings for the
[generated contents](#desktop-contents-navigation). For example:

```mdx
<header data-write-up-header>

# {props.project.title}

<ProjectMeta>
  <ProjectDetails project={props.project} />
  <nav aria-label={`${props.project.title} project links`}>
    <a href={props.project.liveHref}>Visit site</a>
    <a href={props.project.sourceHref}>View source</a>
  </nav>
</ProjectMeta>

<Lead>{props.project.summary}</Lead>

</header>

<ProjectPreview projectId="elliotmairet" />

## A design decision

Explain the decision, with **emphasis** and supporting evidence.

<Figure
  src="/projects/example/detail.webp"
  alt="Describe what the image shows"
  width={1440}
  height={900}
  caption="Explain what this figure demonstrates."
/>
```

The example preview ID and image path are illustrative; use the new project's
real catalogue ID/assets. `Lead` can contain an authored introduction instead of
the shared summary. `MediaPlaceholder` accepts a `caption` for unfinished local
work. `Gallery` displays a photograph grid and `Comparison` displays a query with
labelled ranked-result rows. Both are server components with real local image
dimensions and HTML captions/labels rather than baked-in contact-sheet text.

`Figure` uses the shared responsive image/caption component. Supply real dimensions
to reserve space; captions are props to avoid MDX inserting paragraph spacing.
Only trusted repository-owned MDX is compiled at build time; there is no remote
MDX execution or CMS.

### Contribution and evidence

Open with the problem, the author's contribution and the delivered capability,
not an inventory of technologies. Keep upstream work and client-owned content
attributed. The existing project-link row can include a native link to a
consequential evidence section; use the generated `section-...` anchor rather
than adding another outline, panel or client-side navigation system.

Distinguish recorded output, explanatory motion, fictional regression tests,
historical deployment acceptance and current release coverage. Name the relevant
date/revision and limitation beside the claim. A live preview does not make every
article example live, and a local implementation does not establish deployment.
Keep historical experiments and immutable recording assets intact when featuring
a newer version. The current evidence boundaries are recorded in
[application evidence](../application-evidence.md#write-up-evidence-boundaries).

The 23 November editorial pass preserves the About paragraphs, write-up-only
Discord/Bot or Not entries, article/experience URLs, heading anchors and shared
frame. It does not introduce a mobile contents control, new project cards,
another design system or additional user-study/performance results.

For a new article, import its MDX into a `page.tsx` using `ProjectWriteUp` and
pass `project` into the MDX component. The shell does not generate another title
or introduction. Add the route to `project-routes.ts` and `writeUpHref` to
`project-catalog.ts`; `showInBrowser: false` keeps write-up-only entries out of
the visual browser while retaining About links, metadata and sitemap eligibility.
See [navigation and previews](navigation-and-previews.md) for return paths,
embedded-browser behavior and the cross-site navigation contract.

### Mathematics

`remark-math`/`rehype-katex` support `$\Delta E_{00}$` inline and `$$` on separate
lines around display equations. Escape literal currency dollars as `\$`.
Formula headings retain LaTeX source as plain text in the contents outline.
The write-up layout imports local KaTeX CSS/fonts and allows display equations to
scroll horizontally on narrow screens. Build-time rendering includes MathML;
there is no client math runtime/CDN.

The direct `katex` stylesheet dependency must match the renderer used by
`rehype-katex`: `npm ls katex` should show one deduplicated version. The npm
override aligns transitive plugins with the patched direct dependency; recheck
compilation/rendering when changing it. Math syntax applies to authored MDX, not
JavaScript expressions or `.tsx` strings inside inspectors.

## Article layout

Dexter chose the single-column layout in Figma frame `36:9` of
`QccgILPVCw0Uofge2n2i3e`. Follow the [site brief](../../PRODUCT.md).
Centre the title in the homepage's animated frame without the name's optical
offset. Let the frame grow when a long title wraps. Separate project details
and links with rules. Align the prose, captions and media to the same edges.

Check the column, media, preview controls and keyboard navigation in the
browser. Record the source of each published image beside the asset.

## Desktop contents navigation

All eight articles have a LessWrong-style left contents rail at viewport widths
of 1024px and above. Its width adapts to the existing margin, leaving the centred 672px
reading column, figures and previews unchanged. Below that breakpoint the rail
is hidden, including from keyboard and screen-reader navigation; there is no
mobile disclosure or floating control.

`lib/mdx/remark-write-up-contents.mjs` derives the outline from authored `##` and
`###` headings at compile time, assigns stable `section-` anchors and exports
`writeUpContents` for each route to pass into the shared shell. Duplicate generated
slugs receive numeric suffixes. Embedded components' internal headings are not
included. Links and anchors are server-rendered and work without JavaScript.

The rail now follows ForumMagnum's full-height reading-map design rather than a
conventional compact list. Section markers are spaced according to measured
document lengths inside a separate post-content container. The title remains a
fixed-height row; content rows use zero-basis scaled flex space, subject to their
natural minimum label sizes. An unlabelled introductory spacer is inserted only
when the first section starts more than 50px into the content, as in the source.
The earlier `flex-basis: auto` adjustment is no longer used. Labels recede while reading
and appear when the left margin is hovered or any contents link receives keyboard
focus. Touch-capable desktop layouts without hover keep labels visible. A native
title link returns to the article's beginning. Small square markers, Red Hat type
and existing ink/muted tokens adapt the pattern to the portfolio's own identity.

The moving line maps the visible document range to actual marker positions using
piecewise interpolation; it is not a simple percentage-complete bar. Document-top
and content-bottom bounds plus the measured heading/marker correspondences match
the source's mapping, with a 10px minimum indicator. It expands across short,
densely marked sections and contracts within long sections. Resize and
font/content changes remeasure section lengths. Frame-batched scrolling updates
CSS variables for the line without rendering React on every pixel. Current-section
selection follows roughly the upper third of the viewport, as in the source.
When the highlighted window intersects a marker's actual bounds, the 1px square
dot itself morphs into a centred 11px horizontal tick, extending 5px either side.
The rail, active segment, dots and ticks all have 1px thickness. The tick matches
the active navigation line's ink colour; there
is no separate overlaid line or residual square underneath. It returns to a dot
on exit. Framer Motion animates the centred scale over 180ms; reduced motion applies
the state instantly.
The marker's fixed 1px canvas-coloured clearance remains above and below it in
both states, keeping the rail and active segment separated from the dot/tick.
This uses window/marker overlap, independently of `aria-current`, so several ticks
can be expanded at once. The marker bounds and article/label layout do not change.
An 8px internal inset leaves room for expanded ticks without shifting the track
away from the shared 48px desktop page gutter.
Only explicit anchor navigation changes the fragment and browser history.
The rail's sticky top follows the actual site-header boundary, and its height is
the remaining viewport below that boundary, instead of subtracting a fixed 144px
allowance. The track uses a 32px top inset for more clearance below the header.
Header, content, font and viewport changes are observed and remeasured. There is
no fixed comment footer on the portfolio, so no comment-footer allowance is reserved.
The list can scroll independently on short viewports and is omitted from print.
Label fades respect reduced motion. Clicked sections use Framer Motion's numeric
`animate` to move the document over 450ms with the portfolio's existing ease-out
curve. `use-write-up-scroll.ts` preserves hashes/history and moves focus on arrival;
reduced motion jumps instantly. Wheel/touch/keyboard input, another click, resize
or history navigation cancels an in-flight animation. Ordinary anchor behaviour
remains available without JavaScript and for modified/new-tab clicks.

### Source reference

Reviewed ForumMagnum `master` at commit
[`fbae1ff645880ebe0dc291162ce954c420e5e01b`](https://github.com/ForumMagnum/ForumMagnum/commit/fbae1ff645880ebe0dc291162ce954c420e5e01b):

- [`FixedPositionToC.tsx`](https://github.com/ForumMagnum/ForumMagnum/blob/fbae1ff645880ebe0dc291162ce954c420e5e01b/packages/lesswrong/components/posts/TableOfContents/FixedPositionToC.tsx): proportional section rows and hover-revealed labels.
- [`MultiToCLayout.tsx`](https://github.com/ForumMagnum/ForumMagnum/blob/fbae1ff645880ebe0dc291162ce954c420e5e01b/packages/lesswrong/components/posts/TableOfContents/MultiToCLayout.tsx): full-height sticky rail and margin-hover behaviour.
- [`useTocProgressLine.ts`](https://github.com/ForumMagnum/ForumMagnum/blob/fbae1ff645880ebe0dc291162ce954c420e5e01b/packages/lesswrong/components/posts/TableOfContents/useTocProgressLine.ts): visible-window mapping through heading/marker correspondences.

ForumMagnum is GPL-3.0 licensed. This is an independent implementation of the
interaction pattern, not a copied component or a new ForumMagnum dependency.
The existing compile-time MDX outlines and stable anchors remain unchanged.

`remark-write-up-body.mjs` wraps the material after the authored
`data-write-up-header` in the shared server-rendered `WriteUpBody`. This creates
`#write-up-content`, excluding the title frame, metadata and lead from section
scaling while retaining the existing prose, preview and media spacing. Keep MDX
imports and exports at the top level.

`tests/e2e/write-up-contents.spec.ts` covers every article, breakpoint boundaries,
column alignment, native anchors/history, keyboard focus and no-JavaScript links.
`tests/unit/write-up-contents.test.ts` covers outline generation and slug handling;
`tests/unit/write-up-reading-map.test.ts` covers viewport-to-rail mapping, and
`tests/unit/write-up-body.test.ts` covers the generated content boundary. Browser
coverage also checks label reveal, fixed title/separate introduction rows,
content-only scales, actual indicator-size changes across sections/viewport
heights, live header sizing and content/header layout changes.

Content-boundary/header-aware geometry verification on 2026-11-04: all 18 targeted
MDX/reading-map unit tests and both offline algorithm validators passed. The
contents and unaffected write-up browser checks passed 34 cases, with eight
desktop-only skips on mobile. Four Photo Graph copy-dependent browser cases were
excluded from the final run after the full run demonstrated their stale wording
and disclosure labels. Motion-step, reduced-motion, interruption, native-history,
no-JavaScript, separate intro/title, growing header and content-only scaling checks
passed. An isolated Turbopack production build retained all seven static article
routes. Visual review covered light/dark desktop and unchanged mobile geometry;
independent source review found no blocking issues.

Scoped lint, type checks and formatting passed. The full run flagged two Photo
Graph text assertions and formatting in the homepage, project rail and Photo
Graph files. The same nested paragraphs caused hydration warnings before and
after both sidebar transforms.

Dot-to-tick/uniform-1px/gap verification on 2026-11-04: all 21 targeted unit tests and
24 contents browser checks passed, with ten desktop-only checks skipped on mobile.
The browser checks cover a single painted shape, 1px square resting bounds,
11px-by-1px expanded bounds, 1px rail/active thickness, matching active-line colour,
centred expansion, retraction, retained clearance in both states, reduced motion
and unclipped 1024px rendering. Light/dark screenshot pixels confirmed 1px gaps
above/below an expanded tick without breaking the horizontal stroke. The earlier
uniform-1px isolated production build passed; it was not rerun for the outline-only
gap refinement. Scoped lint and formatting passed; the full repository check
passed type checking and stopped at formatting in the homepage and Grailed Plus
files. Lint also flagged two existing homepage warnings.

Earlier outline-integration verification also passed eleven navigation and shared
component cases. The Photo Graph homepage-to-article navigation case failed
identically in a fresh baseline fixture with the contents integration removed;
that separately observed failure was left outside this change.
No production deployment was performed.

## Boundaries

Only Photo Graph's opening preview requests the public graph. Follow the
[walkthrough](photo-graph-walkthrough.md) to keep the fixed animations,
November extraction and August review distinct.

Elliot's two stills show earlier views from the November reference.
`public/projects/elliot-mairet/write-up/sources.json` distinguishes those
images from the public website captures.
bur1alrites is also indexable and illustrated with three public screenshots and
one explicitly labelled off-axis inspection of its real home scene;
its source manifest is under `public/projects/bur1alrites/write-up/`.
The inspection was rendered in a disposable local copy with neutral materials,
wireframe/grid/camera helpers and no bloom. It does not pretend to be Blender or
an unaltered public-site screenshot. The hosted app and source checkout are unchanged.
The separate homepage history compares four local Git revisions at the top of
the page. The video versions share one reel frame. Timestamps are commit times
in Montréal, not deployment dates. See `public/projects/bur1alrites/homepage-history/sources.json`.

Portfolio design uses the same `HomepageHistory` figure above its live examples.
Its 14 top-of-page captures span the original Photo Graph canvas, the first project
cards, the horizontal rail and the framed homepage. See
`public/projects/portfolio-design/homepage-history/sources.json` for revisions,
commit timestamps and local rendering substitutions.

The counter between the arrows shows the displayed version and total, excluding
failed captures. The date stays at the bottom right. A lone capture is a still.

Autoplay holds each version for two seconds, then wipes for two seconds.
Manual steps take 160 ms. Click or tap either half, use the arrows, or swipe.
Each new command starts from the last requested version, even mid-snap.
Horizontal trackpad input commits after 18 CSS pixels. Fresh flicks interrupt
the snap, while trailing momentum is ignored. Pointer drags commit after 10%
of the width or 36 pixels, whichever comes first. Dragging during a visible
automatic wipe compares the two frames already on screen. Vertical scrolling
and pinch zoom remain native. Autoplay pauses offscreen; reduced motion uses
instant manual navigation only.

Photo Graph's optional August methodology retains seven local review photographs.
Historical `Gallery` and `Comparison` assets preserve their saved order in
`gallery.json`; the frozen running example does not reuse their compressed pixels
as descriptor inputs.

Keep the [preview navigation rules](navigation-and-previews.md#preview-navigation-contract)
when adjusting scale. Elliot uses the catalogue scale on desktop and mobile.

bur1alrites' write-up uses 80% desktop scale to keep its internal viewport above
the site's 768px desktop-interaction breakpoint; mobile keeps native tap playback.
Only that iframe permits autoplay and pointer-lock for the projector room's
mouse-look and WASD controls. These permissions do not extend to overview or
Elliot previews; top-level navigation remains blocked.

Anya Kasuri uses an unscaled native preview after the introduction. The film
diagram divides the row by sample aspect ratios and stacks portraits. The print
comparison loads its own local WebGL2 renderer near the viewport, retaining a
still if rendering fails. Both marbling speeds share a clock and fixed composition.
The local highlight follows mouse movement during playback and clears when
movement stops. Touch gestures scroll the article.
Reduced motion starts paused. The diagram and print poster render without scripts.
See `public/projects/anya-kasuri/write-up/sources.json` for the pinned shader,
lettering and controlled renders.

## Typography and motion

The article reuses the existing canvas/ink/muted tokens, Red Hat Text body and
Red Hat Display headings, site header, and theme control. Body text is 16px
with 1.8 line-height. Section headings are 24px on desktop and 18px on mobile.
Captions are 13px. Desktop
column width is `66.667vw`, capped at 672px for both text and media. Mobile keeps
20px side gutters, increasing to 32px at 640px. Figures retain their aspect ratios
and use image `sizes` matching the shared measure.
Tailwind utilities define the layout, media and previews. The article CSS
module handles ruled details, mobile headings and paragraph alignment. Prose selectors stay scoped to authored MDX blocks;
`data-write-up-lead` preserves the introduction's spacing, and
`data-write-up-preview` excludes interactive controls from article link decoration.

Inherit the site's text selection colours from `app/globals.css`. The canvas
and ink swap roles when a reader selects text.

Shared motion preferences use a server-consistent `useSyncExternalStore` snapshot
before adopting the browser setting. This prevents reduced-motion hydration errors
in headings, borders, and homepage navigation without suppressing warnings. Reduced
motion also sets decorative line/image transitions to zero duration.

## Shared frame typography and current content

The article title frame stays within the reading column. From 48rem it uses the
homepage display scale. At the 672px reading measure the centre is 584px wide
and the corner extensions are 60px tall. Longer titles can wrap between words.
Smaller screens use a 40px maximum outline title with 24px vertical extensions.
Long names scale down to keep their word groups intact. Mobile section headings
sit between short rules. Paragraphs use inter-word justification, while captions,
controls, and demonstrations retain their own alignment.

The Discord Shoot Manager case study links to `TheTexta/discord-shoot-manager`;
the case-study URL stays stable. This display-name update does not change the
deployed Discord application's identity or existing production workspaces. Historical
source/CI links remain pinned to the reviewed revision under the new repository
name. Grailed Plus's introduction and contribution metadata describe the owner's
product work without fork framing or an unverified code-percentage claim; this
does not alter source-repository licensing or historical attribution records.

## Figma implementation on 2 November 2026

Dexter chose this template for all seven articles in the portfolio at the time.
Figma MCP supplied the article, header, preview, footer and full-size screenshot
after the direct request returned a CloudFront 403.

The shared shell keeps the global header and 672px maximum reading width.
Desktop uses 80px top and 112px bottom padding. Mobile uses 36px and 64px.
`ProjectMeta` shows Year, Role and Status above the project links. Both groups
use columns on desktop and individual ruled rows on mobile. Link arrows indicate
another page, an external site, or a section below. The lead follows by 32px.

Article previews start 40px below the header. The frame fills the reading
column at a 672:371.5 ratio, with a 256px minimum mobile height. Set the width
explicitly so WebKit keeps the right edge inside the column at that minimum.
The border belongs to the media, not the controls. The 48px controls row
shows the project and `Homepage` (or `Graph` for Photo Graph), a short separator,
and the unmodified 24px direct-open SVG. The icon retains its accessible name,
keyboard operation and safe new-tab relationship. Homepage previews are unchanged.
The icon's 48px square hit area fills the row while its artwork stays 24px.
Static/write-up-only projects keep their actual content and live component
examples rather than receiving invented interactive previews.

The November layout used three 1440 × 1000 Elliot reference PNGs. The
[current article](#boundaries) uses two. The source manifest distinguishes the
reference PNGs from the WebP captures. Shared SVG provenance is in
`public/projects/write-up/sources.json`. Runtime code uses no temporary Figma URLs.
Black SVGs invert with the existing dark theme without editing the assets.

Each article ends after the final content block. The shared header retains
the home link on every screen, with Index and the directory on desktop.

Local verification on 2026-11-02:

- `npm run check`: lint, typecheck and formatting passed.
- `npm test`: all 107 unit tests and both offline algorithm validators passed.
- An isolated, environment-free production build passed, retaining all seven
  static article routes. The owner's port-3000 development server was preserved.
- Both headed bur1alrites preview tests passed, including real pointer lock,
  keyboard room controls, live resize and mobile playback through local fixtures.
- Browser assertions cover the 320/390/640/768/1024/1440px title-size/overflow
  matrix, exact Elliot frame/media/icon geometry, local image loading, all seven
  previous/next destinations, keyboard focus, stable URLs and native previews.
  The final selected run had 91 passes, one existing mobile skip, and two desktop
  artifact-teardown errors caused by sharing the output directory with the
  parallel headed run. Both affected cases passed on an isolated rerun with
  `--output=.tmp/write-up-figma-recheck`. See [browser test isolation](../development.md#tests).
- Independent source review found no material regressions. Rendered review
  accepted the reference adaptation after viewing the full reference and Elliot
  article, all seven desktop/mobile headers, footer, controls, 320px Photo Graph,
  and desktop/mobile dark captures. Preview interiors were intercepted during
  those captures; they are not evidence of live remote-site availability.
- The mechanical design detector and `git diff --check` reported no findings.

Section return targets suppress the browser's blue focus outline without removing
keyboard focus or the visible indicators on individual links and controls. Static
checks and 17 targeted navigation cases passed; one existing mobile case was skipped.

This records local verification, not a production deployment.
