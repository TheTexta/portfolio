"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Action, galleryItem, ImageGallery } from "@/lib/shared-cms/react";
import type { AdminPhotoGraphNode } from "@/lib/photo-graph/admin-types";
import { photoGraphMediaUrl } from "@/lib/photo-graph/media-url";

export function PhotoGraphAdminDialog({
  title,
  onClose,
  wide = false,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  useEffect(() => {
    const node = dialog.current;
    const previousFocus = document.activeElement;
    node?.showModal();
    node?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      node?.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="pg-dialog"
      data-wide={wide}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="pg-dialog-heading">
        <h2 id={headingId}>{title}</h2>
        <Action onClick={onClose}>Close</Action>
      </div>
      {children}
    </dialog>
  );
}

function PhotoImage({
  node,
  src,
}: {
  node: AdminPhotoGraphNode;
  src?: string;
}) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? (
    // eslint-disable-next-line @next/next/no-img-element -- Provider-aware previews are already transformed by the media Worker or legacy Storage.
    <img
      src={src}
      alt={`Photo ${node.id}`}
      loading="lazy"
      width={node.dimensions?.width ?? 640}
      height={node.dimensions?.height ?? 480}
      className="pg-photo-image"
      onError={() => setFailed(true)}
    />
  ) : (
    <span className="pg-photo-unavailable">Preview unavailable</span>
  );
}

function PhotoGraphAdminImage({
  node,
  large = false,
}: {
  node: AdminPhotoGraphNode;
  large?: boolean;
}) {
  let src = node.previewUrl || node.url;
  if (node.storagePath) {
    try {
      src = photoGraphMediaUrl(node, {
        width: large ? 1280 : 640,
        quality: 75,
      });
    } catch {
      // Invalid R2 keys must not fall through to an external/legacy source.
      if (node.storageProvider === "r2") src = undefined;
    }
  }
  return <PhotoImage key={src} src={src} node={node} />;
}

export function PhotoGraphGallery({
  nodes,
  label,
  strip = false,
  onOpen,
}: {
  nodes: AdminPhotoGraphNode[];
  label: string;
  strip?: boolean;
  onOpen?: (id: string) => void;
}) {
  return (
    <ImageGallery label={label} className={strip ? "pg-photo-strip" : ""}>
      {nodes.map((node) => (
        <div
          key={node.id}
          {...galleryItem(node.dimensions?.width, node.dimensions?.height)}
        >
          {onOpen ? (
            <button
              className="cms-thumbnail"
              type="button"
              aria-label={`View photo ${node.id}`}
              onClick={() => onOpen(node.id)}
            >
              <PhotoGraphAdminImage node={node} />
            </button>
          ) : (
            <div className="cms-thumbnail">
              <PhotoGraphAdminImage node={node} />
            </div>
          )}
          {!strip && <span className="cms-gallery-caption">ID {node.id}</span>}
        </div>
      ))}
    </ImageGallery>
  );
}

export function PhotoGraphAdminPhotoDetail({
  node,
  graphSource,
  nodesById,
  connectionIds,
  onClose,
  onDelete,
  deleteDisabled,
  error,
}: {
  node: AdminPhotoGraphNode;
  graphSource: "database" | "static" | null;
  nodesById: Map<string, AdminPhotoGraphNode>;
  connectionIds: string[];
  onClose: () => void;
  onDelete: () => void;
  deleteDisabled: boolean;
  error: string | null;
}) {
  return (
    <PhotoGraphAdminDialog title={`Node ${node.id}`} onClose={onClose}>
      <div className="pg-detail-image">
        <PhotoGraphAdminImage node={node} large />
      </div>
      <details className="pg-photo-details">
        <summary>Usage &amp; source for node {node.id}</summary>
        <dl>
          <div>
            <dt>Source reference</dt>
            <dd>
              {node.storagePath
                ? node.storageProvider === "r2"
                  ? "R2 original"
                  : "Supabase original (legacy provider default)"
                : node.url
                  ? "External URL"
                  : "No source recorded"}
            </dd>
            {(node.storagePath || node.url) && (
              <dd className="pg-source-path">{node.storagePath || node.url}</dd>
            )}
          </div>
          <div>
            <dt>Graph visibility</dt>
            <dd>
              {graphSource === "database"
                ? "Included in the public database graph. In use."
                : "Included in the static fallback; live catalogue membership unconfirmed."}
            </dd>
          </div>
          <div>
            <dt>Graph relationships</dt>
            <dd>
              {connectionIds.length
                ? `${connectionIds.length} ${connectionIds.length === 1 ? "connection" : "connections"} · node IDs ${connectionIds.join(", ")}`
                : "No connections in this snapshot."}
              {connectionIds.length > 0 && (
                <PhotoGraphGallery
                  label="Connected photographs"
                  nodes={connectionIds.flatMap((id) => nodesById.get(id) ?? [])}
                />
              )}
            </dd>
          </div>
          <div>
            <dt>Processing metadata</dt>
            <dd>
              {node.feature
                ? "Mean colour recorded."
                : "Mean colour not recorded."}{" "}
              {node.feature?.colorV1
                ? `Oklab v${node.feature.colorV1.version} recorded.`
                : "Oklab v1 not recorded."}
            </dd>
            <dd>
              {node.dimensions
                ? `${node.dimensions.width} × ${node.dimensions.height} px`
                : "Dimensions not recorded."}
            </dd>
          </div>
        </dl>
        <p className="pg-note">
          This is loaded graph metadata, not an original availability check.
          Usage outside Photo Graph is not tracked.
        </p>
      </details>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <Action tone="danger" disabled={deleteDisabled} onClick={onDelete}>
        Delete
      </Action>
      <p className="pg-note">
        Catalogue withdrawal, not unused-file cleanup. Review queued originals
        separately in Media.
      </p>
    </PhotoGraphAdminDialog>
  );
}
