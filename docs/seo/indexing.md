# Search metadata and indexing

## Sources and route policy

`lib/site-config.ts` holds identity and official profile links. `lib/seo.ts`
defines public-page metadata and preview images. `PUBLIC_PAGES` reads its
`lastModified` values from `lib/sitemap-dates.json`.

Project imagery/dimensions come from the shared catalogue. Public pages include
Open Graph/Twitter previews, JSON-LD and permission for large Google image
previews. `/sitemap.xml` includes project posters on the portfolio and each
project's own poster on its page. Page entries come only from `PUBLIC_PAGES`.
The Nepobabies submodule has one canonical landing page at
`/projects/nepobabiesruntheunderground`. Its Git pointer supplies the content
revision for sitemap dates. The old component route and `index.html` redirect
to that page. External destinations remain ordinary links. Tests and the HTTP validator require every sitemap page
URL to belong to `https://dextery.dev`.

Project cards expose permanent links alongside the interactive browser.
Experience routes remain crawlable with `noindex, nofollow` so crawlers can read
their restrictions. Admin/API paths are blocked in robots.txt. Legacy public
routes remain crawlable so their permanent redirects or 404s can be observed.
The seven former `/projects/<project>` article routes permanently redirect to
`/write-ups/<project>`, preserving queries; experience/media paths stay unchanged.
The `/write-ups` redirect targets the homepage About article list.

The homepage renders directly at `/` with HTTP 200 and a domain-root canonical,
Open Graph URL and JSON-LD. Only `/` appears in the sitemap. `/portfolio` remains
a 200 compatibility alias declaring `/` as its canonical; it does not redirect
back because browsers may still cache the former permanent `/` → `/portfolio`
redirect. Current navigation and section links use `/` and its fragments.

## Sitemap dates

Use the **UTC date of significant public change**. The committer date is an
estimate, not proof of publication.

### One-time setup for developers and agents

Use a full clone, the project's Node version and `npm ci`. Review `.githooks/`
and `scripts/seo/date-hooks.mts`. Check `git config --show-origin --get core.hooksPath`
and `.git/hooks/` for existing hooks. If there is no custom hook setup:

```bash
git config --local core.hooksPath .githooks
```

This is local Git configuration, shared by linked worktrees. Repeat for a
new clone, including an agent's separate clone. If you already have hooks,
chain the corresponding scripts instead of replacing them. Pass the original
ref list to each pre-push check (standard input can only be read once).
To undo the setup above, use `git config --local --unset core.hooksPath`.
Installing dependencies, CI and Vercel builds never install hooks.

### Normal Git workflow

Stage the intended files, then use ordinary `git commit` and `git push`,
including on `main`. `pre-commit` and `pre-merge-commit` compare the index
tree against `HEAD` using Git's committer clock. They stage only the generated
`lib/sitemap-dates.json` when necessary. They don't create a second commit,
rewrite history, or push. Review any flagged logic changes before pushing.
Use `git add -p` for partial changes rather than passing paths to `git commit`.

Git can freeze a merge tree before calling `pre-merge-commit`. If a local
merge needs different dates (for instance across UTC days), the hook stages
the correction and pauses. Review it and finish with `git commit --no-edit`.
Fast-forwards and merges with correct dates need no extra step.

`pre-push` checks each outgoing branch tip against its **actual** history,
manifest and publication state, even if a different branch is checked out.
It blocks stale dates rather than trying to replace a commit mid-push. This
also catches a commit crossing UTC midnight, amendments, and Git operations
that can skip commit hooks (including reverts, rebases and cherry-picks).
If blocked, check out the affected tip with a clean index, review
`npm run seo:dates`, then use `git commit --allow-empty -m "Correct sitemap dates"`
with the hooks enabled and retry the push. The hook adds the correction.

The committed manifest is what Vercel builds. Web edits and server-side
merges or squashes bypass local hooks. The Actions `dates` job checks the PR
head for feedback and runs again on the actual `main` push SHA with full
history. A merge on a different UTC day can fail even if the PR passed.
Vercel's [blocking production check](../development.md#frontend-deployment)
holds automatic promotion until that commit passes. For a stale merge, use
the correction procedure above on an up-to-date `main` checkout. Resolve
invalidated SHA overrides after rewriting history.

### Reports and fallback without hooks

```bash
npm run seo:dates               # read-only, compares published snapshot to HEAD
npm run seo:dates -- --check    # read-only, fails on stale or unverifiable input
npm run seo:dates -- --prepare  # manual fallback after committing content
```

