import type { ReactNode } from "react";
import "katex/dist/katex.min.css";
import "@/app/write-ups/math.css";

export default function WriteUpsLayout({ children }: { children: ReactNode }) {
  return children;
}
