"use client";

import { useEffect, useState } from "react";
import { Action, Field, Notice } from "@/lib/shared-cms/react";
import type { MediaUsage } from "@/lib/media/usage";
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

function storageTotal(
  usage: Pick<MediaUsage, "originalBytes" | "generatedBytes">,
) {
  return usage.originalBytes === null || usage.generatedBytes === null
    ? null
    : usage.originalBytes + usage.generatedBytes;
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

  useEffect(() => {
    const controller = new AbortController();
    async function readUsage(project: MediaProject): Promise<UsageResult> {
      try {
        const response = await fetch(
          `/api/admin/media-owner/${project}/usage`,
          {
            cache: "no-store",
            signal: controller.signal,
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
  const originalBytes = sum((usage) => usage.originalBytes);
  const generatedBytes = sum((usage) => usage.generatedBytes);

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
          <>
            <p className="cms-note" role="status">
              {available.length === mediaProjectIds.length
                ? "All six sites"
                : `Partial totals: ${available.length} of six sites reported`}
            </p>
            <dl className="ops-metrics">
              <div>
                <dt>Assets</dt>
                <dd>{sum((usage) => usage.assets)?.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Published references</dt>
                <dd>{sum((usage) => usage.references)?.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Tracked original storage</dt>
                <dd>{storageLabel(originalBytes)}</dd>
              </div>
              <div>
                <dt>Tracked generated storage</dt>
                <dd>{storageLabel(generatedBytes)}</dd>
              </div>
              <div>
                <dt>Tracked storage total</dt>
                <dd>
                  {storageLabel(
                    storageTotal({ originalBytes, generatedBytes }),
                  )}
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
            </dl>
          </>
        )}
        {rows && (
          <div className="media-usage">
            {rows.map(({ project, usage }) => (
              <details key={project}>
                <summary>
                  <strong>{mediaProjects[project]}</strong>
                  <span>
                    {usage
                      ? `${usage.assets} ${usage.assets === 1 ? "asset" : "assets"}`
                      : "Usage unavailable"}
                  </span>
                </summary>
                {usage && (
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
                    {usage.declaredBytes !== null && (
                      <div>
                        <dt>Declared source size</dt>
                        <dd>{bytes(usage.declaredBytes)}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Processing jobs</dt>
                      <dd>{jobsLabel(usage.jobs)}</dd>
                    </div>
                  </dl>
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
        base={`/api/admin/media-owner/${project}`}
        refresh={revision}
      />
      <LegacyInventorySection project={project} />
    </MediaWorkspace>
  );
}
