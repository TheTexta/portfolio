import { notFound } from "next/navigation";
import { isOperator } from "@/lib/server/operator";
import { getWorkspaceUser } from "@/lib/server/admin-auth";
import Operations from "./workspace";

export const dynamic = "force-dynamic";

export default async function OperationsPage() {
  const { user, graph } = await getWorkspaceUser({ readOnly: true });
  if (!isOperator(user)) notFound();
  return <Operations graph={graph} />;
}
