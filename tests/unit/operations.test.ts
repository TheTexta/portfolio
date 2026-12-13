import { beforeEach, afterEach, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock("@/lib/server/supabase", () => ({
  getServiceRoleSupabase: () => ({ rpc: mocks.rpc }),
}));
import { GET, POST } from "@/app/api/admin/operations/route";
import { reportStatus } from "@/lib/operations";

const actor = "11111111-1111-4111-8111-111111111111";
const user = "22222222-2222-4222-8222-222222222222";
const grant = { action: "grant", project: "elliot", user };
function send(body: unknown, origin = "http://localhost") {
  return POST(
    new Request("http://localhost/api/admin/operations", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CMS_OPERATOR_USER_ID", actor);
  mocks.getUser.mockResolvedValue({ data: { user: { id: actor } } });
  mocks.rpc.mockResolvedValue({ error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
});
it("keeps a Photo Graph administrator outside operations and denies missing configuration", async () => {
  vi.stubEnv("SUPABASE_ADMIN_USER_IDS", user);
  mocks.getUser.mockResolvedValue({ data: { user: { id: user } } });
  expect((await GET()).status).toBe(403);
  expect((await send(grant)).status).toBe(403);
  vi.stubEnv("CMS_OPERATOR_USER_ID", "");
  expect((await GET()).status).toBe(403);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("rejects foreign origins, forged actor, unknown projects and self-grants before service access", async () => {
  expect((await send(grant, "https://other.example")).status).toBe(403);
  for (const input of [
    { ...grant, actor },
    { ...grant, project: "constructor" },
    { ...grant, user: actor },
    { ...grant, user: "invalid" },
  ])
    expect((await send(input)).status).toBe(400);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("derives actor on every write and supports relinquishing site membership", async () => {
  expect((await send(grant)).ok).toBe(true);
  expect(mocks.rpc).toHaveBeenCalledWith("cms_set_access", {
    p_actor: actor,
    p_user: user,
    p_grant: true,
    p_project: "elliot",
  });
  expect((await send({ ...grant, action: "revoke", user: actor })).ok).toBe(
    true,
  );
  mocks.getUser.mockResolvedValue({ error: {}, data: { user: { id: actor } } });
  expect((await send(grant)).status).toBe(403);
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
});
it("distinguishes operator denial, known rejection and uncertain writes without exposing RPC errors", async () => {
  mocks.rpc.mockResolvedValue({ error: { code: "42501" } });
  expect((await GET()).status).toBe(403);
  expect((await send(grant)).status).toBe(403);
  mocks.rpc.mockResolvedValue({
    error: {
      code: "22023",
      message: "CMS target user does not exist",
      details: "private",
    },
  });
  const rejected = await send(grant);
  expect(rejected.status).toBe(409);
  expect(await rejected.json()).toEqual({ reason: "unknown_account" });
  mocks.rpc.mockResolvedValue({ error: { message: "private" } });
  const uncertain = await send(grant);
  expect(uncertain.status).toBe(503);
  expect(await uncertain.json()).toBeNull();
});
it("redacts reports, preserves measured zero and distinguishes stale from missing", async () => {
  const observed = new Date(Date.now() - 360000).toISOString();
  mocks.rpc.mockResolvedValue({
    data: {
      projects: [],
      members: [],
      audit: [
        {
          project: "anya",
          action: "access_granted",
          user_id: user,
          created_at: observed,
        },
      ],
      reports: [
        {
          project: "anya",
          observed_at: observed,
          report: {
            status: "ok",
            queueDepth: 0,
            logs: "private",
            revision: "private",
            worker: "private",
          },
        },
      ],
    },
  });
  const response = await GET();
  expect(response.headers.get("cache-control")).toContain("no-store");
  const body = await response.json();
  expect(JSON.stringify(body)).not.toContain("private");
  expect(body.audit[0].action).toBe("Shared membership granted");
  expect(body.reports[0].queueDepth).toBe(0);
  expect(body.reports[0].leased).toBeUndefined();
  expect(reportStatus(body.reports[0], Date.now())).toBe("stale");
  expect(reportStatus(undefined, Date.now())).toBe("unknown");
});
