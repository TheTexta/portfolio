"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Action, Workspace } from "@/lib/shared-cms/react";
import {
  EDITORIAL_INPUT_CLASS,
  EDITORIAL_LABEL_CLASS,
} from "@/app/components/ui/editorial";

export default function AdminLoginClient() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!email.trim() || !password) {
      setError("Email and password are required.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/admin/photo-graph/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;

        setError(body?.error ?? "Sign-in failed.");
        return;
      }

      router.refresh();
    } catch {
      setError("Unable to sign in right now.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Workspace className="dy-admin" title="Dexter Young">
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] w-full max-w-xl items-center px-5 py-12 sm:px-8">
        <main className="w-full border-y border-ink py-8">
          <h1 className="cms-title">Sign in</h1>
          <p className="mt-3 text-sm leading-6 text-muted">
            Use your administrator account to open your workspace.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-3">
            <label className={EDITORIAL_LABEL_CLASS} htmlFor="admin-email">
              Email
            </label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={EDITORIAL_INPUT_CLASS}
              autoComplete="username"
              required
              disabled={submitting}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "admin-login-error" : undefined}
            />
            <label className={EDITORIAL_LABEL_CLASS} htmlFor="admin-password">
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={EDITORIAL_INPUT_CLASS}
              autoComplete="current-password"
              required
              disabled={submitting}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "admin-login-error" : undefined}
            />

            {error && (
              <p
                id="admin-login-error"
                role="alert"
                className="border border-danger p-3 text-sm text-danger"
              >
                {error}
              </p>
            )}

            <Action type="submit" disabled={submitting} tone="primary">
              {submitting ? "Signing in..." : "Sign In"}
            </Action>
          </form>
        </main>
      </div>
    </Workspace>
  );
}
