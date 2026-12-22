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

Fleet media shows managed-asset totals, published references, tracked bytes and
processing job counts. When the media service does not supply an authoritative
usage report, the dashboard can count a bounded complete managed catalogue but
shows storage and job measurements as unavailable. Declared source sizes are
not R2 inventory. Select a site to browse its managed assets. A signed
preview can expire; use **Reload preview** to request a new one. **Legacy
inventory** is a separate read-only list for the selected site. A missing
inventory is reported as unavailable; it does not block managed media or count
as an empty catalogue. Legacy entries have no preview or retry actions.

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
