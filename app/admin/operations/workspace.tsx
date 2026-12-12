"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Action, Field, Notice, Review } from "@/lib/shared-cms/react";
import AdminWorkspace from "../admin-workspace";
import {
  projects,
  projectKeys,
  reportStatus,
  uuid,
  type Change,
  type Report,
  type Summary,
} from "@/lib/operations";

const route = "/api/admin/operations";
const sections = ["Operations", "Projects", "Access"] as const;
type Section = (typeof sections)[number];
const labels = {
  register: "Register project",
  grant: "Grant access",
  revoke: "Revoke access",
};

function size(bytes?: number) {
  if (bytes === undefined) return "Unknown";
  return `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
}

function time(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
}

function Observation({ report, now }: { report?: Report; now: number }) {
  if (!report) return <p className="cms-note">Waiting for the first report.</p>;
  const status = reportStatus(report, now);
  const processing =
    report.project === "anya" || report.project === "bur1alrites";
  return (
    <>
      <p className="cms-note">
        {status === "stale" && "Last known values only. "}
        Observed <time dateTime={report.observed}>{time(report.observed)}</time>
      </p>
      <dl className="ops-readings">
        <div>
          <dt>Website</dt>
          <dd>{report.siteStatus ? `HTTP ${report.siteStatus}` : "Unknown"}</dd>
        </div>
        <div>
          <dt>Deployment</dt>
          <dd>
            {report.deploy ?? "Unknown"} {report.revision}
          </dd>
        </div>
        <div>
          <dt>Stored media</dt>
          <dd>{size(report.storageBytes)}</dd>
        </div>
        {processing && (
          <>
            <div>
              <dt>Encoder</dt>
              <dd>{report.worker ?? "Unknown"}</dd>
            </div>
            <div>
              <dt>Jobs / leased</dt>
              <dd>
                {report.queueDepth ?? "?"} / {report.leased ?? "?"}
              </dd>
            </div>
            <div>
              <dt>Free / reserve</dt>
              <dd>
                {size(report.freeBytes)} / {size(report.reserveBytes)}
              </dd>
            </div>
          </>
        )}
        {report.project === "anya" && (
          <>
            <div>
              <dt>Film cleanup</dt>
              <dd>{report.cleanup ?? "Unknown"}</dd>
            </div>
            <div>
              <dt>Stream failures</dt>
              <dd>{report.streamFailures ?? "Unknown"}</dd>
            </div>
          </>
        )}
      </dl>
    </>
  );
}

export default function Operations({ graph }: { graph: boolean }) {
  const [section, setSection] = useState<Section>("Operations");
  const [data, setData] = useState<Summary>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [review, setReview] = useState<Change>();
  const [now, setNow] = useState(0);
  const pending = useRef<AbortController | null>(null);
  const writing = useRef(false);

  const refresh = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    try {
      const response = await fetch(route, {
        cache: "no-store",
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(15000),
        ]),
      });
      if (!response.ok) throw Error();
      const snapshot: Summary = await response.json();
      if (controller.signal.aborted) return;
      setData(snapshot);
      setNow(Date.now());
      setError("");
    } catch {
      if (!controller.signal.aborted) {
        setData(undefined);
        setError(
          "Could not verify project access or health. Check your session and the operations database, then refresh.",
        );
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const start = window.setTimeout(() => void refresh(), 0);
    const tick = window.setInterval(() => {
      setNow(Date.now());
      if (!document.hidden && section === "Operations" && !writing.current)
        void refresh();
    }, 60000);
    return () => {
      clearTimeout(start);
      clearInterval(tick);
      pending.current?.abort();
    };
  }, [refresh, section]);

  async function apply() {
    if (!review || writing.current) return;
    writing.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(route, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(review),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok || (await response.json()).ok !== true) throw Error();
      setMessage(
        `${projects[review.project]}: ${review.action === "register" ? "project registered" : review.action === "grant" ? "membership granted" : "membership revoked"}.`,
      );
    } catch {
      setMessage(
        "Change unconfirmed. Check the account, current membership and history before trying again.",
      );
    } finally {
      setReview(undefined);
      await refresh();
      writing.current = false;
      setBusy(false);
    }
  }

  const locked = loading || busy;
  async function logout() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/photo-graph/logout", {
        method: "POST",
      });
      if (!response.ok) throw Error();
      window.location.replace("/admin");
    } catch {
      setMessage("Could not sign out. Try again.");
      setBusy(false);
    }
  }
  return (
    <AdminWorkspace
      account={
        <button type="button" disabled={busy} onClick={() => void logout()}>
          Log out
        </button>
      }
      navigation={
        <>
          {sections.map((tab) => (
            <button
              key={tab}
              type="button"
              disabled={busy}
              aria-current={tab === section ? "page" : undefined}
              onClick={() => {
                setSection(tab);
                setMessage("");
              }}
            >
              {tab}
            </button>
          ))}
          {graph && (
            <a href="/admin" className="ml-auto">
              Photo Graph
            </a>
          )}
        </>
      }
    >
      <main className="cms-body ops-body">
        <div className="cms-row admin-heading">
          <h1 className="cms-title">{section}</h1>
          <Action disabled={locked} onClick={() => void refresh()}>
            {loading ? "Refreshing…" : "Refresh"}
          </Action>
        </div>
        <p className="cms-note my-5">
          {section === "Operations"
            ? "Reports refresh every minute. A report older than five minutes is marked stale."
            : section === "Projects"
              ? "Connect existing sites to monitoring and access management. Registration creates no accounts or hosting resources."
              : "Memberships apply to sites using shared access. Sites in legacy or comparison mode still use their own permissions. Project access never grants operations access."}
        </p>
        {message && <Notice>{message}</Notice>}
        {error && <Notice error>{error}</Notice>}
        {data &&
          section === "Projects" &&
          projectKeys.map((project) => {
            const existing = data.projects.find(
              (item) => item.project === project,
            );
            return (
              <section className="cms-entry" key={project}>
                <div className="cms-row">
                  <h2>{projects[project]}</h2>
                  {existing ? (
                    <span>Registered {time(existing.registered)}</span>
                  ) : (
                    <Action
                      disabled={locked}
                      onClick={() => setReview({ action: "register", project })}
                    >
                      Register project
                    </Action>
                  )}
                </div>
              </section>
            );
          })}
        {data && section !== "Projects" && !data.projects.length && (
          <Notice>Register an existing site in Projects to get started.</Notice>
        )}
        {data &&
          section === "Operations" &&
          data.projects.map(({ project }) => {
            const report = data.reports.find(
              (item) => item.project === project,
            );
            const status = reportStatus(report, now);
            return (
              <section key={project} className="cms-entry">
                <div className="cms-row">
                  <h2>{projects[project]}</h2>
                  <strong className="ops-status" data-state={status}>
                    {status}
                  </strong>
                </div>
                <Observation report={report} now={now} />
              </section>
            );
          })}
        {data && section === "Access" && (
          <>
            {data.members.length >= 1000 && (
              <Notice error>
                Only the first 1,000 memberships are shown. Verify any missing
                account directly before changing access.
              </Notice>
            )}
            {data.projects.map(({ project }) => {
              const members = data.members.filter(
                (item) => item.project === project,
              );
              return (
                <section key={project} className="cms-entry">
                  <h2>{projects[project]}</h2>
                  {!members.length && (
                    <p className="cms-note">
                      {data.members.length >= 1000
                        ? "No memberships in this sample."
                        : "No central memberships."}
                    </p>
                  )}
                  {members.map(({ user }) => (
                    <div key={user} className="cms-row">
                      <span>{user}</span>
                      <Action
                        tone="danger"
                        disabled={locked}
                        onClick={() =>
                          setReview({ action: "revoke", project, user })
                        }
                      >
                        Revoke access
                      </Action>
                    </div>
                  ))}
                  <form
                    className="cms-actions ops-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const user = String(
                        new FormData(event.currentTarget).get("user"),
                      )
                        .trim()
                        .toLowerCase();
                      if (!locked && uuid.test(user))
                        setReview({ action: "grant", project, user });
                    }}
                  >
                    <Field
                      label={`Existing Supabase user ID for ${projects[project]}`}
                    >
                      <input
                        name="user"
                        required
                        autoComplete="off"
                        maxLength={36}
                        pattern={uuid.source.replaceAll("a-f", "a-fA-F")}
                        title="Enter the UUID of an existing user"
                      />
                    </Field>
                    <Action type="submit" disabled={locked}>
                      Review grant
                    </Action>
                  </form>
                </section>
              );
            })}
            <h2 className="mt-10">Recent changes</h2>
            {!data.audit.length && (
              <p className="cms-note">No changes recorded.</p>
            )}
            {data.audit.map((item, i) => (
              <div key={`${item.created}-${i}`} className="cms-entry">
                <div className="cms-row">
                  <span>
                    {projects[item.project]} · {item.action} {item.user}
                  </span>
                  <time dateTime={item.created}>{time(item.created)}</time>
                </div>
              </div>
            ))}
          </>
        )}
        {review && (
          <Review
            title={`${labels[review.action]}: ${projects[review.project]}?`}
            confirm={labels[review.action]}
            destructive={review.action === "revoke"}
            onCancel={() => setReview(undefined)}
            onConfirm={() => void apply()}
            busy={busy}
          >
            {review.action === "register" ? (
              <p>Register this site without assigning any editors.</p>
            ) : (
              <p>
                {review.action === "grant"
                  ? "Give site administration rights to"
                  : "Remove shared administration rights from"}{" "}
                {review.user} for this project only. This change is recorded and
                takes effect where shared permissions are enabled.
              </p>
            )}
          </Review>
        )}
      </main>
    </AdminWorkspace>
  );
}
