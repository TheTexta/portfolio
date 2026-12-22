"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  createMediaClient,
  type Asset,
  type MediaKind,
} from "@/lib/dextery-media/dextery-media";
import { mediaKinds } from "@/lib/media/projects";
import { Action, Field, Notice } from "@/lib/shared-cms/react";
import { HlsVideo } from "@/app/components/media/hls-video";

const pageSize = 12;
type Preview = Awaited<
  ReturnType<ReturnType<typeof createMediaClient>["preview"]>
>;

export function bytes(value: number) {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  const magnitude =
    value < 1024
      ? 0
      : Math.min(
          Math.floor(Math.log(value) / Math.log(1024)),
          units.length - 1,
        );
  const size = (value / 1024 ** magnitude).toLocaleString(undefined, {
    maximumFractionDigits: 1,
  });
  return `${size} ${units[magnitude]}`;
}

function MediaPreview({ asset, preview }: { asset: Asset; preview: Preview }) {
  const url = preview.playbackUrl;
  if (asset.kind === "video")
    return <HlsVideo key={url} source={preview} label={asset.filename} />;
  if (asset.kind === "image" || asset.kind === "gif") {
    // Re-encoding through the public image optimizer would cache a private preview.
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className="block max-h-96 max-w-full object-contain"
        src={url}
        alt={asset.filename}
        referrerPolicy="no-referrer"
      />
    );
  }
  if (asset.kind === "audio")
    return (
      <audio
        className="block max-w-full"
        src={url}
        aria-label={asset.filename}
        controls
        preload="none"
      />
    );
  return (
    <a
      className="cms-link"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      Open document preview
    </a>
  );
}

