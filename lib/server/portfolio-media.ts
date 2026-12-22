import "server-only";

import { createMediaServer } from "@/lib/dextery-media/dextery-server";

export function portfolioMediaEnabled() {
  return process.env.DEXTERY_MEDIA_ENABLED === "true";
}

export function portfolioMediaServer() {
  if (!portfolioMediaEnabled()) return null;
  const origin = process.env.DEXTERY_MEDIA_ORIGIN;
  const token = process.env.DEXTERY_MEDIA_TOKEN;
  if (!origin || !token) return null;
  return createMediaServer({ origin, token });
}
