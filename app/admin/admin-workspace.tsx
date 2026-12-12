import type { ReactNode } from "react";
import { Workspace } from "@/lib/shared-cms/react";

export default function AdminWorkspace({
  navigation,
  account,
  children,
}: {
  navigation?: ReactNode;
  account?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Workspace
      title="Dexter Young"
      className="dy-admin"
      navigation={navigation}
      account={account}
    >
      {children}
    </Workspace>
  );
}
