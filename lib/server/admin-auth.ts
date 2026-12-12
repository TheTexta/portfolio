import "server-only";

import type { User } from "@supabase/supabase-js";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { projectAccess } from "@/lib/shared-cms/access";

export function isAdminUser(user: Pick<User, "id"> | null) {
  if (!user) return false;

  const adminIds = (process.env.SUPABASE_ADMIN_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);

  return adminIds.includes(user.id.toLowerCase());
}

export async function hasPhotoGraphAccess(
  user: User | null,
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
) {
  if (!user) return false;
  return projectAccess(
    "portfolio",
    process.env.CMS_ACCESS_MODE,
    isAdminUser(user),
    () => supabase.rpc("cms_has_access", { p_project: "portfolio" }),
  );
}

export async function getWorkspaceUser({ readOnly = false } = {}) {
  const supabase = await createServerSupabaseClient({ readOnly });
  // Validate with Auth; never authorize from the cookie's stored user object.
  const { data, error } = await supabase.auth.getUser();

  const user = error ? null : data.user;
  return { user, graph: await hasPhotoGraphAccess(user, supabase) };
}

export async function getAdminUser() {
  const { user, graph } = await getWorkspaceUser();
  return graph ? user : null;
}
