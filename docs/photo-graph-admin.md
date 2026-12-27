# Photo Graph administration and maintenance

Production actions require explicit authorization for the intended target.
Never change production data, schema, storage or model settings to diagnose
a failure. Preserve originals, recovery journals, providers, paths and versioned
features. See [command safety](#inspection-and-command-safety) before running a script.

## Sign-in and configuration

`/admin` manages Photo Graph uploads, photos and graph defaults. Sign-in/out keeps
the URL. Former `/admin/photo-graph`, `/admin/photo-graph/login` and
`/admin/photo-graph/upload` routes permanently redirect here.

For an approved environment:

1. Create or identify a Supabase Auth email/password account with confirmed email.
   There is no public registration flow.
2. Set server-only `SUPABASE_ADMIN_USER_IDS` to its UUID, or a comma-separated list
   for multiple administrators. Missing/empty denies legacy graph access.
3. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
   server-only `SUPABASE_SERVICE_ROLE_KEY` for the same project. Auth uses the
   anon key; privileged graph operations use the service role.
4. Restart locally, or follow the separately approved deployment procedure, then
   sign in with the account's email/password. `PHOTO_GRAPH_ADMIN_PASSWORD` and
   `PHOTO_GRAPH_SESSION_SECRET` are obsolete; the old shared-password sessions
   are not accepted.

Supabase tokens use HttpOnly cookies. `proxy.ts` refreshes them only for admin
pages/APIs. Both the page and each `/api/admin/photo-graph/` data route validate
the current user through Auth and check the configured graph policy.
Sign-out ends the current session, not other devices. Browser signed-upload
handling is separate from authentication. Reference:
[Supabase server-side Auth](https://supabase.com/docs/guides/auth/server-side/creating-a-client).
The Auth flow itself requires no Storage policy/data migration.

`npm run admin:validate-auth` checks authorization/login/refresh/sign-out using
an isolated local Auth stub, not production. See [development](development.md#tests).

## Owner operations

The UI is pinned in `lib/shared-cms/release.json` from `dextery-infrastructure/cms`.
`app/admin/admin-workspace.tsx` and `app/admin/workspace.css` adapt that release
to the portfolio header, rules and typography for sign-in, Photo Graph and
Operations. The System, Light and Dark appearance setting applies to the
workspace and graph preview independently of the public portfolio.

Graph preview, Uploads, Photos and Media switch between focused editor views; the
current view is underlined in the navigation and recorded in the URL fragment.
Unsaved model/runtime settings, selected files and browser recovery survive view
changes. The live preview sits above the model controls on narrow screens and
beside them on wide screens. **Enlarge** opens the same current preview in a
keyboard-accessible dialog; Close or Escape returns to the editor.

**Graph defaults** expands the existing runtime and collision controls. Model
and runtime defaults still save separately, only through the authenticated server
endpoints; changing a control or opening a preview does not publish anything.
Each **Save as Default** saves the settings shown when you press it. Edits made
while that save is pending stay in the preview until you save again or reset.
**Add photos** opens Uploads. Check pending recovery before choosing another batch.
**Photos** filters the loaded catalogue by node ID or storage path. Select a
thumbnail for its image and expandable **Usage & source** metadata, then choose
Delete to review removal. Delete review lists connected photos and does not
remove them. Escape cancels before submission. Missing/failed thumbnails are
labelled, never replaced with sample photographs. Storage-backed thumbnails
use a 640px transform and the detail dialog requests 1280px on demand.

### Media and unused originals

**The chosen rollout is inspection-only; permanent Media file deletion is not
activated.** `CMS_MEDIA_DELETE_ENABLED` is server-only and default-off. Missing,
empty, false or any value other than the exact string `true` disables the new
Media cleanup POST, including absent-object reconciliation. Leave it unset or
false for this rollout; any future activation requires separate owner approval.
Do not introduce a `NEXT_PUBLIC_*` variant or a browser toggle.

Authenticated GET inspection remains available and returns only a
`deleteEnabled` capability boolean, not server configuration or credentials.
When false (or missing from an older response), Media explains inspection-only
mode and hides both permanent-deletion and reconciliation controls. The server
checks its own flag on every POST, before loading a cleanup job or performing any
cleanup mutation, so a forged/stale enabled capability cannot bypass it.
This flag is not a global deletion switch: existing Photos catalogue withdrawal
and its associated original cleanup remain unchanged. No unreviewed cleanup
endpoint or bulk retry is enabled.

**Media** inspects editor-managed Photo Graph uploads. **In-use graph assets**
reuses the Photos contact sheet and opens the existing photo inspection in Photos.
It includes only storage-backed nodes, not external embeds or repository assets.
The graph section describes the last loaded snapshot, not a live bucket listing.
Catalogue Delete still has its separate withdrawal review; it is not a claim
that a currently public original is unused.

**Withdrawn uploads · queued cleanup** reads the existing durable R2 deletion
queue through authenticated `GET /api/admin/photo-graph/cleanup`. Opening or
refreshing Media never deletes a file. It shows at most 100 pending jobs and
explicitly discloses more results. It does not enumerate buckets or infer that a
file is unused because it is old, unlisted, disconnected or absent from one view.

Each original is **Unused**, **In use**, **Protected** or **Uncertain**. A canonical
R2 key must match the queue's immutable node ID and provider. Current database
references (including external URL aliases), checked-in static fallback references (conservatively including its
unavailable historical nodes), and unfinished upload reservations protect it.
Failed checks never become unused. The same guards now protect immediate
post-withdrawal R2 cleanup; fallback references therefore intentionally leave
some withdrawn originals queued until those references are separately retired.
Node IDs are monotonically reserved and must not be reused or manually reattached
while cleanup is under review; this is not a transaction spanning R2 and Postgres.

Inspect one original for its path, job ID, usage reason and provider-aware preview.
For unused candidates, Media HEADs the published object and records its strong
ETag, last-modified timestamp and measured byte size. Missing/invalid metadata,
HEAD denial or unknown status makes it **Uncertain**, never deletable. Absence
requires both HTTP 404 and the SDK error name `NotFound` or `NoSuchKey`; a generic
404, `NoSuchBucket` or any other error is uncertain, including after DELETE.
The server-computed fingerprint has
two SHA-256 digests: the first binds `r2`, the approved account endpoint, published
bucket and canonical key; the second binds that scope to the observed ETag,
last-modified timestamp and size (or confirmed absence). It contains no credentials.
In a separately approved, flag-enabled environment, **Review permanent deletion**
is available only for a verified unused result while
database writes are available and this browser has no pending/unreadable recovery.
Confirming lists that exact path, object fingerprint and lack of undo/Supabase
backup. The same-origin JSON POST requires one ID, matching path, fingerprint and
explicit confirmation. It authenticates again, repeats all server reference
checks, verifies provider scope and re-HEADs the object. Any changed ETag, timestamp
or size rejects the review. Only a matching object gets a DELETE with its exact
ETag in `IfMatch`; there is no unconditional retry or fallback. A subsequent HEAD
must prove absence before completing the durable job. Media uses a separate R2
client with `maxAttempts: 1`, preventing automatic SDK retries from hiding a lost
DELETE acknowledgement. Photos' existing client/retry policy and catalogue
withdrawal/removal helper are unchanged; these version-bound operations are
specific to reviewed Media cleanup. Client usage labels never authorize deletion.
The old unreviewed bulk retry POST is no longer accepted; Photos' **Review R2
Cleanup** opens Media instead.

A lost DELETE acknowledgement can reconcile only after a fresh HEAD returns
404 with `NotFound` or `NoSuchKey`. A generic 404, `NoSuchBucket`, or any
failed/unknown post-delete HEAD leaves the job pending. Refresh after
an unconfirmed browser response and inspect again; there is no automatic browser
retry. If a pending job's original is already absent, **Review cleanup
reconciliation** / **Confirm absence** completes it without a DELETE, but only
when the Media removal flag is enabled. The
reviewed provider/key scope must still match, including for an old receipt whose
object has disappeared. If a replacement is present, its fingerprint must match
an explicit new review; stale fingerprints never remove it. A completed job
is reconciliation-only and never deletes a newly present object.

The retained snapshot becomes read-only on uncertainty. Authorization denial
clears cleanup data. Journals survive partial object/database completion; no new
schema or permission is needed. Fingerprints are freshness guards, not credentials.
R2 `IfMatch` protects the ETag atomically, not the timestamp/size fields: those are
checked by the pre-delete HEAD. Keep the existing immutable-key/no-overwrite
contract; a same-ETag replacement racing after that HEAD cannot be distinguished
atomically without provider versioning. No live R2 mutation or conditional-delete
capability probe was performed for this local-only change.

Photo Graph generates derivatives on demand through the shared Worker or legacy
Storage, not as editor-owned stored objects. Media has no stored derivatives to
remove and does not purge CDN copies. Unjournaled/unknown files, all private
staging, active recovery originals and legacy Supabase originals remain outside
permanent cleanup. There is no broad Supabase/R2 orphan deletion or repository
asset removal. Usage outside the editor is not globally tracked; the bounded
queue is a known withdrawal workflow, not a general proof of internet-wide non-use.

Local regression coverage uses mocked database/storage and an isolated Auth
browser fixture; it does not contact services, delete real files or deploy code.
The browser server keeps the removal flag off even if the parent environment has
it enabled. Existing opt-in UI fixtures explicitly stub `deleteEnabled: true` and
the removal response; default-off fixtures inspect metadata and verify direct
local POST denial without invoking cleanup.

`CMS_ACCESS_MODE` is server-only. Unset or `legacy` uses `SUPABASE_ADMIN_USER_IDS`;
`shadow` compares the verified user's `cms_has_access('portfolio')` decision
without changing access. `shared` uses only fresh membership, denying lookup
failure. Unknown modes deny. Before switching, verify every approved UUID,
revocation and all independent database/storage guards. Review lost and revoked
permissions before restoring the old mode.

`CMS_OPERATOR_USER_ID` must be the single verified owner Auth UUID. Leave it
unset until the separately reviewed `dextery-infrastructure/operations` database
module and independent operator row are installed. It confers no graph access.
The owner signs in at `/admin`; an owner with graph access opens Operations in
a separate tab, otherwise the owner goes straight to `/admin/operations`.
`/api/admin/operations` revalidates Auth, takes the actor only from that result
and calls database-checked service RPCs. Production writes require the canonical
`https://dextery.dev` Origin. The dashboard returns only projected measurements
and project identifiers. It has no worker credentials or log reader.

Register one of the five existing project keys, then review grants or revocations
against existing Supabase user UUIDs. Granting oneself access is prohibited.
Membership writes govern only clients already using the shared authority; in
legacy or shadow mode also use the site's own procedure for any urgent revocation.
The dashboard shows up to 1,000 current memberships and 200 recent changes.
Expand a shortened account reference to compare the full UUID. Reviews list
memberships from this snapshot, not an Auth directory. For an unconfirmed
change, refresh and check the project, membership and history before retrying.
The UI never retries a write automatically.

Reports from `cms_reporter` become stale after five minutes. The directory
shows their last condition separately from current incidents. On transient
refresh failures the last successful snapshot stays in memory, marked
unverified and read-only. Refresh to unlock changes. An authorization denial
clears the snapshot. To disable operations, remove the operator setting and redeploy through
the approved release procedure. Preserve the membership and audit records.

### Local fleet report

In the authenticated Operations view, **Choose local fleet JSON** opens an explicit
operator-local file picker. Generate the report on demand with the separate
infrastructure CLI, then select it here. The UI does not run that CLI or initiate
fleet probes. It reads the file locally; there is no upload endpoint, local/session
storage, database write or automatic report refresh. Existing authenticated
Operations refreshes continue unchanged.

The report is a versioned, untrusted observation, not proof of authenticity or
effective site access. It cannot register a project or grant membership. Mybrain
is report-only; the five registration/access keys and their authorization checks
are unchanged. The imported snapshot is removed by **Clear local report**, leaving
the Operations view, reloading, sign-out/navigation or a 401/403 authority denial.
A temporary verification failure keeps it labelled read-only/unverified and
disables new imports. An invalid replacement clears the previous import.

Version 1 contract:

```json
{
  "version": 1,
  "sampledAt": "2026-12-12T12:00:00.000Z",
  "checks": [{ "id": "portfolio.http", "ok": true, "status": 200, "ms": 0 }],
  "sites": [
    {
      "id": "portfolio",
      "revision": "abcdef0",
      "deploy": "ready",
      "bytes": 0,
      "bytesPerDay": -100
    }
  ]
}
```

- Maximum 256 KiB UTF-8, 256 unique probes and six unique site records.
- Probe IDs: 1–64 ASCII letters/digits, `.`, `:`, `-` or `_`. `ok` is a required
  boolean; `status` is required nullable HTTP 100–599; `ms` is required nullable,
  finite and nonnegative. Zero is a measurement, not missing. A contradictory
  HTTP error is never displayed as passed solely because `ok` is true.
  `inventory.api.unauthenticated` and `api.gateway.unauthenticated` require
  both `ok: true` and HTTP 401, verifying that anonymous access was denied.
- Site IDs: `portfolio`, `elliot`, `arnaud`, `anya`, `bur1alrites`, `mybrain`.
  Optional revision is 7–40 lowercase hex characters; deploy is `ready`, `error`,
  `building` or `unknown`; bytes is a nonnegative safe integer; bytesPerDay is
  signed and finite. Missing optional measurements remain unknown, never zero.
- `sampledAt` must be a real ISO UTC timestamp ending in `Z` (seconds or up to
  three fractional digits). Samples older than five minutes are stale; dates
  more than 30 seconds ahead are unknown-time observations, not current health.
- Optional raw `reason` and all unrecognized fields are discarded, never retained,
  displayed or logged. Parser/read errors show fixed recovery copy, not source
  contents or filenames. Invalid/duplicate records reject the whole import.

## Required schema

Before enabling recoverable uploads on another instance, review the canonical
[`supabase/photo-graph-schema.sql`](../supabase/photo-graph-schema.sql) and
incremental [migrations](../supabase/migrations/), especially:

- `20261014212606_photo_graph_recoverable_uploads.sql`
- `20261014212629_restrict_photo_graph_upload_rpc_permissions.sql`
- `20261015000937_photo_graph_storage_provider.sql` for provider-qualified media
  and durable R2 deletion jobs.

The first two were recorded as applied to `https://api.dextery.dev` on
14 October 2026; that history is not proof another instance has them.
The journal and registration RPCs must be service-role-only. Explicitly revoke
`PUBLIC`, `anon` and `authenticated`; revoking only `PUBLIC` does not remove
explicit browser-role grants. The upload schema adds recovery without renaming
existing objects/rewriting graph data. Missing registration schema fails safely
without moving/deleting originals.

Schema application is a mutation. Confirm the target, permissions, backup and
reviewed SQL before choosing incremental migrations or the full schema procedure.
The script supports `SUPABASE_DB_URL` (or `DATABASE_URL`/`POSTGRES_URL`) as a full
Postgres URL, or `SUPABASE_DB_URL=<host>:<port>` with `SUPABASE_DB_USER`,
`SUPABASE_DB_PASSWORD` and optional `SUPABASE_DB_NAME`. Inspect
`scripts/photo-graph/database-config.ts` and `apply-supabase-schema.ts` first:
configured remote-server settings can cause an SSH fallback after direct failure.

## Recoverable uploads

The browser saves recovery intent in local storage **before** direct byte upload:
batch UUID, metadata, provider/path and checksum, but no credentials/signed tokens.
`lib/photo-graph/browser-upload.ts` owns that protocol; the admin UI owns feature
extraction/editable state. The upload route authenticates/validates HTTP input;
`lib/server/photo-graph-register-upload.ts` orders publication, commit and cleanup.
`lib/photo-graph/upload-plan.ts` plans destinations, scaling and sparse neighbours
without storage/database I/O.

On registration, the service-role journal reserves immutable metadata and stable
node IDs. Publication retains the temporary source until nodes, relationships,
settings and the completed result commit in one SQL transaction. Revision checks
reject stale graph generation. Retrying the same UUID/payload reuses reserved
assets or returns the committed result, not duplicate nodes; different metadata
or a different admin cannot reuse the key. Object storage is outside that SQL
transaction, so publication and cleanup still need recovery.

**Retry registration** checks originals through the independently authorized
`upload-status` endpoint and resumes received bytes after reload/lost responses.
Independent storage checks run with at most five requests in flight. Results keep
input order; an ambiguous failure stops new checks and waits for started checks
before returning an error, never treating uncertainty as confirmed absence.
For a missing original, reselect the file: recovery verifies SHA-256 and signs
the exact pending path without overwriting an existing object. Select never-
attempted images afterward. Do not clear browser storage while registration is
pending. Once registration has started, the upload key/metadata can also be
recovered from the privileged database journal.

Web Locks serialize upload/seal/register/cleanup across tabs. Other tabs receive
storage events and re-read recovery state under the lock; they cannot register a
growing batch or clear another tab's journal. Missing Web Locks/local storage
fails closed. Sealing before first registration keeps retry metadata immutable.

Cleanup only follows confirmed commit. Failures report warnings, retain browser
state and can retry with the same batch. Incomplete journal entries/copied assets
are intentionally retained; there is no automatic age-based abandonment cleanup.
Unregistered staged uploads may have only browser recovery intent, not a database
journal. Do not delete either kind as a diagnostic.

See [R2 configuration and diagnostics](photo-graph-r2-migration.md#application-configuration-and-diagnostics)
for the write-provider flag, bucket-scoped credentials, staging privacy,
**Check R2 Access** and **Review R2 Cleanup**. Legacy batches keep their original
provider even after a deploy. Missing provider metadata still means Supabase
outside the explicitly migrated static snapshot.

## Inspection and command safety

In **Manage photos**, select a photo and expand **Usage & source** for its provider/source
reference, graph visibility, connected node IDs, recorded colour features and
dimensions. These describe the last loaded graph, not unsaved model previews or
verified original availability. The static fallback is labelled separately; it
does not confirm membership in the live catalogue. Usage outside Photo Graph is
not tracked by this view. Failed refreshes retain previous metadata with an
inline error and disable writes until a successful refresh.

The upload area also distinguishes this browser's saved upload/registration
phase from confirmed publication. It does not query server recovery journals,
and absence of a local recovery record does not prove server work has finished.

Start infrastructure investigation with `npm run photo-graph:doctor`. It contacts
the configured services via HTTP GET/HEAD plus a database TCP reachability probe.
It samples provider-qualified original/WebP delivery and discovers RPCs through
PostgREST OpenAPI without invoking a mutating function. It is not a complete
object/checksum inventory. An internal-only database socket is a warning.
A local credential failure does not justify rotating production keys, weakening
RLS or restoring retired services.

| Command suffix after `npm run`    | Effect                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------ |
| `photo-graph:doctor`              | Non-mutating configured-service inspection.                                    |
| `photo-graph:apply-schema`        | Applies SQL; may fall back to configured SSH.                                  |
| `photo-graph:migrate`             | Imports legacy Firebase data into Supabase.                                    |
| `photo-graph:copy:r2`             | Checks a local manifest. `--copy` writes to R2 and requires separate approval. |
| `photo-graph:rename-storage`      | Renames legacy bucket/normalizes paths. Not an R2 copier.                      |
| `photo-graph:backfill-dimensions` | Persists missing dimensions.                                                   |
| `photo-graph:fix-cache-control`   | Changes object metadata.                                                       |
| `photo-graph:extract-colors`      | Generates local versioned feature files.                                       |
| `photo-graph:backfill-colors`     | Extracts and persists features.                                                |
| `photo-graph:activate-ciede2000`  | Persists model/settings/neighbour changes.                                     |

Inspect each script before use; even local-output analysis may read configured
remote originals/data. Confirm the Supabase project, database connection and
operation scope before any mutation. `photo-graph:analyze`,
`photo-graph:validate-edge-generation`, `photo-graph:validate-color-models` and
`photo-graph:benchmark-colors` support model investigation. Keep model/version
meaning explicit and regenerate dependent neighbours deliberately, not by
silently reinterpreting persisted features.

`photo-graph:annotate-benchmark` annotates the saved historical report without
recomputing scores, timings, rankings or its original date; it distinguishes
positive/negative/unjudged results and nullable relevance. A new experiment uses
`photo-graph:benchmark-colors` with its own provenance. The saved seven-query
comparison is not current full-archive accuracy; see the
[walkthrough evidence contract](design/photo-graph-walkthrough.md#evidence-contract-and-supporting-detail).

For storage source-retirement history, reverse-copy requirements and recovery-
only cache source, use the [R2 migration record](photo-graph-r2-migration.md).
The static 45-photo fallback is not a backup, and no Supabase originals remain
in that recorded catalogue. Neither a previous app deployment nor the retained
`deploy/supabase-image-cache/` source replaces a verified media rollback.
