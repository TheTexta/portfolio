# Dexter Young Portfolio

Source for [dextery.dev](https://dextery.dev/): a portfolio of software,
photography, design and creative-technology projects.

## Features

- Interactive project browser with embedded previews and shared project metadata.
- Eight MDX engineering write-ups, with version-scoped evidence and local
  interactive examples.
- Photo Graph: colour-based photograph browsing in 3D with a 2D fallback,
  keyboard browsing, and authenticated administration with recoverable uploads
  and per-photo source, visibility and graph-relationship summaries.
- Grailed Plus product page and recorded comparison demo; downloadable CV variants.

## Run locally

Requires **Node.js >=22.12 and <25** and npm; CI uses Node 22. Dependency versions
and compatibility holds are documented in [dependency updates](docs/dependency-updates.md).

```bash
git clone https://github.com/TheTexta/portfolio.git
cd portfolio
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000/).

### Nepobabies submodule

`npm run dev` and `npm run build` stage the pinned [Nepobabies site](https://github.com/TheTexta/nepobabiesruntheunderground) under `/projects/nepobabiesruntheunderground`. The first run needs Git and network access. `npm run nepobabies:stage` prepares the same files before offline work. It fetches only the runtime inputs when `vendor/nepobabies` is empty. A full recursive clone works too, but also downloads the original media.

After pulling a new pin, run `git submodule update --init -- vendor/nepobabies`. Edit the standalone repository first. The generated `public/projects/nepobabiesruntheunderground/` directory is replaced on each build. See [publishing Nepobabies](docs/development.md#publishing-nepobabies) before updating the pin.

### Local routes

The homepage renders directly at `/`, which is its canonical and sitemap URL.
`/portfolio` remains a compatibility alias with the same root canonical, not a
redirect: reversing the former permanent `/` → `/portfolio` redirect could loop
in browsers that cached it. All current home and section links use `/`.
No environment file is needed for the public-site baseline: Photo Graph falls
back to its checked-in 45-photo snapshot. Its images and externally hosted
previews still require network access; this is not a fully offline archive.

Live catalogue access and `/admin` require your own approved Supabase settings;
see [development and configuration](docs/development.md) and
[Photo Graph administration](docs/photo-graph-admin.md). Never copy production
credentials just to run the UI, or expose privileged keys through `NEXT_PUBLIC_*`.
Spotify Nodify is retired; Spotify credentials are not required.

`/admin` uses the pinned `lib/shared-cms` workspace. Photo Graph keeps its
allowlist by default. `CMS_ACCESS_MODE` controls the staged membership check;
`CMS_OPERATOR_USER_ID` separately restricts `/admin/operations` to the owner.
Both are server-only. See [operations setup](docs/photo-graph-admin.md#owner-operations)
for the database prerequisites, grant semantics and rollback.

The same workspace also has [Fleet media and Write-up media](docs/shared-media.md).
Fleet media uses a separate explicit owner allowlist. It counts managed and
legacy assets once per site. R2 totals require server-only
`DEXTERY_MEDIA_CF_ACCOUNT_ID` and `DEXTERY_MEDIA_ANALYTICS_TOKEN`
(Cloudflare Account Analytics Read). Write-up media uses
Portfolio editor access, independent project credentials and an opt-in flag.

Open **Account** for appearance, site and sign-out controls. In Photo Graph,
use **Graph preview** to test settings, **Uploads** to add or recover a batch,
and **Photos** to search by node ID or path, filter for missing dimensions or
no connections, and inspect a photo before deletion. The preview strip, Photos
tab and connected photographs use the shared CMS contact sheet with uncropped
thumbnails. Filters use the last loaded graph, not unsaved preview settings.
The active tab labels each Photo Graph and Operations view. The editor and
Operations footer opens the portfolio homepage in a new tab.

**Media** separates in-use graph originals from withdrawn uploads queued for R2
cleanup. It is **inspection-only by default**: inspect uploads and object identity,
but permanent cleanup and reconciliation controls are hidden and their POST is
blocked. Server-only `CMS_MEDIA_DELETE_ENABLED` must remain unset or false for the
inspection-only rollout; enabling removal requires separate approval and the exact
value `true`. No browser setting or submitted capability can enable it.
Pre-existing Photos withdrawal and its associated cleanup are unchanged.

The dormant removal flow requires explicit confirmation of one verified-unused
object version. It fingerprints the R2 account/bucket/key, ETag, last-modified time
and size, rechecks identity, conditionally deletes with `IfMatch`, then verifies
absence. Missing metadata protects the file; confirmed absence can reconcile a
lost acknowledgement without another DELETE, only when the removal flag is enabled.
Media requires a 404 named `NotFound` or `NoSuchKey`, not a generic 404 or missing
bucket, and its dedicated R2 client disables automatic SDK retries.
Fresh checks also protect catalogue, static fallback and unfinished-upload
references. Staging, unknown files, repository assets and
external embeds are excluded; on-demand transforms have no stored derivatives
to delete. This is not a bucket inventory or cache purge. See the
[Media safety contract](docs/photo-graph-admin.md#media-and-unused-originals).

Operations lists the five projects in a fixed order, with missing or stale reports called out
above the directory. Open one row at a time; while a row has focus, keys 1–5
select a project and Escape collapses it. Each row separates freshness from the
last known condition. Expand it for dated website, worker, deployment and storage
readings. A temporary refresh failure leaves the last snapshot read-only until
verification succeeds. Losing owner access clears the snapshot.

**Local fleet report** reads an explicitly selected, on-demand infrastructure
CLI JSON file in browser memory only: no upload, persistence, background
collection or new permissions. Six report-only sites (including Mybrain) remain
separate from the unchanged five-site registration/access model. Reasons and
other free text are discarded. Clear the report, leave Operations, or lose owner
access to remove it. See the [import contract](docs/photo-graph-admin.md#local-fleet-report).

In Access, expand an account reference for its full ID. Review the ID, project
and memberships before confirming a change. Results appear beside the project.
Shared membership is not proof of effective site access; check the site's own
access list when it uses legacy or shadow mode.

## Checks

`npm run check` includes `check:features` for the [feature map](verification/features.json),
CMS file hashes and browser imports. Update `verification/check.mjs` and
`verification/imports.mjs` together from the infrastructure toolkit. Keep
`verification/trace.mjs` identical to the infrastructure copy. Both checks
read the trace ZIP and validate its events and referenced frames.
For local keyboard, wheel and pinch evidence, run
`node scripts/dex.mjs verify portfolio --feature photo-graph.inspect` in the sibling infrastructure checkout.
Use a clean local fixture without `.env` files. Keep screenshots and traces private.

```bash
npm run doctor
npm run check
npm test
npm run verify
```

`doctor` checks only local Node/dependency versions against the lockfile; it
does not inspect services or repair anything. `verify` runs `check`, tests and
`build:offline`: a disposable, credential-free production compilation with local
font substitutes and blocked Node networking, not a deployable production build.
Normal CI retains its stronger build, Auth and browser checks.

For a missed push, follow the [CI recovery instructions](docs/development.md#tests).
The comparison selector fixture exists only in the disposable
browser copy. The public article uses the colour animation.

Run `npm run test:unit -- browser-upload` to focus on one suite.
See the [development guide](docs/development.md#tests) for local builds,
browser setup and isolated Auth checks.

With Playwright Chromium installed, run `npm run test:performance` to check
[production performance budgets](docs/development.md#production-performance-budgets)
in a disposable local build. CI checks the production build in `validate`.

**Once per development clone**, review `.githooks/` and run
`git config --local core.hooksPath .githooks` if you don't already have hooks.
Normal commits then stage sitemap dates automatically, and pushes check the
outgoing commits before Vercel can build them. Vercel also requires the GitHub
`dates` check on the exact `main` commit before automatic production promotion.
See [setup and existing hooks](docs/seo/indexing.md#sitemap-dates)
for agents, overrides and recovery. `npm run seo:dates` is a read-only report
for committed `HEAD`. The [CLI release procedure](docs/development.md#frontend-deployment)
still uses `npm run release:prepare` before approval.

## Architecture and design

- Next.js 16 App Router, React 19, TypeScript and Tailwind CSS v4.
- Homepage content/layout stays server-rendered; small client islands own motion,
  section focus, the project browser and a scroll-aware header directory.
- `app/` holds routes and UI; `lib/` holds domain/server logic; `public/` holds
  committed assets. Project identity and routes are shared under
  `app/components/projects/`, rather than repeated per view.
- Monochrome, editorial, square-edged UI; project media provides the colour.
  Shared motion respects reduced-motion preferences.
- Photo Graph separates versioned colour/graph processing from its renderers.
  The standalone viewer, homepage and write-up previews start in 3D with a 2D
  fallback. Retained previews pause offscreen. When the graph settles, both
  renderers skip drawing until the scene changes. The graph libraries still
  process pointer input and camera motion. Both renderers pull link opacity
  inward towards the hovered or dragged photograph. Hover or touch loads a larger preview.
  Click, tap, wheel or pinch to inspect a photograph within the graph pane
  using a temporary camera. In 3D it lines the photograph up with the centre of the cluster.
  Scroll or pinch out from a centred 3D photograph to keep that viewing angle.
  Both image queues upgrade visible neighbours at the inspection scale.
  Zoom gestures carry momentum into centring and can reverse mid-transition.
  Supabase supplies metadata/Auth; provider-aware media delivery supports R2 and
  legacy Supabase paths. Privileged operations stay server-side.

## Documentation

- [Development, configuration, tests and deployment](docs/development.md)
- [Write-up authoring and design](docs/design/project-write-ups.md),
  [navigation and previews](docs/design/navigation-and-previews.md),
  [versioned Elliot palette example](docs/design/elliot-palette-animation.md)
  and [mathematical demonstrations](docs/design/elliot-mathematical-demonstrations.md)
- [Photo Graph viewer](docs/design/photo-graph-viewer.md),
  [admin and maintenance safety](docs/photo-graph-admin.md),
  [R2 migration and rollback constraints](docs/photo-graph-r2-migration.md)
- [Search metadata and indexing checks](docs/seo/indexing.md)
- [CV source and build](docs/resume/README.md),
  [application evidence](docs/application-evidence.md)
- [Credential-exposure record and recovery gates](docs/security/credential-exposure.md)
