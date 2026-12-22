"use client";

import { useEffect, useState } from "react";
import type { LegacyInventory } from "@/lib/media/legacy";
import { mediaKinds, type MediaProject } from "@/lib/media/projects";
import { Action, Field, Notice } from "@/lib/shared-cms/react";
import { bytes } from "./media-library";

const pageSize = 12;

function LegacyResults({ project }: { project: MediaProject }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const params = new URLSearchParams({
    limit: String(pageSize),
    offset: String(offset),
  });
  if (query) params.set("q", query);
  if (kind) params.set("kind", kind);
  const url = `/api/admin/media-owner/${project}/legacy-assets?${params}`;
  const [result, setResult] = useState<{
    url: string;
    revision: number;
    inventory: LegacyInventory | null;
  }>();
  const current =
    result?.url === url && result.revision === revision ? result : undefined;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let inventory: LegacyInventory | null = null;
      try {
        const response = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.ok) inventory = (await response.json()) as LegacyInventory;
      } catch {
        // A missing inventory must be distinguishable from an empty result.
      }
      if (!controller.signal.aborted) setResult({ url, revision, inventory });
    }
    void load();
    return () => controller.abort();
  }, [url, revision]);

  const data = current?.inventory;
  return (
    <>
      <p className="cms-note">
        Read-only records from the site’s existing catalogue.
      </p>
      <form
        className="cms-row ops-form media-filters"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setQuery(String(form.get("query") ?? "").trim());
          setKind(String(form.get("kind") ?? ""));
          setOffset(0);
        }}
      >
        <Field label="Legacy file name">
          <input
            type="search"
            name="query"
            maxLength={255}
            placeholder="Search file names"
          />
        </Field>
        <Field label="Legacy media type">
          <select name="kind">
            <option value="">All types</option>
            {mediaKinds.map((kind) => (
              <option key={kind} value={kind}>
                {kind === "gif" ? "GIF" : kind[0].toUpperCase() + kind.slice(1)}
              </option>
            ))}
          </select>
        </Field>
        <Action type="submit">Filter inventory</Action>
      </form>
      {!current && (
        <p className="cms-note" role="status">
          Loading legacy inventory…
        </p>
      )}
      {current && !data && (
        <>
          <Notice error>Legacy inventory is unavailable for this site.</Notice>
          <Action onClick={() => setRevision((value) => value + 1)}>
            Refresh inventory
          </Action>
        </>
      )}
      {data && (
        <>
          <p className="cms-note" role="status">
            {data.items.length
              ? `${offset + 1}–${offset + data.items.length} of ${data.total} ${data.total === 1 ? "legacy asset" : "legacy assets"}`
              : "No legacy assets match these filters."}
          </p>
          <ul className="media-inventory">
            {data.items.map((item, index) => (
              <li key={index}>
                <strong>{item.filename}</strong>
                <p className="cms-note">
                  {item.kind} ·{" "}
                  {item.size === null ? "Size unavailable" : bytes(item.size)} ·{" "}
                  {item.status}
                  {item.updatedAt &&
                    ` · Updated ${new Date(item.updatedAt).toLocaleDateString()}`}
                </p>
              </li>
            ))}
          </ul>
          {(offset > 0 || offset + pageSize < data.total) && (
            <div className="cms-actions">
              <Action
                disabled={offset === 0}
                onClick={() =>
                  setOffset((value) => Math.max(0, value - pageSize))
                }
              >
                Previous inventory page
              </Action>
              <Action
                disabled={offset + pageSize >= data.total}
                onClick={() => setOffset((value) => value + pageSize)}
              >
                Next inventory page
              </Action>
            </div>
          )}
        </>
      )}
    </>
  );
}

export default function LegacyInventorySection({
  project,
}: {
  project: MediaProject;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="cms-section media-legacy"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Legacy inventory</summary>
      {open && <LegacyResults key={project} project={project} />}
    </details>
  );
}
