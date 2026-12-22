"use client";

import { useEffect, useState } from "react";
import { Action, Field, Notice } from "@/lib/shared-cms/react";
import type { MediaUsage, StorageReport } from "@/lib/media/usage";
import {
  assetStatuses,
  isMediaProject,
  mediaProjectIds,
  mediaProjects,
  type MediaProject,
} from "@/lib/media/projects";
import { bytes, MediaLibrary } from "./media-library";
import { MediaWorkspace, type MediaNavigation } from "./media-workspace";
import LegacyInventorySection from "./legacy-inventory";

type UsageResult = { project: MediaProject; usage?: MediaUsage };

function storageLabel(value: number | null) {
  return value === null ? "Unavailable" : bytes(value);
}

function inventoryLabel(usage?: MediaUsage) {
  if (!usage) return "Inventory unavailable";
  if (!usage.inventory) return `${usage.assets} managed · Legacy unavailable`;
  const { unique } = usage.inventory;
  return `${unique.toLocaleString()} ${unique === 1 ? "asset" : "assets"}`;
}

function InventoryMetrics({
  managed,
  legacy,
  overlap,
}: {
  managed: number;
  legacy: number | null;
  overlap: number | null;
}) {
  return (
    <>
      <div>
        <dt>Managed assets</dt>
        <dd>{managed.toLocaleString()}</dd>
      </div>
      <div>
        <dt>Legacy records</dt>
        <dd>{legacy?.toLocaleString() ?? "Unavailable"}</dd>
      </div>
      <div>
        <dt>In both catalogues</dt>
        <dd>{overlap?.toLocaleString() ?? "Unavailable"}</dd>
      </div>
    </>
  );
}

function jobsLabel({ queued, running, failed }: MediaUsage["jobs"]) {
  return queued === null || running === null || failed === null
    ? "Unavailable"
    : `${queued} queued · ${running} running · ${failed} failed`;
}

