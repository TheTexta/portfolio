"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Action, Field, Notice, Review } from "@/lib/shared-cms/react";
import AdminWorkspace from "../admin-workspace";
import { Directory } from "./directory";
import {
  projects,
  projectKeys,
  uuid,
  type Change,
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

function time(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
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
        <>
          {graph && <a href="/admin">Photo Graph</a>}
          <button type="button" disabled={busy} onClick={() => void logout()}>
            Log out
          </button>
        </>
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
        </>
      }
    >
      <main className="cms-body ops-body">
        <h1 className="cms-heading">{section}</h1>
        {(section !== "Operations" || !data) && (
          <div className="cms-row ops-tools">
            <p className="cms-note">
              {section === "Operations"
                ? "Website and service reports"
                : section === "Projects"
                  ? "Register an existing site for monitoring and access management. This creates no accounts or hosting resources."
                  : "Editor access applies only to the selected site where shared permissions are enabled. It never grants access to Operations."}
            </p>
            <button
              className="cms-link"
              disabled={locked}
              onClick={() => void refresh()}
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        )}
        {message && <Notice>{message}</Notice>}
        {error && <Notice error>{error}</Notice>}
        {data &&
          section === "Projects" &&
          projectKeys.map((project) => {
            const existing = data.projects.find(
              (item) => item.project === project,
            );
            return (
              <section className="ops-project" key={project}>
                <div className="cms-row">
                  <h2>{projects[project]}</h2>
                  {existing ? (
                    <time className="cms-note" dateTime={existing.registered}>
                      Registered{" "}
                      {new Date(existing.registered).toLocaleDateString(
                        undefined,
                        { dateStyle: "medium" },
                      )}
                    </time>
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
        {data && section === "Operations" && (
          <Directory data={data} now={now} loading={locked} refresh={refresh} />
        )}
        {data && section === "Access" && (
          <>
            {data.members.length >= 1000 && (
              <Notice error>
                Only the first 1,000 memberships are shown. Verify any missing
                account directly before changing access.
              </Notice>
            )}
            {projectKeys.map((project) => {
              if (!data.projects.some((item) => item.project === project))
                return null;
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
                      <span className="ops-id">{user}</span>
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
                  <time className="cms-note" dateTime={item.created}>
                    {time(item.created)}
                  </time>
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
              <>
                <p className="ops-id">{review.user}</p>
                <p>
                  This account will{" "}
                  {review.action === "grant" ? "gain" : "lose"} editor access to{" "}
                  {projects[review.project]} only. This change is recorded and
                  takes effect where shared permissions are enabled.
                </p>
              </>
            )}
          </Review>
        )}
      </main>
    </AdminWorkspace>
  );
}
