import { redirect } from "next/navigation";
import { getWorkspaceUser } from "@/lib/server/admin-auth";
import { isMediaOwner } from "@/lib/server/media-auth";
import { isOperator } from "@/lib/server/operator";
import { portfolioMediaEnabled } from "@/lib/server/portfolio-media";

import AdminLoginClient from "./login-client";
import PhotoGraphAdminClient from "./photo-graph-client";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { user, graph } = await getWorkspaceUser({ readOnly: true });

  const owner = isMediaOwner(user);
  if (graph)
    return (
      <PhotoGraphAdminClient
        operator={isOperator(user)}
        fleetMedia={owner}
        writeUpMedia={portfolioMediaEnabled()}
      />
    );
  if (owner) redirect("/admin/media");
  if (isOperator(user)) redirect("/admin/operations");
  return <AdminLoginClient />;
}
