<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Dexter Young's portfolio

For domain work, start with [terms and decisions](docs/agents/domain.md).
For GitHub issues, use the
[tracker rules](docs/agents/issue-tracker.md) and [triage labels](docs/agents/triage-labels.md).

## Design and content

Read [PRODUCT.md](PRODUCT.md) before changing the public site. Reuse editorial
components and semantic tokens. Preserve keyboard and touch access, responsive
layouts, embeds, analytics, authentication and fallbacks.

For a new direction, follow the [research brief](PRODUCT.md#new-visual-directions).
Keep private and unreleased material out of searches. Compare options in writing,
recommend one and wait for Dexter's choice. Prototype only that direction.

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

Inspect configuration first. Prefer scripts in the owning repository.
Get explicit approval for the target and operation before production changes,
pushes, deployments or destructive work. Protect unrelated services, networks,
buckets and volumes. Keep secrets and private configuration out of Git.
Only expose public values through `NEXT_PUBLIC_*`.

Authorize each admin operation on the server. Keep service keys and privileged
operations out of browser bundles. Preserve authentication, database policies,
Storage permissions and browser protections. Check [admin access](docs/photo-graph-admin.md)
and [shared media permissions](docs/shared-media.md) before changing roles or uploads.

## Photo Graph

Read [command safety](docs/photo-graph-admin.md#inspection-and-command-safety)
before data or infrastructure commands. Start remote inspection with
`npm run photo-graph:doctor`. Its delivery sample cannot verify a backup.
Never diagnose failures with production writes. Inspect failures and confirm
the project, database, storage target and overwrite risk before any write.
**Check R2 Access** writes to private staging and requires approval.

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
Neither retired Supabase originals nor the static snapshot can restore the
catalogue. Copy every required R2 original back and verify its bytes for a
Supabase rollback. Reserve `deploy/supabase-image-cache/` for recovery.
Never restore it, change credentials or alter managed services for an old diagnostic.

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
