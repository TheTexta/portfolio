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

// Evaluate the observation separately from whether it is still current.
function condition(report: Report) {
  const { siteStatus, status, worker, cleanup, deploy } = report;
  const states = [status, worker, cleanup];
  if (
    states.includes("critical") ||
    deploy === "error" ||
    (siteStatus && (siteStatus < 200 || siteStatus >= 400))
  )
    return "critical";
  if (states.includes("warning") || (siteStatus && siteStatus >= 300))
    return "warning";
  if (!siteStatus || status === "unknown") return "unknown";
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
  unregistered: "Not registered",
};

function Observation({
  report,
  historical,
}: {
  report: Report;
  historical: boolean;
}) {
  const { siteStatus, deploy, revision, storageBytes, project } = report;
  const encoder = project === "anya" || project === "bur1alrites";
  const metrics = [
    ["Website", siteStatus ? `HTTP ${siteStatus}` : "Unknown"],
    ...(encoder
      ? [
          ["Encoder", report.worker ?? "unknown"],
          ["Jobs", report.queueDepth ?? "unknown"],
          ["Leased", report.leased ?? "unknown"],
          ["Free space", size(report.freeBytes)],
          ["Reserved", size(report.reserveBytes)],
        ]
      : []),
    ...(project === "anya"
      ? [
          ["Film cleanup", report.cleanup ?? "unknown"],
          ["Stream failures", report.streamFailures ?? "unknown"],
        ]
      : []),
    ["Deployment", [deploy ?? "unknown", revision].filter(Boolean).join(" · ")],
    ["Stored media", size(storageBytes)],
  ];
  return (
    <>
      <time dateTime={report.observed}>
        {historical ? "Last known" : "Observed"} ·{" "}
        {new Date(report.observed).toLocaleString()}
      </time>
      <dl className="ops-metrics">
        {metrics.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export function Directory({
  data,
  now,
  refresh,
  loading,
  unverified,
}: {
  data: Summary;
  now: number;
  refresh: () => void;
  loading: boolean;
  unverified: boolean;
}) {
  const [open, setOpen] = useState<Project>();
  const rows = projectKeys.map((project) => {
    const registered = data.projects.some((item) => item.project === project);
    const report = registered
      ? data.reports.find((item) => item.project === project)
      : undefined;
    const observed = report ? Date.parse(report.observed) : NaN;
    const minutes = Math.floor((now - observed) / 60000);
    const stale = reportStatus(report, now) === "stale";
    const state = !registered
      ? "unregistered"
      : report && observed <= now + 30000
        ? condition(report)
        : "unknown";
    return { project, report, state, stale, minutes, observed } as const;
  });
  const latest = Math.max(
    ...rows.map(({ observed }) =>
      observed <= now + 30000 ? observed : -Infinity,
    ),
  );
  const stale = rows.filter((row) => row.stale).length;
  const lastCritical = rows.filter(
    (row) => row.stale && row.state === "critical",
  ).length;
  const attention = rows.filter(
    (row) => !row.stale && ["critical", "warning"].includes(row.state),
  ).length;
  const unknown = rows.filter(
    (row) => !row.stale && row.state === "unknown",
  ).length;
  const missing = rows.length - data.projects.length;
  const summary = [
    `${rows.length} sites`,
    attention &&
      (unverified
        ? `${attention} needed attention`
        : `${attention} need${attention === 1 ? "s" : ""} attention`),
    stale && `${stale} stale report${stale === 1 ? "" : "s"}`,
    lastCritical && `${lastCritical} previously critical`,
    unknown && `${unknown} unknown`,
    missing && `${missing} not registered`,
  ].filter(Boolean);

  return (
    <>
      <div className="cms-row ops-summary">
        <strong role="status">{summary.join(" · ")}</strong>
        <button
          className="cms-link"
          aria-disabled={loading}
          onClick={() => {
            if (!loading) refresh();
          }}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      <div className="ops-directory">
        {rows.map(({ project, report, minutes, state, stale, observed }) => {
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
                  <span
                    className="ops-status"
                    data-state={stale ? "stale" : state}
                  >
                    {stale ? (
                      <span>Stale</span>
                    ) : unverified && report ? (
                      `Last: ${labels[state]}`
                    ) : (
                      labels[state]
                    )}
                    {stale && (
                      <span className="ops-previous">
                        Last: {labels[state]}
                      </span>
                    )}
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
                      historical={stale || unverified}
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
