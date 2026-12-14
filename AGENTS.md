<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Project

This repository contains Dexter Young's personal portfolio at `dextery.dev`.

The site presents software, creative technology, photography, design, and other technical/creative work. It includes conventional portfolio pages as well as interactive project experiences such as Photo Graph and Grailed Plus.

The application uses:

- Next.js App Router
- React
- TypeScript
- Tailwind CSS v4
- Framer Motion
- D3.js
- `react-force-graph-2d`
- Supabase Postgres/Auth and legacy upload compatibility
- Cloudflare R2 and the shared image/media Worker for published Photo Graph media
- Spotify Web API
- Sharp
- Vercel Analytics and Speed Insights
- Vercel for frontend hosting

The Supabase backend is self-hosted through Coolify.

## Research for new visual directions

When the brief calls for a new visual direction here, research relevant public
examples automatically before recommending options. Skip external research for
routine fixes, approved designs and extensions of established patterns unless
requested. Keep private material and unreleased client details out of searches.

For the project index and write-ups, look at editorial portfolios and interactive
case studies. For Photo Graph, study spatial navigation, legibility and how a
visitor returns to the same photograph. Preserve the distinction between the
article and interactive experience described in PRODUCT.md.

Link the examples you actually inspected. Explain which design decision each
informs and what would conflict with this site's identity. If browsing is
unavailable, say so and distinguish existing references from new research.
Give a short written comparison with a recommendation. Wait for my choice
before prototyping only the selected direction.

## Backend / Server Access

The backend server is reachable over Tailscale using the MagicDNS hostname:

`gmkserver.tail077753.ts.net`

SSH using:

```bash
ssh dextery@gmkserver.tail077753.ts.net
```

SSH may require authentication or approval from the human developer.

Only access the server when the task actually requires inspecting or modifying production infrastructure, Coolify, Supabase, Postgres, Storage, image transformation, the image-cache service, networking, Docker, or related backend services.

Do not SSH into the server for ordinary frontend work that can be completed and validated from the repository.

Never store SSH credentials, database passwords, API keys, Supabase service-role keys, Spotify secrets, access tokens, refresh tokens, or other secrets in the repository.

Treat the server and its Supabase installation as production infrastructure. Do not perform destructive operations such as deleting production data, dropping tables, deleting storage buckets, recreating services, removing Docker volumes, changing unrelated Coolify services, or modifying networking unless the human developer explicitly requests it.

Prefer repository-controlled configuration and reproducible scripts over undocumented manual changes to production.

## Next.js

This project uses Next.js 16.

Its APIs and conventions may differ from older Next.js versions. Follow the Next.js instructions at the top of this file and consult the installed documentation under `node_modules/next/dist/docs/` when working with unfamiliar or version-sensitive behavior.

Use the existing App Router architecture.

Be deliberate about Server Component and Client Component boundaries. Do not add `"use client"` unless the component actually requires client-side state, effects, browser APIs, or event handling.

Preserve existing:

- redirects
- metadata
- canonical behavior
- sitemap generation
- robots behavior
- security headers
- remote image configuration

when changing routing or site structure.

## Design System

The design direction is intentional and should remain consistent across the portfolio.

The core aesthetic is:

- monochrome
- editorial
- restrained
- sharp
- functional
- authentic
- unpretentious

The interface uses dense uppercase metadata, fluid display typography, thin rules, compact spacing, solid surfaces, and project media as the primary source of color.

All first-party frames, cards, panels, buttons, form controls, navigation elements, and media containers should remain square.

Do not introduce:

- rounded cards or containers
- pill-shaped UI
- glassmorphism
- backdrop blur as decoration
- decorative gradients
- drop shadows
- unnecessary bright accent colors
- generic dashboard aesthetics
- ornamental UI that competes with project content

Circles should only be used where the existing design system intentionally calls for them, such as native controls, specific interaction handles, or external/avatar imagery.

Prefer extending shared editorial primitives and semantic design tokens over creating page-specific UI conventions.

Reuse existing components before introducing new equivalents.

When restyling an existing feature, preserve its behavior. Do not unintentionally remove authentication, project interactions, embeds, analytics, responsive behavior, accessibility, or fallbacks while changing presentation.

Experimental visual treatments are appropriate inside individual project experiences when they strengthen the project. Keep the surrounding portfolio interface calm and legible.

## Project Content

Project metadata should remain centralized in the existing data/catalog architecture when possible.

Do not duplicate project titles, descriptions, links, technologies, dates, or other metadata across multiple components when an existing shared source can represent it.

The homepage, project browsing interfaces, case studies, and navigation should remain consistent with one another.

Treat public project URLs as persistent unless the task explicitly involves changing routing. Add redirects when replacing existing public routes where appropriate.