export default function OwnerDashboard({
  navigation,
}: {
  navigation: MediaNavigation;
}) {
  const [project, setProject] = useState<MediaProject>("portfolio");
  const [revision, setRevision] = useState(0);
  const [report, setReport] = useState<{
    revision: number;
    rows: UsageResult[];
  }>();
  const rows = report?.revision === revision ? report.rows : undefined;
  const [storage, setStorage] = useState<{
    revision: number;
    data: StorageReport;
  }>();
  const readings = storage?.revision === revision ? storage.data : undefined;

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(20_000),
    ]);
    async function readStorage() {
      const response = await fetch("/api/admin/media-owner/storage", {
        cache: "no-store",
        signal,
      });
      return response.ok ? ((await response.json()) as StorageReport) : {};
    }
    void readStorage()
      .catch(() => ({}))
      .then((data) => {
        if (!controller.signal.aborted) setStorage({ revision, data });
      });
    async function readUsage(project: MediaProject): Promise<UsageResult> {
      try {
        const response = await fetch(
          `/api/admin/media-owner/${project}/usage`,
          {
            cache: "no-store",
            signal,
          },
        );
        if (!response.ok) return { project };
        return { project, usage: (await response.json()) as MediaUsage };
      } catch {
        return { project };
      }
    }
    void Promise.all(mediaProjectIds.map(readUsage)).then((rows) => {
      if (!controller.signal.aborted) setReport({ revision, rows });
    });
    return () => controller.abort();
  }, [revision]);

  const available = rows?.flatMap(({ usage }) => (usage ? [usage] : [])) ?? [];
  const sum = (metric: (usage: MediaUsage) => number | null) => {
    const values = available.map(metric);
    return values.some((value) => value === null)
      ? null
      : values.reduce<number>((total, value) => total + (value ?? 0), 0);
  };
  const unique = sum((usage) => usage.inventory?.unique ?? null);
  const samples = Object.values(readings ?? {});
  const stored = samples.reduce((total, sample) => total + sample.bytes, 0);
  const complete =
    samples.length === mediaProjectIds.length && Number.isSafeInteger(stored);
  const oldest = Math.min(...samples.map((sample) => Date.parse(sample.asOf)));

  return (
    <MediaWorkspace navigation={navigation} section="owner">
      <h1 className="cms-heading">Fleet media</h1>
      <section className="cms-section" aria-labelledby="fleet-media-usage">
        <div className="cms-row ops-summary">
          <h2 id="fleet-media-usage">Usage and processing</h2>
          <Action
            onClick={() => setRevision((value) => value + 1)}
            disabled={!rows}
          >
            Refresh usage
          </Action>
        </div>
        {!rows && (
          <p role="status" className="cms-note">
            Reading usage across six sites…
          </p>
        )}
        {rows && available.length === 0 && (
          <Notice error>
            Usage is unavailable across the fleet. Check media owner
            configuration or refresh.
          </Notice>
        )}
        {available.length > 0 && (
          <p className="cms-note" role="status">
            {available.length === mediaProjectIds.length
              ? "All six sites"
              : `Partial totals: ${available.length} of six sites reported`}
          </p>
        )}
        {(rows || readings) && (
          <>
            <dl className="ops-metrics">
              {available.length > 0 && (
                <div>
                  <dt>Unique assets</dt>
                  <dd>{unique?.toLocaleString() ?? "Unavailable"}</dd>
                </div>
              )}
              <div>
                <dt>R2 storage · all sites</dt>
                <dd>
                  {!readings
                    ? "Loading…"
                    : storageLabel(complete ? stored : null)}
                </dd>
              </div>
              {available.length > 0 && (
                <>
                  <InventoryMetrics
                    managed={sum((usage) => usage.assets)!}
                    legacy={sum((usage) => usage.inventory?.legacy ?? null)}
                    overlap={sum((usage) => usage.inventory?.overlap ?? null)}
                  />
                  <div>
                    <dt>Managed references</dt>
                    <dd>
                      {sum((usage) => usage.references)?.toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt>Processing jobs</dt>
                    <dd>
                      {jobsLabel({
                        queued: sum((usage) => usage.jobs.queued),
                        running: sum((usage) => usage.jobs.running),
                        failed: sum((usage) => usage.jobs.failed),
                      })}
                    </dd>
                  </div>
                </>
              )}
            </dl>
            {available.length > 0 && (
              <p className="cms-note">
                Assets listed in both catalogues count once.
                {unique === null &&
                  " Some legacy records could not be matched. Refresh usage to retry."}
              </p>
            )}
            <p className="cms-note">
              R2 includes private, published and staging files.
              {readings &&
                !complete &&
                ` Storage available for ${samples.length} of six sites.`}
              {samples.length > 0 &&
                ` Oldest Cloudflare reading: ${new Date(oldest).toLocaleString()}. Recent changes may take time to appear.`}
            </p>
          </>
        )}
        {rows && (
          <div className="media-usage">
            {rows.map(({ project, usage }) => (
              <details key={project}>
                <summary>
                  <strong>{mediaProjects[project]}</strong>
                  <span>
                    {inventoryLabel(usage)}
                    {readings?.[project]
                      ? ` · ${bytes(readings[project].bytes)}`
                      : readings && usage && " · Storage unavailable"}
                  </span>
                </summary>
                {usage && (
                  <>
                    <dl className="ops-metrics">
                      <InventoryMetrics
                        managed={usage.assets}
                        legacy={usage.inventory?.legacy ?? null}
                        overlap={usage.inventory?.overlap ?? null}
                      />
                    </dl>
                    {usage.assets > 0 && (
                      <>
                        <h3>Managed media</h3>
                        <dl className="ops-metrics">
                          {assetStatuses.map((status) => (
                            <div key={status}>
                              <dt className="capitalize">{status}</dt>
                              <dd>{usage.statuses[status]}</dd>
                            </div>
                          ))}
                          <div>
                            <dt>Published references</dt>
                            <dd>{usage.references}</dd>
                          </div>
                          <div>
                            <dt>Originals</dt>
                            <dd>{storageLabel(usage.originalBytes)}</dd>
                          </div>
                          <div>
                            <dt>Generated media</dt>
                            <dd>{storageLabel(usage.generatedBytes)}</dd>
                          </div>
                          {typeof usage.declaredBytes === "number" && (
                            <div>
                              <dt>Declared source size</dt>
                              <dd>{bytes(usage.declaredBytes)}</dd>
                            </div>
                          )}
                        </dl>
                      </>
                    )}
                    <dl className="ops-metrics">
                      <div>
                        <dt>Processing jobs</dt>
                        <dd>{jobsLabel(usage.jobs)}</dd>
                      </div>
                    </dl>
                  </>
                )}
                <Action onClick={() => setProject(project)}>
                  Browse {mediaProjects[project]} media
                </Action>
              </details>
            ))}
          </div>
        )}
      </section>
      <div className="cms-row ops-form">
        <Field label="Site">
          <select
            value={project}
            onChange={(event) => {
              const value = event.currentTarget.value;
              if (isMediaProject(value)) setProject(value);
            }}
          >
            {mediaProjectIds.map((id) => (
              <option key={id} value={id}>
                {mediaProjects[id]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <MediaLibrary
        key={project}
        owner
        base={`/api/admin/media-owner/${project}`}
        refresh={revision}
      />
      <LegacyInventorySection project={project} />
    </MediaWorkspace>
  );
}
