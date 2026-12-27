# Development

## Requirements and local configuration

Use Node.js `>=22.12.0 <25` and npm with the committed `package-lock.json`.
CI uses Node 22. See [dependency updates](dependency-updates.md) for compatibility
holds and the audit scope.

The [root README](../README.md#run-locally) covers installation and the public-site
baseline. Without Supabase variables, the graph loader uses the checked-in
`public/portfolioTable.json` snapshot and default controls. After filtering
unavailable historical nodes, that is 45 photographs, not a full-catalogue backup.
Originals still resolve through the shared R2 delivery domains. External project
iframes also request their hosted sites; local recorded animations and article
figures do not require another project's checkout or services.

For a backend-enabled environment, create an ignored `.env.local` with values
from the intended development Supabase project:

| Variable                        | Used for                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | Supabase API URL; also configures remote image patterns.                     |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser-safe anon key for Supabase Auth.                                     |
| `SUPABASE_SERVICE_ROLE_KEY`     | Server-side graph reads and privileged operations. Never browser-visible.    |
| `SUPABASE_ADMIN_USER_IDS`       | Comma-separated Auth user UUID allowlist. Missing/empty denies admin access. |
| `SUPABASE_PHOTO_GRAPH_BUCKET`   | Optional legacy Storage bucket override; defaults to `dextery.dev`.          |

Media is inspection-only unless server-only `CMS_MEDIA_DELETE_ENABLED` is exactly
`true`. Leave it unset or false for the inspection-only rollout; removal requires
separate approval. This flag does not disable pre-existing Photos withdrawal.

The public URL, anon key and service-role key must belong to the same project.
Do not point local write-capable administration at production for UI development.
Restart the server after changing settings. Browser-visible `NEXT_PUBLIC_*`
values are bundled at build time.

There is no public registration flow. See [Photo Graph administration](photo-graph-admin.md)
for confirmed-email accounts, required schema, recovery and optional R2 writes.
R2 credentials are not needed for public media reads. Spotify Nodify's former
routes and callback redirect to `/#projects`; no Spotify variables are
required.

## Repository layout and safety

- `app/`: routes, page composition, shared UI and authored MDX.
- `lib/`: domain logic, integrations and server utilities.
- `scripts/`: validation, analysis and potentially mutating maintenance tools.
- `public/`: committed assets, demo recordings and graph snapshots.
- `supabase/`: Photo Graph schema and incremental migrations.
- `docs/`: design, operational, research and evidence guides.

Never commit deployment environment files or temporary infrastructure snapshots.
The optional local `.agents/docs/react-force-graph/` reference checkout is
ignored. Keep it out of the index: it isn't a submodule or a build dependency.
`.gitignore` excludes `.env*`, `*.env`, `*.env.*` and `.tmp`; ignore rules do not
remove already tracked files. `npm run check:repository` reads paths from the Git
index and rejects tracked temporary paths/environment filenames, even forced
additions. It also rejects the generated Modernize delegation hook and local
Impeccable critique reports excluded from source checks. It never prints file
contents and is not a secret-content/history scan.
Credentials in otherwise permitted files still need review. See the
[credential-exposure record](security/credential-exposure.md) for containment and
recovery gates.

## Tests

Run `npm run check` before a pull request. See [package scripts](../package.json)
for the checks and their order. Limit formatting to the files you change.

```bash
npm run doctor
npm run check
npm test
npm run verify
npm run admin:validate-auth
npx playwright install chromium
npm run test:e2e
```

- `doctor` is read-only and local: supported Node version plus installed direct
  dependencies against `package-lock.json`. It does not load dotenv, call services,
  install dependencies or change configuration. The separate `photo-graph:doctor`
  still performs configured-service inspection; do not confuse the two.
- `verify` runs `check`, `test`, then `build:offline`. The offline build copies
  application source into its own unique `.tmp/offline-build-*` fixture, symlinks
  existing dependencies/public assets, and never copies dotenv files. It does not
  inherit application configuration, credentials or `NODE_OPTIONS`. Only in that
  disposable fixture, Google font calls are replaced with already-bundled local
  fonts. Node fetch/HTTP/socket calls are blocked and telemetry is disabled.
  It runs Next's webpack production compiler and removes its own fixture/output
  on completion. Interruption can leave that fixture for manual inspection.
  This is an offline compilation smoke check, not an OS network sandbox, exact
  production typography check or release artifact. It still needs normal build
  disk space; don't run it when disk-constrained.
- `npm test` runs upload/recovery/storage tests, transactional SQL tests in
  isolated in-memory PGlite, benchmark-scope tests, and offline colour/edge
  validators. These do not contact production services.
- `admin:validate-auth` verifies login, authorization, refresh and sign-out
  against a local Auth stub in a temporary application fixture. It does not use
  production Auth, Storage or database services.
- Playwright covers desktop/mobile navigation, focus, history, write-ups,
  previews, graph rendering and upload reload/retry. Browser fixtures copy the
  application under disposable `.tmp/`, use test-only Supabase settings and a
  local Auth stub, and intercept relevant backend/media requests. They do not
  load `.env.local`. Set `PORTFOLIO_TEST_OFFLINE=1` to use the offline build's
  bundled substitute fonts for functional browser tests without Google downloads.
  The disposable copy disables Next.js's development badge so it cannot cover
  real controls; the application's own configuration is unchanged.

Browser fixtures default to port 3107 and refuse to reuse an existing server.
If occupied, use `PORTFOLIO_TEST_PORT=3157 npm run test:e2e` rather than stopping
someone else's server. Run browser invocations serially, or give each a distinct
`--output` directory as well as a distinct port to avoid artifact collisions.
The bur1alrites room tests use headed Chromium for real pointer lock; display-less
Linux needs `xvfb-run -a npm run test:e2e`.

[Checks CI](../.github/workflows/check.yml) runs validation, tests, Auth checks and
a production build for pull requests and every branch push except deletions.
Dispatch `Checks` on the default branch with a full `revision` SHA to recover a
missed push. Each job checks out that revision without persisted credentials.
GitHub associates dispatched checks with the default branch, so every
dispatched job uses a distinct `Recovery ` prefix. GitHub can also associate
branch deletions with the default branch. Those jobs stay skipped and use
`Deletion ` names. Require only the unprefixed checks for branch protection.

Use **Re-run all jobs** for a fresh attempt. The [shard planner](../scripts/ci/browser-shards.mjs)
keeps results from separate attempts apart. Failed runs save diagnostic files.
The sitemap date job checks the pull request's head with full history.
The other jobs check the proposed merge.

For a local production build, run `npm run build`, then `npm start`. Search-signal
smoke checks are documented in [indexing](seo/indexing.md#http-validation).
Feature-specific verification lives with the relevant design or pipeline guide.
Neither a build nor a test run authorizes migration, backfill or deployment.

### Production performance budgets

Install Playwright Chromium, then run `npm run test:performance`. The command
uses the offline fixture with local fonts and the production Turbopack compiler.
It starts `next start` on `127.0.0.1:3198` and removes its build on exit.
CI runs the [same Playwright tests](../tests/performance/portfolio.spec.mjs)
against the output of `npm run build` in `validate`. Manual recovery skips
these tests for older revisions without the performance config. The browser blocks
external requests and service workers. The graph uses the checked-in
100-photo worked example. Run one performance suite at a time.

See the [browser assertions](../tests/performance/portfolio.spec.mjs) for the
current drawing, layout, request, cleanup and payload limits.

Payloads count decoded response bodies. JavaScript covers main-frame Next.js
static scripts, including repeat requests. The homepage measurement includes
scrolling the Photo Node-Gallery button into view. The gallery total includes
the homepage and a camera interaction. Investigate new chunks, duplicate
requests and serialized data before proposing a higher limit.
Keep the drawing checks paired with working camera input and the rail checks
paired with visible movement. The graph libraries still process pointer input
on idle frames.

For longer sessions, run `PORTFOLIO_PERF_CYCLES=20 npm run test:performance`.
The default is three cycles. Odd cycles load all 100 photographs. Even cycles
delay thumbnail responses and close the gallery with requests in flight.
Compare the same phase of each cycle after warm-up.
Heap, DOM nodes, listener counts and first-draw times are diagnostics.
Repeat measurements on the same machine before attributing a change to code.
Chromium touch emulation and software WebGL cannot establish device GPU cost.

## Publishing Nepobabies

The Git pointer at `vendor/nepobabies` selects the static site. Its `media.json` selects an independent revision of the published images. The two revisions can differ. The build uses the local D3 dependency and verifies it against the integrity attribute in `portfolio.html`.

1. Review the standalone commit, including inline scripts and author-supplied journal HTML. These run on `dextery.dev`. Keep service workers out of the shared origin.
2. Publish new media through the infrastructure repository before releasing a new media revision. Verify each checksum and the corresponding `https://media.dextery.dev/nepobabies/<revision>/<file>` response. Keep the previous media revision available for rollback. The portfolio build needs no storage credentials.
3. Fetch the reviewed commit in `vendor/nepobabies` and check it out detached. If the standalone PR was squash-merged, use the final upstream commit. Stage `vendor/nepobabies` and inspect `git diff --cached --submodule=log`. Include any new runtime inputs in `scripts/nepobabies/source.mts`.
4. Run `npm run nepobabies:stage`, `npm run build` and `npx playwright test tests/e2e/nepobabies.spec.ts`. The browser tests substitute image bytes. Check the real media on the preview, including the graph and journal, before merging.
5. For a manual release, `release:prepare` exports the exact child commit recorded in the parent Git tree. Verify the upload includes `vendor/nepobabies/media.json` and excludes original images. Keep the upload directory unchanged.

Restore the previous verified Git pointer and rebuild to roll back. Leave GitHub Pages available until the production URL, legacy redirect and preview navigation have passed. Disabling Pages requires approval and breaks old `github.io` bookmarks.

## Frontend deployment

Vercel builds pushes to `main` in parallel with Actions. On 2026-12-14 we
configured and verified [Deployment Checks](https://vercel.com/thetextas-projects/portfolio/settings/build-and-deployment#deployment-checks)
for `portfolio`: GitHub → `dates` → Production → Blocking. Automatic promotion
to `dextery.dev` requires a passing `dates` result for the deployment SHA.
Keep the job name unique and update Vercel if it changes. The broader `check`
job is separate. Enable the [sitemap hooks](seo/indexing.md#sitemap-dates)
once per development clone to catch stale dates before pushing.

On the next production push, compare the deployment SHA with the Actions push
run and confirm `dates` passed before domain assignment. If blocked, inspect
the check on that SHA and push a corrected commit or rerun a transient failure.
Do not force-promote to bypass the check.

Manual CLI deployment is a separately approved production action.
The documented Vercel target is `thetextas-projects/portfolio` (`dextery.dev`);
verify the linked project and scope before using CLI commands.

Production variables are managed in Vercel, not copied from stale local files.
`.vercelignore` excludes environment files, `.tmp/` fixtures, documentation caches
and browser artifacts from CLI uploads. The reviewed release sequence is:

1. Select the intended first-parent release commit by checking it out in a
   full clone. Check the included manifest with `npm run seo:dates -- --check`.
   Verify the production branch and automatic deployment settings separately.
   A Git-free CLI upload cannot rely on the Git integration for this check.
2. With `vercel` on PATH and the intended CLI account verified, run
   `npm run release:prepare`. This scans committed `HEAD`, extracts that SHA
   into a fresh `.tmp/release-*`, writes its dates there, runs
   `vercel deploy --dry --json` for the explicit project/scope and checks
   for `lib/sitemap-dates.json`. Review the adjacent `.upload.json` and the
   printed SHA. Stop on failure. Untracked files and working edits are not
   part of the candidate. For the following commands **change directory into
   that exact printed release directory**; keep it unmodified.
3. With authorization, build an unpromoted production deployment using
   `vercel deploy --prod --skip-domain --project portfolio --scope thetextas-projects`.
4. Validate that deployment before switching the live domain with
   `vercel promote <deployment-url> --yes`.
5. After confirming promotion and live XML, record the published SHA and
   dates in the original checkout as described in the date policy. Retain
   the previous deployment URL and matching checkpoint for rollback, accounting
   for data/media compatibility.

Photo Graph's Supabase originals are not retained: an old Supabase-only app
cannot be made safe merely by promoting its deployment. Follow the
[R2 rollback constraints](photo-graph-r2-migration.md#owner-approved-source-retirement--2026-10-15).
Shared Worker or backend changes need their own approval and verification.