export function MediaLibrary({
  base,
  refresh,
  assetActions,
  owner = false,
}: {
  base: string;
  refresh: number;
  owner?: boolean;
  assetActions?: (asset: Asset) => ReactNode;
}) {
  const [kind, setKind] = useState<MediaKind | undefined>();
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [expanded, setExpanded] = useState<string>();
  const [preview, setPreview] = useState<Preview>();
  const [pending, setPending] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const request = JSON.stringify([
    base,
    kind,
    query,
    offset,
    revision,
    refresh,
  ]);
  const [result, setResult] = useState<{
    request: string;
    data?: { items: Asset[]; total: number };
    error?: string;
  }>();
  const data = result?.request === request ? result.data : undefined;
  const loadError = result?.request === request ? result.error : undefined;

  useEffect(() => {
    const client = createMediaClient(base);
    let active = true;
    let next: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const data = await client.list({
          kind,
          q: query || undefined,
          limit: pageSize,
          offset,
        });
        if (!active) return;
        setResult({ request, data });
        if (data.items.some((asset) => asset.status === "processing"))
          next = setTimeout(() => void load(), 5_000);
      } catch (error) {
        if (active)
          setResult({
            request,
            error:
              error instanceof Error ? error.message : "Could not load media.",
          });
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(next);
    };
  }, [base, kind, offset, query, request]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setKind(mediaKinds.find((kind) => kind === form.get("kind")));
    setQuery(String(form.get("query") ?? "").trim());
    setOffset(0);
    setPreview(undefined);
    setExpanded(undefined);
    setError("");
    setMessage("");
  }

  async function act(asset: Asset, action: "preview" | "retry") {
    setExpanded(asset.id);
    setPending(action);
    setPreview(undefined);
    setError("");
    setMessage("");
    const client = createMediaClient(base);
    try {
      if (action === "preview") {
        setPreview(await client.preview(asset.id));
      } else {
        await client.retry(asset.id);
        setMessage(`Processing queued for ${asset.filename}.`);
        setRevision((value) => value + 1);
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not complete the media action.",
      );
    } finally {
      setPending(undefined);
    }
  }

  return (
    <section className="cms-section" aria-label="Media library">
      <div className="cms-row ops-summary">
        <h2>{owner ? "Managed media" : "Media library"}</h2>
        <Action
          disabled={Boolean(pending)}
          onClick={() => setRevision((value) => value + 1)}
        >
          Refresh media
        </Action>
      </div>
      <form className="cms-row ops-form media-filters" onSubmit={filter}>
        <Field label="File name">
          <input
            type="search"
            name="query"
            maxLength={200}
            placeholder="Search file names"
            disabled={Boolean(pending)}
          />
        </Field>
        <Field label="Media type">
          <select name="kind" disabled={Boolean(pending)}>
            <option value="">All types</option>
            {mediaKinds.map((kind) => (
              <option key={kind} value={kind}>
                {kind === "gif" ? "GIF" : kind[0].toUpperCase() + kind.slice(1)}
              </option>
            ))}
          </select>
        </Field>
        <Action type="submit" disabled={Boolean(pending)}>
          Filter media
        </Action>
      </form>
      {loadError && <Notice error>{loadError}</Notice>}
      {!data && !loadError && (
        <p role="status" className="cms-note">
          Loading media…
        </p>
      )}
      {message && data && <Notice>{message}</Notice>}
      {data && (
        <>
          <p className="cms-note" role="status">
            {data.items.length
              ? `${offset + 1}–${offset + data.items.length} of ${data.total} ${data.total === 1 ? "asset" : "assets"}`
              : owner && !query && !kind && !data.total
                ? "No managed uploads. Open Legacy inventory below to browse existing records."
                : "No media matches these filters."}
          </p>
          <ul className="media-inventory">
            {data.items.map((asset) => {
              const canPreview =
                asset.status === "published" ||
                asset.status === "ready" ||
                asset.previewReady;
              return (
                <li key={asset.id}>
                  <div className="cms-row media-asset">
                    <div>
                      <strong>{asset.filename}</strong>
                      <p className="cms-note">
                        {asset.kind} · {bytes(asset.size)} · {asset.status}
                        {asset.progress &&
                          ` · ${asset.progress.stage}${asset.progress.percent === undefined ? "" : ` ${asset.progress.percent}%`}`}
                      </p>
                      {asset.error && <p className="cms-note">{asset.error}</p>}
                      {asset.references && asset.references.length > 0 && (
                        <details className="cms-note">
                          <summary>
                            {asset.references.length} published{" "}
                            {asset.references.length === 1
                              ? "reference"
                              : "references"}
                          </summary>
                          <ul>
                            {asset.references.map((reference) => (
                              <li key={reference}>{reference}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                    <div className="cms-actions">
                      {canPreview && (
                        <Action
                          disabled={Boolean(pending)}
                          loading={
                            expanded === asset.id && pending === "preview"
                          }
                          aria-label={`Preview ${asset.filename}`}
                          onClick={() => void act(asset, "preview")}
                        >
                          {preview?.id === asset.id
                            ? "Reload preview"
                            : "Preview"}
                        </Action>
                      )}
                      {asset.status === "failed" && (
                        <Action
                          disabled={Boolean(pending)}
                          loading={expanded === asset.id && pending === "retry"}
                          aria-label={`Retry ${asset.filename}`}
                          onClick={() => void act(asset, "retry")}
                        >
                          Retry processing
                        </Action>
                      )}
                    </div>
                  </div>
                  {assetActions?.(asset)}
                  {expanded === asset.id && error && (
                    <Notice error>{error}</Notice>
                  )}
                  {preview?.id === asset.id && (
                    <div className="media-preview">
                      <MediaPreview asset={asset} preview={preview} />
                      <div className="cms-row">
                        <p className="cms-note">
                          Preview expires at{" "}
                          {new Date(preview.expiresAt).toLocaleTimeString()}.
                        </p>
                        <Action onClick={() => setPreview(undefined)}>
                          Close preview
                        </Action>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {(offset > 0 || offset + pageSize < data.total) && (
            <div className="cms-actions">
              <Action
                disabled={offset === 0 || Boolean(pending)}
                onClick={() => {
                  setPreview(undefined);
                  setOffset((value) => Math.max(0, value - pageSize));
                }}
              >
                Previous page
              </Action>
              <Action
                disabled={offset + pageSize >= data.total || Boolean(pending)}
                onClick={() => {
                  setPreview(undefined);
                  setOffset((value) => value + pageSize);
                }}
              >
                Next page
              </Action>
            </div>
          )}
        </>
      )}
    </section>
  );
}
