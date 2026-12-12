import { useState } from "react";
import {
  projectKeys,
  projects,
  reportStatus,
  type Report,
  type Summary,
} from "@/lib/operations";

type Project = (typeof projectKeys)[number];

function size(bytes?: number) {
  if (bytes === undefined) return "unknown";
  return `${Number((bytes / 1024 ** 3).toFixed(2))} GiB`;
}

function age(minutes: number) {
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

function condition(report: Report | undefined, now: number) {
  const state = reportStatus(report, now);
  if (state !== "ok") return state;
  if (!report?.siteStatus) return "unknown";
  if (report.siteStatus < 200 || report.siteStatus >= 400) return "critical";
  if (report.siteStatus >= 300) return "warning";
  if (report.leased) return "processing";
  if (report.queueDepth) return "queued";
  return "online";
}

const labels = {
  online: "Online",
  processing: "Processing",
  queued: "Queued",
  unknown: "Unknown",
  warning: "Warning",
  critical: "Critical",
  stale: "Stale",
  unregistered: "Not registered",
};

function Observation({
  report,
  stale,
  minutes,
}: {
  report: Report;
  stale: boolean;
  minutes: number;
}) {
  const { siteStatus, deploy, revision, storageBytes, project } = report;
  const encoder = project === "anya" || project === "bur1alrites";
  const deployment = deploy && deploy !== "unknown" ? deploy : undefined;
  return (
    <>
      {stale && <p>No fresh report in {minutes} minutes.</p>}
      <p>
        {stale && "Last known: "}
        {siteStatus
          ? `${siteStatus >= 200 && siteStatus < 300 ? "Website responding" : "Website"} · HTTP ${siteStatus}`
          : "Website status unavailable"}
      </p>
      {encoder && (
        <>
          <p>
            Encoder {report.worker ?? "unknown"} · Jobs:{" "}
            {report.queueDepth ?? "unknown"} · Leased:{" "}
            {report.leased ?? "unknown"}
          </p>
          <p>
            Free: {size(report.freeBytes)} · Reserved:{" "}
            {size(report.reserveBytes)}
          </p>
        </>
      )}
      {project === "anya" && (
        <p>
          Film cleanup: {report.cleanup ?? "unknown"} · Stream failures:{" "}
          {report.streamFailures ?? "unknown"}
        </p>
      )}
      {!deployment && !revision && storageBytes === undefined ? (
        <p>Deployment and storage data unavailable.</p>
      ) : (
        <p>
          Deployment: {deployment ?? "unknown"} {revision} · Stored media:{" "}
          {size(storageBytes)}
        </p>
      )}
      <time dateTime={report.observed}>
        Observed {new Date(report.observed).toLocaleString()}
      </time>
    </>
  );
}

export function Directory({
  data,
  now,
  refresh,
  loading,
}: {
  data: Summary;
  now: number;
  refresh: () => void;
  loading: boolean;
}) {
  const [open, setOpen] = useState<Project>();
  const rows = projectKeys.map((project) => {
    const registered = data.projects.some((item) => item.project === project);
    const report = registered
      ? data.reports.find((item) => item.project === project)
      : undefined;
    const observed = report ? Date.parse(report.observed) : NaN;
    const minutes = Math.floor((now - observed) / 60000);
    const state = registered ? condition(report, now) : "unregistered";
    return { project, report, state, minutes, observed } as const;
  });
  const latest = Math.max(
    ...rows.map(({ observed }) =>
      observed <= now + 30000 ? observed : -Infinity,
    ),
  );
  const stale = rows.filter((row) => row.state === "stale").length;
  const attention = rows.filter((row) =>
    ["critical", "warning"].includes(row.state),
  ).length;
  const unknown = rows.filter((row) => row.state === "unknown").length;
  const missing = rows.length - data.projects.length;
  const summary = [
    `${rows.length} sites`,
    attention && `${attention} need${attention === 1 ? "s" : ""} attention`,
    stale && `${stale} stale report${stale === 1 ? "" : "s"}`,
    unknown && `${unknown} unknown`,
    missing && `${missing} not registered`,
  ].filter(Boolean);

  return (
    <>
      <div className="cms-row ops-summary">
        <strong role="status">{summary.join(" · ")}</strong>
        <button className="cms-link" disabled={loading} onClick={refresh}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      <div className="ops-directory">
        {rows.map(({ project, report, minutes, state, observed }) => {
          const expanded = open === project;
          const id = `report-${project}`;
          return (
            <section key={project}>
              <h2>
                <button
                  id={`toggle-${project}`}
                  aria-expanded={expanded}
                  aria-controls={id}
                  onClick={() => setOpen(expanded ? undefined : project)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setOpen(undefined);
                    if (
                      event.altKey ||
                      event.ctrlKey ||
                      event.metaKey ||
                      event.shiftKey
                    )
                      return;
                    const target = projectKeys[Number(event.key) - 1];
                    if (target && !event.repeat) {
                      document.getElementById(`toggle-${target}`)?.focus();
                      setOpen(open === target ? undefined : target);
                    }
                  }}
                >
                  <span>{projects[project]}</span>
                  <span className="ops-status" data-state={state}>
                    {labels[state]}
                  </span>
                  <span className="ops-age">
                    {observed <= now + 30000 ? age(minutes) : "—"}
                  </span>
                  <span aria-hidden="true" className="ops-sign" />
                </button>
              </h2>
              <div className="ops-readings" id={id} hidden={!expanded}>
                {expanded &&
                  (report ? (
                    <Observation
                      report={report}
                      minutes={minutes}
                      stale={state === "stale"}
                    />
                  ) : (
                    <p>
                      {state === "unregistered"
                        ? "Register this site in Projects to start monitoring."
                        : "Waiting for the first report."}
                    </p>
                  ))}
              </div>
            </section>
          );
        })}
      </div>
      <p className="cms-note">
        {Number.isFinite(latest)
          ? `Latest report ${new Date(latest).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`
          : "No current report"}{" "}
        · Stale after 5 minutes
      </p>
    </>
  );
}
