"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Action, Field, Notice, Review } from "@/lib/shared-cms/react";
import AdminWorkspace from "../admin-workspace";
import { Directory } from "./directory";
import { LocalFleet } from "./local-fleet";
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
  grant: "Grant shared membership",
  revoke: "Revoke shared membership",
};

type Result = { change: Change; success: boolean; text: string };

function accountRef(user: string) {
  return `Account ${user.slice(0, 8)}…${user.slice(-6)}`;
}

function Account({ user }: { user: string }) {
  return (
    <details className="ops-account">
      <summary>{accountRef(user)}</summary>
      <span className="ops-id">{user}</span>
    </details>
  );
}

function ChangeResult({
  result,
  unverified,
}: {
  result: Result;
  unverified: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [result]);
  const { change, success, text } = result;
  return (
    <div
      className="cms-notice ops-result"
      role={success ? "status" : "alert"}
      ref={ref}
      tabIndex={-1}
    >
      <strong>
        {projects[change.project]} · {labels[change.action]}
      </strong>
      {"user" in change && <p className="ops-id">{change.user}</p>}
      <p>{text}</p>
      {unverified && (
        <p>The list is out of date. Refresh before making another change.</p>
      )}
    </div>
  );
}

function membershipScope(action: "grant" | "revoke") {
  return action === "revoke"
    ? "Site access is not verified. If the site uses its own access list, remove this account there too."
    : "Site access is not verified. This grants editor access only where the site uses shared permissions.";
}

function time(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
}