Without hooks, review and commit the prepared manifest before pushing, then
verify `--check` at the exact tip.
The CLI [release procedure](../development.md#frontend-deployment) also
prepares dates inside the actual upload directory before the dry run.

### Publication history and overrides

`scripts/seo/published.json` records the latest confirmed promotion.
The scanner walks first parents from that checkpoint, comparing each snapshot
to its predecessor, including merges. The last qualifying commit in that order
wins (`%ct`, UTC), even for non-monotonic clocks. Returning to published
content retains its date. Builds, shallow clones and Git-free uploads use the
prepared file directly. Incomplete history blocks fresh preparation; restore
full history rather than inferring a creation date.

The initial `e81dec2` checkpoint predates the Anya Kasuri article.
Only `anyaKasuri` may be absent from a historical registry. Checkpoint dates must exactly match the
registry at that SHA. Older targets omit the article; the first tree registering
it supplies its initial UTC estimate, including the pending index during commit.
A registered article missing its route or MDX, or a later disappearance, stops
preparation. Do not backfill an earlier publication date.

The comparison follows page imports, MDX, example data and assets, visible
component copy, catalogue fields, links and metadata. Shared site JSON-LD is
emitted on every page. Navigation boilerplate and other projects inside
embedded browsers don't make an article new. Review flagged logic changes
(especially interactive demonstrations), dynamic content and new component
or data sources before release. Static analysis cannot establish their public
significance. Keep the page mapping and its tests current.

For exceptions add an entry to `overrides` in `scripts/seo/published.json`.
Use a registry key, a full commit ID from `git log --first-parent`, one action
and a short reason. Choose a commit between the current checkpoint and the
target, inclusive. Only `published` applies to the checkpoint itself.

This historical example uses the initial checkpoint. Its commit ID no longer
applies to the current release:

```json
{
  "page": "photoGraph",
  "sha": "e81dec218ee1051e7c4485c1e9d8f7b7da1db4a4",
  "action": "published",
  "date": "2026-12-16",
  "reason": "Verified public gallery update"
}
```

`include` counts that commit; `exclude` skips it for that page. Omit `date`
for both. `published` uses a verified `YYYY-MM-DD` instead, including a held
release, later promotion or CMS-only change (bind to the revision serving it).
Never use admin save times, object timestamps or today's date. Decisions
apply at their SHA only; a later substantive update supersedes them. Stage
the override file and commit normally. Keep reasons free of sensitive information.

**Only after confirmed promotion**, copy the exact promoted source SHA into
`sha`, its verified page dates into `dates`, and retire consumed overrides.
Reconcile any publication-day differences in the tracked manifest and review
the correction for release. Record the checkpoint in source control, then run
`--check`. A failed or unpromoted candidate must not move this checkpoint.
For rollback restore the verified checkpoint for the version actually served.

## HTTP validation

```bash
npm run build
npm start
```

In a second terminal:

```bash
npm run seo:validate
```

The default target is `http://localhost:3000`. For a separately requested
post-deployment check, use
`npm run seo:validate -- --base-url https://dextery.dev`.

The validator only makes GET requests and exits nonzero on failure. It checks
ordinary/Googlebot agents, page status, titles, descriptions, canonicals,
server-rendered content/links, sitemap URLs/images/dates, crawl rules,
experience-page noindex, the legacy homepage alias, legacy redirects and the
removed preview's 404.
Local pages intentionally declare production canonicals.

Pages must emit exactly one canonical link inside `<head>` and none elsewhere.
Comparisons normalize absolute URLs because Next.js emits the domain-root
canonical without a trailing slash; `https://dextery.dev` and
`https://dextery.dev/` identify the same homepage.
Title checks also use `<head>` so SVG accessibility titles cannot cause false
failures. Only when targeting `https://dextery.dev`, the validator additionally
checks HTTP and `www` redirect chains for the portfolio and Grailed Plus.
It requires permanent HTTPS redirects preserving path/query and ending in
HTTP 200 on the non-`www` canonical. Local checks do not probe these production
redirects. Offline regression tests cover both checks.

These smoke checks do not prove Google access or indexing, and do not change
Search Console or hosting settings.

## Hosting and Search Console

The recorded Vercel domain configuration redirects `www.dextery.dev` to
`dextery.dev` permanently with HTTP 308 rather than the automatic temporary 307.
When separately authorized to change hosting settings, verify path/query
preservation, for example
`https://www.dextery.dev/grailed-plus?view=hero` →
`https://dextery.dev/grailed-plus?view=hero`. HTTP should also permanently
redirect to HTTPS. Repository checks do not configure hosting.

After an approved deployment, submit `https://dextery.dev/sitemap.xml` in Search
Console and inspect priority canonicals such as `/`,
`/write-ups/photo-graph` and `/grailed-plus`. Use **Test Live URL** to inspect
rendered content/canonical selection and **Request indexing** where appropriate.
The URL Inspection API reports recorded status; it cannot perform those actions.
Do not use Google's restricted JobPosting/BroadcastEvent Indexing API for
ordinary portfolio pages.

Investigate affected URLs before treating duplicate, unauthorized (401) or
crawled-but-unindexed counts as defects. Redirect sources and protected endpoints
may be intentional exclusions. After deploying this routing change, the four
HTTP/HTTPS and www/non-www homepage variants should end at `https://dextery.dev/`;
the HTTPS non-www root must return 200 directly. “Page with redirect” is expected
only for redirecting variants. The legacy `/portfolio` alias declares the root
canonical. Inspect the final canonical instead.
For an old malformed sitemap report, compare its last-read date with live XML
and resubmit the current sitemap. The October 6, 2026 coverage export has only
aggregate counts and a chart ending September 20; it cannot establish current
URL-level problems.

Read-only Search Console OAuth permits audits, not sitemap submission: submission
requires `https://www.googleapis.com/auth/webmasters`. The recorded
20 November 2026 attempt failed for insufficient scope despite property-owner
permission. Until reauthorized, use the Search Console UI.

Search appearance/indexing remain Google's decision. Homepage and `WebSite`
structured data now render at the canonical domain root, matching Google's
site-name placement guidance. Historical audit evidence (including the former
`/` → `/portfolio` routing) is under
[`2026-10-27/dextery.dev-audit/`](2026-10-27/dextery.dev-audit/).
