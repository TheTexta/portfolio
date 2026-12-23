import type { ReactNode } from "react";

import { MobileContactRows } from "@/app/components/home-page-content";
import { AnimatedFooterTicks } from "@/app/components/ui/animated-horizontal-rule";
import PortfolioHeader from "@/app/components/ui/portfolio-header";
import { SITE_PROFILE } from "@/lib/site-config";
import styles from "./portfolio-edges.module.css";

export default function PortfolioLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <main
        className={`${styles.page} relative min-h-dvh overflow-x-clip bg-canvas text-ink`}
      >
        <PortfolioHeader contact={<MobileContactRows />} />
        {children}
      </main>
      <footer className="pointer-events-none h-8 text-[0.6875rem] leading-none font-semibold text-ink uppercase select-none">
        <div
          className={`${styles.footerBar} flex h-8 items-center justify-center bg-canvas`}
        >
          <AnimatedFooterTicks />
          <span className="[text-box:trim-both_cap_alphabetic]">
            © {SITE_PROFILE.name}
          </span>
        </div>
      </footer>
    </>
  );
}
