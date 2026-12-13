"use client";

import { useCallback, useEffect, useState } from "react";
import { Action, Review } from "@/lib/shared-cms/react";
import type {
  AdminPhotoGraphNode,
  PhotoGraphCleanupAsset,
  PhotoGraphMediaResponse,
} from "@/lib/photo-graph/admin-types";
import { isPhotoGraphR2PublishedKey } from "@/lib/photo-graph/r2-paths";
import {
  PhotoGraphAdminDialog,
  PhotoGraphGallery,
} from "./photo-graph-admin-media";

const statusLabels = {
  unused: "Unused",
  "in-use": "In use",
  protected: "Protected",
  uncertain: "Uncertain",
};

const INSPECTION_ONLY_MESSAGE =
  "Media is inspection-only. Permanent file cleanup and cleanup reconciliation are disabled. You can still inspect uploads; Photos withdrawal is a separate existing workflow.";

export default function PhotoGraphMedia({
  nodes,
  graphSource,
  blocked,
  recoveryPending,
  onInspectPhoto,
  onBusyChange,
}: {
  nodes: AdminPhotoGraphNode[];
  graphSource: "database" | "static" | null;
  blocked: boolean;
  recoveryPending: boolean;
  onInspectPhoto: (id: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [snapshot, setSnapshot] = useState<PhotoGraphMediaResponse | null>(
    null,
  );
  const [verified, setVerified] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selected, setSelected] = useState<PhotoGraphCleanupAsset | null>(null);
  const [review, setReview] = useState<PhotoGraphCleanupAsset | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const deleteEnabled = snapshot?.deleteEnabled === true;

  useEffect(() => {
    onBusyChange(loading || deleting);
    return () => onBusyChange(false);
  }, [loading, deleting, onBusyChange]);

  const readSnapshot = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/photo-graph/cleanup", {
        cache: "no-store",
      });
      if (response.status === 401 || response.status === 403) setSnapshot(null);
      if (!response.ok) throw new Error();
      const body = (await response.json()) as PhotoGraphMediaResponse;
      if (!Array.isArray(body.assets)) throw new Error();
      setSnapshot(body);
      setVerified(true);
    } catch {
      setError(
        "Media references could not be verified. Previous readings are read-only. Refresh to retry.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- State updates follow the awaited network response; loading is initialized above.
    void readSnapshot();
  }, [readSnapshot]);

  const refresh = async () => {
    setVerified(false);
    setLoading(true);
    setReview(null);
    setSelected(null);
    setError(null);
    await readSnapshot();
  };

  const permanentDelete = async (asset: PhotoGraphCleanupAsset) => {
    if (
      !verified ||
      !deleteEnabled ||
      blocked ||
      recoveryPending ||
      deleting ||
      loading ||
      !asset.object
    )
      return;
    setDeleting(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/photo-graph/cleanup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: asset.id,
          storagePath: asset.storagePath,
          fingerprint: asset.object.fingerprint,
          confirmation: "PERMANENTLY DELETE UNUSED",
        }),
      });
      if (response.status === 401 || response.status === 403) {
        setSnapshot(null);
        setSelected(null);
      }
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!result.ok) throw new Error();
      setMessage(
        result.alreadyAbsent
          ? `Confirmed R2 original is absent: ${asset.storagePath}. No file was deleted.`
          : `Permanently deleted R2 original ${asset.storagePath}; absence verified.`,
      );
      await refresh();
    } catch {
      // A lost response is not proof of failure. Never retry automatically.
      setVerified(false);
      setError(
        "Cleanup was not confirmed. Refresh Media and inspect the file before another attempt.",
      );
    } finally {
      setReview(null);
      setDeleting(false);
    }
  };

  const search = query.trim().toLowerCase();
  const inUse = nodes.filter(
    (node) =>
      node.storagePath &&
      (node.id.includes(search) ||
        node.storagePath.toLowerCase().includes(search)),
  );
  const assets = (snapshot?.assets ?? []).filter(
    (asset) =>
      (filter === "all" || asset.status === filter) &&
      (asset.storagePath.toLowerCase().includes(search) ||
        String(asset.nodeId).includes(search)),
  );
  const locked = blocked || recoveryPending || loading || deleting || !verified;

  return (
    <section id="media" aria-label="Media" aria-busy={loading || deleting}>
      <div className="pg-section-label">
        <h2>Media</h2>
        <Action
          disabled={blocked || loading || deleting}
          onClick={() => void refresh()}
        >
          {loading ? "Refreshing…" : "Refresh media"}
        </Action>
      </div>
      <p className="pg-note">
        Editor-managed Photo Graph uploads only. Repository assets and external
        embeds are excluded. No bucket-wide scan or age-based deletion.
      </p>
      {!deleteEnabled && (
        <p role="status" className="pg-message">
          {INSPECTION_ONLY_MESSAGE}
        </p>
      )}
      <div className="pg-media-filters">
        <label>
          Find an upload
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Node ID or storage path"
          />
        </label>
        <label>
          Filter cleanup candidates
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">All candidates</option>
            <option value="unused">Unused</option>
            <option value="in-use">In use</option>
            <option value="protected">Protected</option>
            <option value="uncertain">Uncertain</option>
          </select>
        </label>
      </div>
      {error && !selected && (
        <p role="alert" className="pg-message text-danger">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="pg-message">
          {message}
        </p>
      )}
      {recoveryPending && (
        <p className="pg-message" role="status">
          Upload recovery is pending or unreadable on this device. Resolve it in
          Uploads before permanent cleanup. Staged and active originals are
          protected.
        </p>
      )}
      <div className="pg-photo-maintenance">
        <h3>Withdrawn uploads · queued cleanup</h3>
        <p className="pg-note">
          Only known R2 deletion jobs can qualify as unused. Fresh server checks
          protect catalogue, static fallback and unfinished-upload references
          again at confirmation. Unknown files and all private staging are
          retained. This is not an original-availability or whole-bucket
          inventory.
        </p>
        {snapshot?.hasMore && (
          <p role="status" className="pg-note">
            Showing the first 100 pending jobs, not the complete queue.
          </p>
        )}
        <ul className="pg-media-list">
          {assets.map((asset) => (
            <li key={asset.id}>
              <div>
                <strong>
                  {verified ? statusLabels[asset.status] : "Unverified"}
                </strong>
                <p className="pg-source-path">{asset.storagePath}</p>
                <p className="pg-note">{asset.reason}</p>
              </div>
              <Action
                disabled={loading || deleting}
                onClick={() => setSelected(asset)}
                aria-label={`Inspect cleanup original ${asset.storagePath}`}
              >
                Inspect
              </Action>
            </li>
          ))}
        </ul>
        {!assets.length && (
          <p className="pg-note" role="status">
            {loading
              ? "Checking queued upload references…"
              : !snapshot
                ? "Cleanup inventory unavailable."
                : snapshot.assets.length
                  ? "No cleanup candidates match your filters."
                  : "No queued originals. This does not prove other files are unused."}
          </p>
        )}
      </div>
      <div className="pg-photo-maintenance">
        <h3>In-use graph assets</h3>
        <p className="pg-note">
          {graphSource === "database"
            ? "In use in the last loaded database graph."
            : graphSource === "static"
              ? "Static fallback references; live catalogue membership is unconfirmed."
              : "Graph references have not loaded; do not infer non-use."}{" "}
          Select a photo to inspect its usage in Photos. Catalogue withdrawal is
          a separate action, not unused-file cleanup.
        </p>
        {inUse.length ? (
          <PhotoGraphGallery
            nodes={inUse}
            label="In-use graph assets"
            onOpen={onInspectPhoto}
          />
        ) : (
          <p className="pg-note">No storage-backed graph photos match.</p>
        )}
      </div>
      <div className="pg-photo-maintenance">
        <h3>Derivatives &amp; recovery originals</h3>
        <p className="pg-note">
          Photo Graph transforms are generated on demand by the shared image
          Worker or legacy Storage. There are no editor-managed stored
          derivatives to delete here. CDN copies can outlive original cleanup;
          this does not purge caches. Unjournaled, staged, active and legacy
          Supabase originals have no verified-unused cleanup flow and cannot be
          deleted from Media.
        </p>
      </div>
      {selected && (
        <PhotoGraphAdminDialog
          title={`Cleanup original · node ${selected.nodeId}`}
          onClose={() => setSelected(null)}
        >
          {!deleteEnabled && (
            <p className="pg-note">{INSPECTION_ONLY_MESSAGE}</p>
          )}
          {isPhotoGraphR2PublishedKey(selected.storagePath) && (
            <PhotoGraphGallery
              label="Queued original preview"
              nodes={[
                {
                  id: String(selected.nodeId),
                  storagePath: selected.storagePath,
                  storageProvider: "r2",
                  correlations: {},
                },
              ]}
            />
          )}
          <p>
            <strong>
              {verified ? statusLabels[selected.status] : "Unverified"}
            </strong>
          </p>
          <p className="pg-source-path">{selected.storagePath}</p>
          <p className="pg-note">
            R2 published original · cleanup job {selected.id}
          </p>
          <p>{selected.reason}</p>
          {selected.object && (
            <div className="pg-note">
              {selected.object.exists ? (
                <>
                  <p>
                    {selected.object.size} bytes · last modified{" "}
                    {selected.object.lastModified}
                  </p>
                  <p className="pg-source-path">ETag {selected.object.etag}</p>
                </>
              ) : (
                <p>
                  R2 HEAD confirmed absence. No file is available to delete.
                </p>
              )}
              <p className="pg-source-path">
                Object fingerprint {selected.object.fingerprint}
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          <p className="pg-note">
            A preview is not proof of original availability.{" "}
            {deleteEnabled
              ? "Permanent deletion affects this original only; it does not withdraw another catalogue photo."
              : null}
          </p>
          {deleteEnabled && (
            <Action
              tone="danger"
              disabled={
                locked || selected.status !== "unused" || !selected.object
              }
              onClick={() => setReview(selected)}
            >
              {selected.object?.exists === false
                ? "Review cleanup reconciliation"
                : "Review permanent deletion"}
            </Action>
          )}
        </PhotoGraphAdminDialog>
      )}
      {review && deleteEnabled && (
        <Review
          title={
            review.object?.exists === false
              ? "Confirm cleanup of absent original?"
              : "Permanently delete unused original?"
          }
          confirm={
            review.object?.exists === false
              ? "Confirm absence"
              : "Permanently delete original"
          }
          destructive
          busy={deleting}
          onCancel={() => setReview(null)}
          onConfirm={() => void permanentDelete(review)}
        >
          <p className="pg-source-path">{review.storagePath}</p>
          <p className="pg-source-path">
            Object fingerprint {review.object?.fingerprint}
          </p>
          <p>
            {review.object?.exists === false
              ? "Verify that this original is still absent and complete its cleanup job without a DELETE. A replacement will be retained."
              : "Delete only this reviewed R2 object version after fresh reference and identity checks, using its ETag as a deletion condition. Verify absence before completing cleanup. There is no undo or retained Supabase backup."}{" "}
            No other originals, repository assets, staged uploads or cached
            derivatives are included.
          </p>
        </Review>
      )}
    </section>
  );
}
