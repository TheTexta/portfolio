import { notFound } from "next/navigation";
import { getWorkspaceUser } from "@/lib/server/admin-auth";
import { isMediaOwner } from "@/lib/server/media-auth";
import { isOperator } from "@/lib/server/operator";
import { portfolioMediaEnabled } from "@/lib/server/portfolio-media";
import { writeUpVideos } from "@/lib/server/write-up-media";
import Editor from "./editor";

export const dynamic = "force-dynamic";

export default async function WriteUpMediaPage() {
  if (!portfolioMediaEnabled()) notFound();
  const { user, graph } = await getWorkspaceUser({ readOnly: true });
  if (!graph) notFound();
  return (
    <Editor
      placements={writeUpVideos}
      navigation={{
        graph,
        operator: isOperator(user),
        owner: isMediaOwner(user),
        editor: true,
      }}
    />
  );
}
