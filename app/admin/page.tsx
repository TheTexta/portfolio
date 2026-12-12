import { redirect } from "next/navigation";
import { getWorkspaceUser } from "@/lib/server/admin-auth";
import { isOperator } from "@/lib/server/operator";

import AdminLoginClient from "./login-client";
import PhotoGraphAdminClient from "./photo-graph-client";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { user, graph } = await getWorkspaceUser({ readOnly: true });

  if (graph) return <PhotoGraphAdminClient operator={isOperator(user)} />;
  if (isOperator(user)) redirect("/admin/operations");
  return <AdminLoginClient />;
}