export default function Operations({
  graph,
  fleetMedia,
}: {
  graph: boolean;
  fleetMedia: boolean;
}) {
  const [section, setSection] = useState<Section>("Operations");
  const [data, setData] = useState<Summary>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<Result>();
  const [checkedAt, setCheckedAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [review, setReview] = useState<Change>();
  const [now, setNow] = useState(0);
  const pending = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const grantForm = useRef<HTMLFormElement | null>(null);

  const clearAccess = useCallback(() => {
    setData(undefined);
    setCheckedAt(0);
    setReview(undefined);
    setResult(undefined);
    grantForm.current = null;
    setError("Owner access could not be verified. Sign in again to continue.");
  }, []);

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
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) {
        clearAccess();
        return "denied";
      }
      if (!response.ok) throw Error();
      const snapshot: Summary = await response.json();
      if (controller.signal.aborted) return;
      setData(snapshot);
      const checked = Date.now();
      setNow(checked);
      setCheckedAt(checked);
      setError("");
    } catch {
      if (!controller.signal.aborted) {
        setNow(Date.now());
        setError("Refresh failed. Try again to verify the latest data.");
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [clearAccess]);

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

  const locked = loading || busy || !!error;

  async function submit(change: Change): Promise<Result | undefined> {
    try {
      const response = await fetch(route, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(change),
        signal: AbortSignal.timeout(20000),
      });
      if (response.status === 401 || response.status === 403) {
        clearAccess();
        return;
      }
      const body = await response.json().catch(() => null);
      if (response.ok && body?.ok === true) {
        return {
          change,
          success: true,
          text:
            change.action === "register"
              ? "Project registered. No editors were added."
              : `Shared membership ${change.action === "grant" ? "granted" : "revoked"}. ${membershipScope(change.action)}`,
        };
      } else if ([400, 409, 415].includes(response.status)) {
        return {
          change,
          success: false,
          text:
            body?.reason === "unknown_account"
              ? "No account matches this ID. Check the full Supabase user ID."
              : body?.reason === "self_grant"
                ? "You cannot grant yourself shared membership."
                : "Request rejected. Check the project and account details before trying again.",
        };
      } else throw Error();
    } catch {
      return {
        change,
        success: false,
        text:
          change.action === "register"
            ? "Registration unconfirmed. Check the project list before trying again."
            : "Change unconfirmed. Check shared memberships and recent changes before trying again.",
      };
    }
  }

  async function apply() {
    if (!review || writing.current || locked || !data) return;
    writing.current = true;
    setBusy(true);
    setResult(undefined);
    try {
      const outcome = await submit(review);
      if (outcome && (await refresh()) !== "denied") {
        if (outcome.success && review.action === "grant")
          grantForm.current?.reset();
        setResult(outcome);
      }
    } finally {
      setReview(undefined);
      writing.current = false;
      setBusy(false);
    }
  }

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
          {fleetMedia && <a href="/admin/media">Fleet media</a>}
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
                setResult(undefined);
              }}
            >
              {tab}
            </button>
          ))}
        </>
      }
    >
      <main className="cms-body ops-body">
        <h1 className="sr-only">{section}</h1>
        {(section !== "Operations" || !data) && (
          <div className="cms-row ops-tools">
            <p className="cms-note">
              {section === "Operations"
                ? "Website and service reports"
                : section === "Projects"
                  ? "Register existing sites for monitoring and shared membership."
                  : "Shared memberships apply to one site, never to Operations. Check site-specific access separately."}
            </p>
            <button
              className="cms-link"
              aria-disabled={busy || loading}
              onClick={() => {
                if (!busy && !loading) void refresh();
              }}
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        )}
        {message && <Notice>{message}</Notice>}
        {error && (
          <Notice error>
            {error}
            {checkedAt > 0 && (
              <p>
                Read-only · Unverified snapshot from{" "}
                {time(new Date(checkedAt).toISOString())}.
              </p>
            )}
          </Notice>
        )}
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
                      aria-label={`Register project: ${projects[project]}`}
                      disabled={locked}
                      onClick={() => setReview({ action: "register", project })}
                    >
                      Register project
                    </Action>
                  )}
                </div>
                {result?.change.project === project && (
                  <ChangeResult result={result} unverified={!!error} />
                )}
              </section>
            );
          })}
        {data && section !== "Projects" && !data.projects.length && (
          <Notice>Register an existing site in Projects to get started.</Notice>
        )}
        {data && section === "Operations" && (
          <>
            <Directory
              data={data}
              now={now}
              loading={loading || busy}
              unverified={!!error}
              refresh={refresh}
            />
            <LocalFleet now={now} locked={locked} unverified={!!error} />
          </>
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
                        : "No shared memberships."}
                    </p>
                  )}
                  {members.map(({ user }) => (
                    <div key={user} className="cms-row">
                      <Account user={user} />
                      <Action
                        tone="danger"
                        aria-label={`Revoke shared membership: ${projects[project]}, ${user}`}
                        disabled={locked}
                        onClick={() =>
                          setReview({ action: "revoke", project, user })
                        }
                      >
                        Revoke shared membership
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
                      if (locked || !uuid.test(user)) return;
                      const change = {
                        action: "grant",
                        project,
                        user,
                      } as const;
                      if (members.some((member) => member.user === user)) {
                        setResult({
                          change,
                          success: false,
                          text: "This account already has a shared membership here.",
                        });
                        return;
                      }
                      grantForm.current = event.currentTarget;
                      setReview(change);
                    }}
                  >
                    <Field
                      label={`Existing Supabase user ID for ${projects[project]}`}
                    >
                      <input
                        name="user"
                        disabled={locked}
                        required
                        autoComplete="off"
                        maxLength={36}
                        pattern={uuid.source.replaceAll("a-f", "a-fA-F")}
                        title="Enter the UUID of an existing user"
                      />
                    </Field>
                    <Action
                      type="submit"
                      disabled={locked}
                      aria-label={`Review grant: ${projects[project]}`}
                    >
                      Review grant
                    </Action>
                  </form>
                  {result?.change.project === project && (
                    <ChangeResult result={result} unverified={!!error} />
                  )}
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
                  <div>
                    {projects[item.project]} · {item.action}
                    {item.user && <Account user={item.user} />}
                  </div>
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
                <div>
                  <strong>{accountRef(review.user)}</strong>
                  <p className="ops-id">{review.user}</p>
                </div>
                <p>
                  Shared memberships shown:{" "}
                  {data?.members
                    .filter(({ user }) => user === review.user)
                    .map(({ project }) => projects[project])
                    .join(", ") || "None"}
                  .
                </p>
                <p>{membershipScope(review.action)}</p>
                <p className="cms-note">
                  Only {projects[review.project]} is affected. Changes are
                  recorded.
                </p>
              </>
            )}
          </Review>
        )}
      </main>
    </AdminWorkspace>
  );
}
