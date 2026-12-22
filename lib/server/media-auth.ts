import "server-only";

import { uuid } from "@/lib/operations";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export function isMediaOwner(user: { id: string } | null) {
  const owners = process.env.DEXTERY_MEDIA_OWNER_USER_IDS?.split(",").map(
    (id) => id.trim().toLowerCase(),
  );
  return Boolean(
    user &&
    owners?.every((id) => uuid.test(id)) &&
    owners.includes(user.id.toLowerCase()),
  );
}

export async function getMediaOwner({ readOnly = false } = {}) {
  const supabase = await createServerSupabaseClient({ readOnly });
  const { data, error } = await supabase.auth.getUser();
  return !error && isMediaOwner(data.user) ? data.user : null;
}
