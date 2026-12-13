import { changeRequest, readOperations } from "@/lib/operations";
import { getOperator } from "@/lib/server/operator";
import { getServiceRoleSupabase } from "@/lib/server/supabase";
import { SITE_ORIGIN } from "@/lib/site-config";

export const dynamic = "force-dynamic";

function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function GET() {
  try {
    const owner = await getOperator();
    if (!owner) return reply(null, 403);
    const { data, error } = await getServiceRoleSupabase().rpc(
      "cms_operations",
      {
        p_actor: owner.id,
      },
    );
    if (error) return reply(null, error.code === "42501" ? 403 : 503);
    return reply(readOperations(data));
  } catch {
    return reply(null, 503);
  }
}

export async function POST(request: Request) {
  const origin =
    process.env.NODE_ENV === "production"
      ? SITE_ORIGIN
      : new URL(request.url).origin;
  if (request.headers.get("origin") !== origin) return reply(null, 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply(null, 415);
  try {
    const owner = await getOperator();
    if (!owner) return reply(null, 403);
    const input = changeRequest(await request.json().catch(() => null));
    if (!input) return reply(null, 400);
    if (input.action === "grant" && input.user === owner.id.toLowerCase())
      return reply({ reason: "self_grant" }, 400);
    const args = { p_actor: owner.id, p_project: input.project };
    const db = getServiceRoleSupabase();
    const { error } =
      input.action === "register"
        ? await db.rpc("cms_register_project", args)
        : await db.rpc("cms_set_access", {
            ...args,
            p_user: input.user,
            p_grant: input.action === "grant",
          });
    if (error) {
      if (error.code === "42501") return reply(null, 403);
      if (error.code === "22023")
        return reply(
          {
            reason:
              error.message === "CMS target user does not exist"
                ? "unknown_account"
                : "invalid_request",
          },
          409,
        );
      // A transport failure does not establish whether the RPC committed.
      return reply(null, 503);
    }
    return reply({ ok: true });
  } catch {
    return reply(null, 503);
  }
}
