# Shared media administration

The portfolio has two shared-media workspaces. Both use verified Supabase
sessions. Their permissions and media credentials are separate:

| Workspace                                | Access                                                                                                                                                   | Server settings                                                                                                                                                                   |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin/media` (Fleet media)             | UUID in the explicit comma-separated `DEXTERY_MEDIA_OWNER_USER_IDS` allowlist. No implicit permission from `CMS_OPERATOR_USER_ID` or project membership. | `DEXTERY_MEDIA_ORIGIN` and `DEXTERY_MEDIA_OWNER_TOKENS_JSON`, a JSON object with separate bearer values for `portfolio`, `anya`, `arnaud`, `elliot`, `bur1alrites` and `mybrain`. |
| `/admin/write-up-media` (Write-up media) | Portfolio edit access (the same `CMS_ACCESS_MODE` and project membership evaluation as Photo Graph). Owner access alone does not authorize editing.      | `DEXTERY_MEDIA_ENABLED=true`, `DEXTERY_MEDIA_ORIGIN`, and `DEXTERY_MEDIA_TOKEN` scoped to the `portfolio` project.                                                                |

Set these values on the server only. The shared origin is a canonical HTTPS
origin, with no credentials or path. Missing owner credentials make the
affected site unavailable; Fleet media never falls back to the Portfolio
editor token. Upload and publication use the same project credential and
never read the owner token map. The shared media contract is maintained in
`dextery-infrastructure/docs/media-api.md`.

Fleet media counts managed assets and records from the imported legacy
inventory. Records with the same site, media kind and native ID count once.
The legacy inventory is a snapshot. Matching uses bounded server-side lists
(up to 1,000 rows per catalogue when both have records). Incomplete matches
leave the combined count unavailable. Published references, original and
generated sizes, and processing status describe managed media only.
When the media service does not supply an authoritative
usage report, the dashboard can count a bounded complete managed catalogue but
shows managed storage and job measurements as unavailable. Declared source sizes are
not R2 inventory. Select a site to browse its managed assets. A signed
preview can expire; use **Reload preview** to request a new one. **Legacy
inventory** is a separate read-only list for the selected site. A missing
inventory is reported as unavailable; it does not block managed media or count
as an empty catalogue. Legacy entries have no preview or retry actions.

**R2 storage** uses Cloudflare Analytics independently of catalogue sizes.
Set `DEXTERY_MEDIA_CF_ACCOUNT_ID` and `DEXTERY_MEDIA_ANALYTICS_TOKEN` as
sensitive server-only settings in production. Scope the token to Account
Analytics Read on the one hosting account. The owner-only storage route
queries the dedicated media buckets listed in `lib/server/media-storage.ts`
for configured sites. Keep that list current when bucket assignments change.
It returns only site totals and timestamps. No R2 object permissions are required.

**Refresh usage** reads the latest payload size per bucket, including staging,
private and public files. Cloudflare readings can lag; the dashboard shows
the oldest contributing sample. Missing readings within the last two hours
make that site's storage unavailable. The fleet total requires all six sites.
Storage can include files outside the catalogues and multiple copies or
renditions of one asset. It does not measure billing or backup coverage.

In Write-up media, choose the original file to upload. To recover a paused or
interrupted transfer, choose **Resume this upload** on its `uploading` row and
reselect the same file. The service confirms the parts it already has and
processing starts after the remaining transfer completes. **Pause transfer**
stops the browser transfer; the server upload session remains subject to its
normal expiration policy.

## Publish or revoke a write-up video

1. Upload a video, wait until it is ready, and preview it. Copy its asset ID.
2. Add an entry to `writeUpVideos` in `lib/server/write-up-media.ts` with that
   asset ID, a short accessible `label` and a unique placement-and-revision
   reference such as `write-up:portfolio-design:demo:v1`. Add its component
   alongside the relevant text in the existing MDX write-up:

   ```mdx
   <Video
     reference="write-up:portfolio-design:demo:v1"
     caption="An annotated walkthrough of the layout."
   />
   ```

   For video with speech or meaningful sound, supply a local WebVTT track with
   `captions={{ src: "/projects/example/demo.en.vtt", language: "en", label: "English" }}`.

3. After the write-up and placement are present in the intended environment, open
   the asset in Write-up media and confirm **Publish placement**. Processing
   previews are private and cannot be published. The article resolves that
   placement at playback time and uses native HLS where supported, or hls.js.
4. To withdraw, use **Revoke placement** before removing the entry from the
   source. The article can no longer resolve its stream. Other active
   placements of the same asset continue to work. A withdrawn reference cannot
   be reused; declare a new revision if the video needs to return.

The Photo Graph media tab, graph uploads and existing public write-ups have
their own paths and do not use this integration.

For local verification:

```sh
npm run test:unit -- tests/unit/shared-media.test.ts
PORTFOLIO_TEST_OFFLINE=1 PORTFOLIO_TEST_MEDIA=true npm run test:e2e -- tests/e2e/shared-media.spec.ts
```
