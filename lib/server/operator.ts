import "server-only";
import { uuid } from "@/lib/operations";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export function isOperator(user: { id: string } | null) {
  const owner = process.env.CMS_OPERATOR_USER_ID;
  return Boolean(
    user &&
    owner &&
    uuid.test(owner) &&
    user.id.toLowerCase() === owner.toLowerCase(),
  );
}

export async function getOperator() {
  const client = await createServerSupabaseClient({ readOnly: true });
  const { data, error } = await client.auth.getUser();
  return !error && isOperator(data.user) ? data.user : null;
}
