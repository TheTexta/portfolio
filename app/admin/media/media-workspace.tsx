"use client";

import { useState, type ReactNode } from "react";
import { Notice } from "@/lib/shared-cms/react";
import AdminWorkspace from "../admin-workspace";

export type MediaNavigation = {
  graph: boolean;
  operator: boolean;
  owner: boolean;
  editor: boolean;
};

export function MediaWorkspace({
  navigation,
  section,
  children,
}: {
  navigation: MediaNavigation;
  section: "owner" | "editor";
  children: ReactNode;
}) {
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState(false);

  async function logout() {
    setSigningOut(true);
    setError(false);
    try {
      const response = await fetch("/api/admin/photo-graph/logout", {
        method: "POST",
      });
      if (!response.ok) throw Error();
      window.location.replace("/admin");
    } catch {
      setError(true);
      setSigningOut(false);
    }
  }

  return (
    <AdminWorkspace
      navigation={
        <>
          {navigation.graph && <a href="/admin">Photo Graph</a>}
          {navigation.editor && (
            <a
              href="/admin/write-up-media"
              aria-current={section === "editor" ? "page" : undefined}
            >
              Write-up media
            </a>
          )}
          {navigation.owner && (
            <a
              href="/admin/media"
              aria-current={section === "owner" ? "page" : undefined}
            >
              Fleet media
            </a>
          )}
          {navigation.operator && <a href="/admin/operations">Operations</a>}
        </>
      }
      account={
        <button
          type="button"
          disabled={signingOut}
          onClick={() => void logout()}
        >
          {signingOut ? "Signing out…" : "Log out"}
        </button>
      }
    >
      <main className="cms-body ops-body">
        {error && <Notice error>Could not sign out. Try again.</Notice>}
        {children}
      </main>
    </AdminWorkspace>
  );
}
