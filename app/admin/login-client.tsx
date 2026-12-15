"use client";

import { FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Action, Field, Notice } from "@/lib/shared-cms/react";
import AdminWorkspace from "./admin-workspace";

export default function AdminLoginClient() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const signingIn = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (signingIn.current) return;

    if (!email.trim() || !password) {
      setError("Email and password are required.");
      return;
    }

    signingIn.current = true;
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
      signingIn.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AdminWorkspace>
      <main className="cms-body">
        <h1 className="cms-heading">Sign in</h1>
        <form
          onSubmit={handleSubmit}
          className="mx-auto mt-6 grid max-w-sm gap-4"
        >
          <Field label="Email">
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              required
              disabled={submitting}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "admin-login-error" : undefined}
            />
          </Field>
          <Field label="Password">
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              disabled={submitting}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "admin-login-error" : undefined}
            />
          </Field>

          {error && (
            <Notice error>
              <span id="admin-login-error">{error}</span>
            </Notice>
          )}

          <Action
            type="submit"
            disabled={submitting}
            loading={submitting}
            loadingLabel="Signing in…"
            tone="primary"
          >
            Sign in
          </Action>
        </form>
      </main>
    </AdminWorkspace>
  );
}
