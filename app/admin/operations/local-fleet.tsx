import { useEffect, useRef, useState } from "react";
import { Action, Field, Notice } from "@/lib/shared-cms/react";
import {
  fleetCheckPassed,
  fleetFreshness,
  fleetSiteIds,
  fleetSites,
  readFleetFile,
  type FleetReport,
} from "@/lib/fleet-report";

export function LocalFleet({
  now,
  locked,
  unverified,
}: {
  now: number;
  locked: boolean;
  unverified: boolean;
}) {
  const [report, setReport] = useState<FleetReport>();
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );

  function clear() {
    generation.current++;
    setReport(undefined);
    setError("");
    setReading(false);
  }

  async function importFile(file: File) {
    clear();
    const current = generation.current;
    setReading(true);
    try {
      const next = await readFleetFile(file);
      if (current === generation.current) setReport(next);
    } catch {
      if (current === generation.current)
        setError(
          "Could not read this report. Choose a version 1 fleet JSON file no larger than 256 KiB.",
        );
    } finally {
      if (current === generation.current) setReading(false);
    }
  }

  const freshness = report ? fleetFreshness(report, now) : undefined;
  const historical = unverified || freshness !== "Fresh sample";
  return (
    <section className="ops-fleet" aria-labelledby="local-fleet-heading">
      <h2 id="local-fleet-heading">Local fleet report</h2>
      <p className="cms-note" id="local-fleet-help">
        Choose an on-demand report from the local infrastructure CLI. Read only,
        unverified source; nothing is uploaded or saved. This does not change
        project registration or access.
      </p>
      <div className="cms-actions ops-form">
        <Field label="Choose local fleet JSON">
          <input
            type="file"
            accept=".json,application/json"
            disabled={locked || reading}
            aria-describedby="local-fleet-help"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file && !locked) void importFile(file);
            }}
          />
        </Field>
        {(report || reading || error) && (
          <Action onClick={clear}>Clear local report</Action>
        )}
      </div>
      {reading && <p role="status">Reading local report…</p>}
      {error && <Notice error>{error}</Notice>}
      {!report && !reading && !error && (
        <p className="cms-note">
          No local sample imported. No fleet checks verified.
        </p>
      )}
      {report && (
        <>
          <p role="status">
            {freshness}
            {unverified ? " · Owner verification unavailable" : ""} ·{" "}
            <time dateTime={report.sampledAt}>
              {new Date(report.sampledAt).toLocaleString()}
            </time>{" "}
            · Stale after 5 minutes
          </p>
          <h3>Recorded probes</h3>
          {!report.checks.length && (
            <p className="cms-note">
              No probe measurements. Condition unknown.
            </p>
          )}
          <dl className="ops-metrics">
            {report.checks.map((check) => (
              <div key={check.id}>
                <dt>{check.id}</dt>
                <dd>
                  {historical ? "Last: " : ""}
                  {fleetCheckPassed(check) ? "Passed" : "Failed"} ·{" "}
                  {check.status === null
                    ? "HTTP unknown"
                    : `HTTP ${check.status}`}{" "}
                  · {check.ms === null ? "Timing unknown" : `${check.ms} ms`}
                </dd>
              </div>
            ))}
          </dl>
          <h3>Recorded sites · report only</h3>
          {fleetSiteIds.map((id) => {
            const site = report.sites.find((item) => item.id === id);
            return (
              <div className="cms-entry" key={id}>
                <h4>{fleetSites[id]}</h4>
                <dl className="ops-metrics">
                  <div>
                    <dt>Deployment</dt>
                    <dd>{site?.deploy ?? "unknown"}</dd>
                  </div>
                  <div>
                    <dt>Revision</dt>
                    <dd>{site?.revision ?? "unknown"}</dd>
                  </div>
                  <div>
                    <dt>Stored bytes</dt>
                    <dd>{site?.bytes?.toLocaleString() ?? "unknown"}</dd>
                  </div>
                  <div>
                    <dt>Bytes per day</dt>
                    <dd>{site?.bytesPerDay?.toLocaleString() ?? "unknown"}</dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
