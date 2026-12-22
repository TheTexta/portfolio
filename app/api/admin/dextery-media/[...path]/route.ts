import { getAdminUser } from "@/lib/server/admin-auth";
import { mediaError, sameMediaOrigin } from "@/lib/server/media-http";
import {
  portfolioMediaEnabled,
  portfolioMediaServer,
} from "@/lib/server/portfolio-media";

const base = "/api/admin/dextery-media";

async function handle(request: Request) {
  if (!portfolioMediaEnabled()) return mediaError("Media is disabled.", 404);
  if (request.method === "POST" && !sameMediaOrigin(request))
    return mediaError("Request origin is not allowed.", 403);
  try {
    if (!(await getAdminUser()))
      return mediaError("Portfolio access required.", 403);
    const server = portfolioMediaServer();
    if (!server) return mediaError("Portfolio media is not configured.", 503);
    return await server.proxy(request, base);
  } catch {
    return mediaError("Portfolio media is temporarily unavailable.", 503);
  }
}

export { handle as GET, handle as POST };
