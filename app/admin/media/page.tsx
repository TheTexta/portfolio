import { notFound } from "next/navigation";
import { getWorkspaceUser } from "@/lib/server/admin-auth";
import { isMediaOwner } from "@/lib/server/media-auth";
import { isOperator } from "@/lib/server/operator";
import { portfolioMediaEnabled } from "@/lib/server/portfolio-media";
import OwnerDashboard from "./owner-dashboard";

export const dynamic = "force-dynamic";

export default async function FleetMediaPage() {
  const { user, graph } = await getWorkspaceUser({ readOnly: true });
  if (!isMediaOwner(user)) notFound();
  return (
    <OwnerDashboard
      navigation={{
        graph,
        operator: isOperator(user),
        owner: true,
        editor: graph && portfolioMediaEnabled(),
      }}
    />
  );
}
