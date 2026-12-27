<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Dexter Young's portfolio

Before exploring a domain, follow the [glossary map](GLOSSARY-MAP.md) and
[decision records](docs/agents/domain.md). For GitHub issues, use the
[tracker rules](docs/agents/issue-tracker.md) and [triage labels](docs/agents/triage-labels.md).

## Design and content

Read [PRODUCT.md](PRODUCT.md) before changing the public site. Reuse the
editorial components and semantic tokens. Keep the surrounding interface
quiet when a project needs its own visual treatment. Preserve keyboard and
touch access, responsive layouts, embeds, analytics, authentication and
fallbacks when restyling.

For a new visual direction, research public examples before proposing options.
For the index and write-ups, study editorial portfolios and interactive case
studies. For Photo Graph, check legibility, spatial navigation and how visitors
return to a photograph. Keep private material and unreleased client details out
of searches. Skip research for routine fixes and approved patterns unless asked.

Link the examples you inspected. Explain which decisions they inform and where
they conflict with this site. If browsing fails, identify the references you
already had. Compare options in writing, recommend one and wait for Dexter's
choice. Prototype only the chosen direction.

Use the [catalogue](app/components/projects/project-catalog.ts) for shared project
details. Keep public URLs stable. If a route must move, redirect existing links.
Preserve canonical URLs, metadata, indexing rules and remote image delivery.
Keep the App Router's server defaults unless a component needs client behaviour.
An external service failure should leave unrelated content usable.

## Production and access

Keep frontend work local. Treat `deploy/`, Coolify, Supabase, R2 and the shared
media Worker as production. Only use SSH for required backend work. Check
Tailscale and reachability first, then use `ssh dextery@gmkserver.tail077753.ts.net`
with any required approval.

Inspect the configuration before editing. Prefer reproducible scripts in the
owning repository. Get explicit approval for the target and operation before
production changes, pushes, deployments or destructive work. Preserve unrelated
services, networks, buckets and volumes. Keep secrets and private configuration
out of Git. Only expose public values through `NEXT_PUBLIC_*`.

Authorize each admin operation on the server. Keep service keys and privileged
operations out of browser bundles. Preserve authentication, database policies,
Storage permissions and browser protections. Check [admin access](docs/photo-graph-admin.md)
and [shared media permissions](docs/shared-media.md) before changing roles or uploads.

## Photo Graph

Read [command safety](docs/photo-graph-admin.md#inspection-and-command-safety)
before running data or infrastructure commands. Start with `npm run photo-graph:doctor`
when remote inspection is necessary. It samples delivery and cannot verify a
backup. Inspect failures before considering writes. Confirm the project, database,
storage target and overwrite risk. Never use production changes to diagnose a
failure. This includes applying the schema, renaming storage, changing cache
metadata, copying data, running migrations or backfills and activating models.
The separate **Check R2 Access** probe writes to private staging and requires approval.

Keep the [schema](supabase/photo-graph-schema.sql), generation scripts, runtime
and admin compatible. Regenerate datasets with the project scripts. Version
model changes, regenerate affected neighbours and run the relevant validators
and benchmarks. Preserve the meaning of stored features, dimensions and paths.

Preserve [upload recovery](docs/photo-graph-admin.md#recoverable-uploads) after
partial writes. Keep the legacy `dextery.dev` bucket. Only the migrated static
snapshot defaults to R2. Rows and upload journals without a provider still use Supabase.
Use the shared Worker for R2 transforms and Storage for legacy transforms.
Keep staging private and reject decoded `_pending` segments at any depth.

Read the [migration record](docs/photo-graph-r2-migration.md) before rollback.
The retired Supabase originals and incomplete static snapshot cannot restore the
catalogue. A Supabase rollback requires copying every required R2 original back
and verifying its bytes. The standalone cache in `deploy/supabase-image-cache/`
is for recovery only. Never restore it, change credentials or alter managed
Supabase services to satisfy an old diagnostic.

## Verification and releases

Run `npm run check` for code changes and the [tests](docs/development.md#tests)
that cover the affected behaviour. Fix failures caused by the change. Avoid
unrelated formatting or refactors. Run `npm run build` when changes can affect
production output, routes, metadata, server or client boundaries, authentication,
environment variables, Supabase, Next.js configuration, images or deployment.

For changes to the project rail, directory, Photo Graph, animation lifecycles
or client dependencies, run the [production budgets](docs/development.md#production-performance-budgets).
Verify that input and visibility changes resume drawing after idle checks.
Show the measured cost and user benefit before raising a limit.

Use the [sitemap hooks](docs/seo/indexing.md#sitemap-dates) even on `main`.
Check `core.hooksPath` in new clones. Never replace hooks without approval.
Stage specific files and use ordinary commits and pushes. If hooks are unavailable,
follow the manual fallback before pushing. Prefer verified UTC publication dates.
Preserve overrides and move the checkpoint only after confirmed promotion.

Update [README.md](README.md) in the same change when setup, configuration,
architecture, schema, storage, migrations, admin workflows, media delivery,
infrastructure or operating procedures change. Keep speculative work in issues
or design notes.