Use the [repository hooks](docs/seo/indexing.md#sitemap-dates) for commits and pushes, including direct work on `main`. Verify `git config --get core.hooksPath` in a new clone; don't replace existing hooks without approval. Stage specific files and use normal `git commit` and `git push`. The hooks prepare `lib/sitemap-dates.json` from staged content and verify outgoing commits. If hooks are unavailable, follow the manual fallback before pushing. UTC committer dates estimate significant changes; verified UTC publication dates take precedence. Preserve overrides and the post-promotion checkpoint.

## Supabase

Supabase is used for Photo Graph data, Auth, and in-flight legacy upload recovery.
Published Photo Graph media are delivered from Cloudflare R2. The old Storage
bucket remains for compatibility but contains no retained Photo Graph originals;
a Supabase-only rollback requires reverse-copying and verifying required R2 bytes.

The production Photo Graph Storage bucket is:

`dextery.dev`

Preserve compatibility with the existing bucket and existing `storage_path` values unless the task explicitly requires a storage migration.

The primary Photo Graph schema is defined in:

`supabase/photo-graph-schema.sql`

The graph currently includes data structures for:

- nodes
- edges
- generated nearest-neighbor relationships
- color features
- image dimensions
- model/version metadata
- graph settings

Photo Graph database functions and service-role-only operations are part of the data pipeline. Do not weaken their authorization or expose privileged operations to browser code.

Keep privileged Supabase credentials server-side.

Never expose a service-role key, database password, or other privileged credential through a `NEXT_PUBLIC_*` environment variable.

## Photo Graph

### Source-retirement update — 2026-10-15

The owner subsequently authorized deletion of the 102 redundant Photo Graph
Supabase originals and six unjournaled `_pending/` uploads. The exact 108 paths
were removed via Storage API after fresh R2 checksum verification; bucket
`dextery.dev` is empty. All 103 R2 originals and graph nodes remain. This
supersedes retained-original/pending-object statements elsewhere in this file.
Do not assume Supabase rollback copies exist. The static fallback now resolves its
45 available legacy snapshot nodes through R2; it is not a complete catalogue
backup. The standalone render cache was separately retired on 2026-10-30.

Photo Graph is both an interactive user-facing feature and a data-processing pipeline. Changes to it should account for both.

Relevant application and domain logic lives primarily under:

- `lib/photo-graph/`
- `app/admin/photo-graph/`
- `scripts/photo-graph/`
- `supabase/photo-graph-schema.sql`

Do not treat generated graph relationships, color features, storage paths, image dimensions, or model/version metadata as arbitrary data.

Preserve compatibility between:

- database schema
- graph-generation scripts
- runtime graph loading
- admin functionality
- image storage
- color-feature extraction
- edge/neighbor generation

when changing any one of these areas.

Do not manually rewrite generated graph datasets when a repository script exists to perform the operation reproducibly.

### Safe inspection

Before performing Photo Graph infrastructure or data work, prefer:

```bash
npm run photo-graph:doctor
```

The doctor uses GET/HEAD requests and a database TCP reachability probe. It checks
a provider-qualified original/transform and discovers the neighbor RPC through
PostgREST's OpenAPI schema without invoking it. It does not inventory every object
or verify all checksums. Inspect failures before reaching for mutating commands.

### Mutating commands

The following commands can modify production data, schemas, storage, or persisted graph state:

```bash
npm run photo-graph:apply-schema
npm run photo-graph:migrate
npm run photo-graph:rename-storage
npm run photo-graph:backfill-dimensions
npm run photo-graph:backfill-colors
npm run photo-graph:fix-cache-control
npm run photo-graph:activate-ciede2000
```

Do not run mutating Photo Graph commands against production merely as a diagnostic step.

Before running one, confirm:

- the requested task actually requires it
- the target Supabase project is correct
- the database connection points to the intended instance
- the operation will not unintentionally overwrite or destroy existing data

Do not perform migration, storage-renaming, mass-backfill, schema-application, or model-activation operations unless required by the task.

Use non-mutating validation and analysis commands where possible.

## Photo Graph Models

Photo Graph supports versioned image/color feature models and generated neighbor relationships.

When modifying similarity or color-processing logic:

- preserve explicit model/version information
- do not silently reinterpret existing persisted features using a new algorithm
- regenerate dependent neighbor data when required by a model change
- keep persisted data and runtime assumptions in sync
- use the existing validation and benchmark tooling rather than relying only on visual inspection

Relevant commands include:

```bash
npm run photo-graph:analyze
npm run photo-graph:validate-edge-generation
npm run photo-graph:validate-color-models
npm run photo-graph:extract-colors
npm run photo-graph:benchmark-colors
```

When introducing a new model or feature representation, prefer versioning it rather than changing the meaning of previously stored values in place.

## Image Delivery

All 103 Photo Graph originals are served from published R2 under `/photo-graph/`
on the shared image/media Worker domains. The 102 migrated Supabase originals
and six historical pending objects were deleted with separate owner approval.
Mixed-provider reads and recoverable in-flight Supabase uploads still need their
legacy Storage path; absent providers must continue to mean Supabase outside the
explicitly migrated static snapshot.

R2-backed transforms use the shared Worker; Supabase-backed legacy transforms
use Supabase's image-render endpoint. Neither uses Vercel image transformations
for Photo Graph media.

### Render-cache retirement — 2026-10-30

With explicit owner approval, the standalone Coolify NGINX image-cache service,
its dedicated network, and its derived-cache volume were removed after verifying
direct Kong delivery of identical legacy image bytes. Supabase database/Auth,
Storage originals and imgproxy were preserved. Legacy render URLs now bypass the
sidecar; the seven-day cache override and `X-Image-Cache-Status` header are no
longer production requirements. R2-backed delivery is unchanged.

The retained `deploy/supabase-image-cache/` source is recovery-only. Do not restore
it or alter production credentials to satisfy an old diagnostic. The doctor now
checks provider-aware public delivery, not the retired service's headers or TTL.

Do not modify or retire the managed Supabase stack as a consequence of removing
this standalone cache. Detailed retirement evidence and recovery notes live in
the shared infrastructure repository at `docs/supabase-image-cache-retirement.md`.

## Admin

Admin functionality exists under:

`/admin`

The current admin area includes Photo Graph management.

Treat administrative operations as privileged even when their UI lives inside the same Next.js application as the public site.

Do not move secrets or privileged Supabase operations into browser bundles.

Do not rely solely on hiding a control in the interface as an authorization boundary.

When modifying admin workflows, preserve failure handling so a partially completed Storage or database operation does not silently leave inconsistent Photo Graph state.

## Spotify

The site contains Spotify integration and OAuth-related routes.

Keep Spotify client secrets, access tokens, and refresh tokens server-side where applicable.

Do not expose private Spotify credentials through `NEXT_PUBLIC_*` variables.

Preserve existing OAuth redirect behavior and authentication flow when modifying Spotify functionality.

Do not replace the existing integration with hard-coded data merely to avoid handling authentication or API failures.

External API failure states should degrade gracefully rather than breaking unrelated portfolio content.

## Development

Use the existing project scripts.

Primary development commands:

```bash
npm run dev
npm run lint
npm run typecheck
npm run format:check
npm run check
npm run build
```

For normal code changes, run:

```bash
npm run check
```

before considering the work complete.

`npm run check` runs:

1. ESLint
2. TypeScript type checking
3. Prettier validation

Fix issues introduced by your changes.

Do not make unrelated refactors solely to clean up pre-existing warnings or errors unless requested.

Run:

```bash
npm run build
```

when changes could affect:

- production builds
- routing
- metadata or SEO
- server/client boundaries
- API routes
- authentication
- environment variables
- Supabase integration
- Next.js configuration
- image configuration
- deployment behavior

Use the Photo Graph-specific validation commands when modifying the corresponding pipeline.

## Formatting

The repository uses Prettier and `prettier-plugin-tailwindcss`.

Follow the existing formatting rather than manually reordering Tailwind classes.

Use:

```bash
npm run format
```

only when formatting changes are actually required.

Do not generate large unrelated formatting diffs.

## Infrastructure

Infrastructure configuration stored under `deploy/` should be treated as production configuration.

For changes involving Docker, NGINX, Traefik, Coolify, Supabase networking, or cache volumes:

- inspect the existing configuration before editing it
- preserve unrelated services
- avoid destructive Docker operations
- do not delete persistent volumes unless explicitly requested
- keep environment-specific values out of committed files where appropriate
- update documentation when operational behavior changes

Changes to the standalone image cache should not require modifying unrelated Supabase services.

## Security

Do not commit:

- `.env` files containing secrets
- access tokens
- refresh tokens
- API secrets
- Supabase service-role keys
- database passwords
- SSH credentials
- private keys

Browser-visible environment variables must contain only values intentionally safe to expose publicly.

Preserve the existing security headers in `next.config.ts` unless the task specifically requires changing them.

Avoid weakening authentication, database authorization, Storage permissions, OAuth protections, or browser security policies merely to make an implementation easier.

## Documentation

Update `README.md` in the same change whenever a modification changes:

- setup or development instructions
- environment variables
- Photo Graph architecture
- database schema
- Storage architecture
- data migration procedures
- admin workflows
- image delivery or caching
- infrastructure
- deployment procedures
- operational commands

Keep README instructions consistent with the actual implementation.

Do not add README changes for trivial internal implementation details that do not affect how the project is configured, operated, understood, or used.

For experimental ideas, future work, or unfinished concepts, prefer an issue or a clearly identified design note rather than turning the README into a TODO list.
