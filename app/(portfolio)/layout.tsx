import type { ReactNode } from "react";

import PortfolioHeader from "@/app/components/ui/portfolio-header";

export default function PortfolioLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative min-h-dvh overflow-x-clip bg-canvas text-ink">
      <PortfolioHeader />
      {children}
    </main>
  );
}
