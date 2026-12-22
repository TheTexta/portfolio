"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  createMediaClient,
  type Asset,
} from "@/lib/dextery-media/dextery-media";
import { Action, Field, Notice, Review } from "@/lib/shared-cms/react";
import { MediaLibrary } from "../media/media-library";
import { MediaWorkspace, type MediaNavigation } from "../media/media-workspace";

const base = "/api/admin/dextery-media";
type Placement = { reference: string; assetId: string; label: string };
type Publication = { placement: Placement; published: boolean };

export default function Editor({
  navigation,
  placements,
}: {
  navigation: MediaNavigation;
  placements: readonly Placement[];
}) {
  const transfer = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [resume, setResume] = useState<{ id: string; filename: string }>();
  const [progress, setProgress] = useState<number>();
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [review, setReview] = useState<Publication>();
  const [publishing, setPublishing] = useState(false);
  const busy = progress !== undefined || publishing;

  useEffect(() => () => transfer.current?.abort(), []);

  function chooseResume(asset?: Pick<Asset, "id" | "filename">) {
    setResume(asset);
    if (fileInput.current) fileInput.current.value = "";
    fileInput.current?.focus();
    setError("");
    setMessage("");
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInput.current?.files?.[0];
    if (!file || transfer.current || publishing) return;
    const controller = new AbortController();
    transfer.current = controller;
    setError("");
    setMessage("");
    setProgress(0);
    try {
      const asset = await createMediaClient(base).upload(file, {
        resumeId: resume?.id,
        signal: controller.signal,
        onCreated: (asset) =>
          setResume({ id: asset.id, filename: asset.filename }),
        onProgress: setProgress,
      });
      if (asset.status === "uploading") {
        setError(
          "Upload completion was not confirmed. Resume the transfer to check it again.",
        );
        return;
      }
      if (asset.status === "failed")
        setError(
          asset.error ??
            "Processing failed. Check the media library for details.",
        );
      else
        setMessage(
          `${asset.filename}: transfer finished. Check the media library for processing status.`,
        );
      setResume(undefined);
      if (fileInput.current) fileInput.current.value = "";
    } catch (error) {
      if (controller.signal.aborted)
        setMessage(
          "Transfer paused. Confirmed parts are kept; reselect the original file to resume.",
        );
      else
        setError(
          error instanceof Error
            ? error.message
            : "Upload failed. Check the library for a resumable upload.",
        );
    } finally {
      transfer.current = null;
      setProgress(undefined);
      setRevision((value) => value + 1);
    }
  }

  async function publish() {
    if (!review || busy) return;
    setPublishing(true);
    setError("");
    setMessage("");
    const { placement, published } = review;
    try {
      const response = await fetch("/api/admin/write-up-media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: placement.reference,
          action: published ? "unpublish" : "publish",
        }),
      });
      const result = (await response.json()) as {
        published?: boolean;
        error?: string;
      };
      if (!response.ok || result.published !== !published)
        throw Error(result.error ?? "Could not verify the publication change.");
      setMessage(
        `${placement.label}: placement ${result.published ? "published" : "revoked"}.`,
      );
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not verify the publication change.",
      );
    } finally {
      setPublishing(false);
      setReview(undefined);
      setRevision((value) => value + 1);
    }
  }

  return (
    <MediaWorkspace navigation={navigation} section="editor">
      <h1 className="cms-heading">Write-up media</h1>
      <section className="cms-section" aria-labelledby="media-upload">
        <h2 id="media-upload">
          {resume ? "Resume an upload" : "Upload media"}
        </h2>
        <p className="cms-note">
          {resume
            ? `Reselect the original file for ${resume.filename}.`
            : "Uploads are private until a declared write-up placement is published."}
        </p>
        <form className="cms-row ops-form" onSubmit={upload}>
          <Field label="Original file">
            <input
              ref={fileInput}
              type="file"
              name="media"
              required
              disabled={busy}
            />
          </Field>
          <div className="cms-actions">
            <Action type="submit" tone="primary" disabled={busy}>
              {resume ? "Resume transfer" : "Start upload"}
            </Action>
            {progress !== undefined && (
              <Action onClick={() => transfer.current?.abort()}>
                Pause transfer
              </Action>
            )}
            {resume && progress === undefined && (
              <Action disabled={busy} onClick={() => chooseResume()}>
                New upload
              </Action>
            )}
          </div>
        </form>
        {progress !== undefined && (
          <div className="cms-row">
            <label>
              Transfer progress <progress max={100} value={progress} />
            </label>
            <span>{Math.round(progress)}%</span>
          </div>
        )}
        {message && <Notice>{message}</Notice>}
        {error && <Notice error>{error}</Notice>}
        {!placements.length && (
          <p className="cms-note">
            No write-up placements are declared. Upload or preview an asset,
            then declare its placement in the write-up source.
          </p>
        )}
      </section>
      <MediaLibrary
        base={base}
        refresh={revision}
        assetActions={(asset) => (
          <div className="media-editor-actions">
            <p className="cms-note">
              Asset ID: <code>{asset.id}</code>
            </p>
            {asset.status === "uploading" && (
              <Action disabled={busy} onClick={() => chooseResume(asset)}>
                Resume this upload
              </Action>
            )}
            {placements
              .filter((placement) => placement.assetId === asset.id)
              .map((placement) => {
                const published =
                  asset.references?.includes(placement.reference) === true;
                return (
                  <div className="cms-row" key={placement.reference}>
                    <p>
                      {placement.label}{" "}
                      <span className="cms-note">
                        ({published ? "Public" : "Private"})
                      </span>
                    </p>
                    <Action
                      tone={published ? "danger" : "secondary"}
                      disabled={
                        busy ||
                        (!published &&
                          !["ready", "published"].includes(asset.status))
                      }
                      onClick={() => setReview({ placement, published })}
                    >
                      {published ? "Revoke placement" : "Publish placement"}
                    </Action>
                  </div>
                );
              })}
          </div>
        )}
      />
      {review && (
        <Review
          title={
            review.published
              ? "Revoke write-up placement?"
              : "Publish write-up placement?"
          }
          busy={publishing}
          onCancel={() => setReview(undefined)}
          onConfirm={() => void publish()}
          confirm={review.published ? "Revoke placement" : "Publish placement"}
          destructive={review.published}
        >
          <p>{review.placement.label}</p>
          <p>
            {review.published
              ? "This placement stops serving the video. To publish again, declare a new placement reference."
              : "This makes the video public for this write-up placement."}
          </p>
        </Review>
      )}
    </MediaWorkspace>
  );
}
