import { isMediaProject } from "@/lib/media/projects";
import { uuid } from "@/lib/operations";
import { getMediaOwner } from "@/lib/server/media-auth";
import {
  mediaError,
  mediaReply,
  sameMediaOrigin,
} from "@/lib/server/media-http";
import {
  ownerMediaServer,
  ownerMediaUsage,
  parseLegacyFilters,
  readLegacyInventory,
  readOwnerMedia,
} from "@/lib/server/owner-media";

type Context = { params: Promise<{ project: string; path: string[] }> };

async function handle(request: Request, context: Context) {
  if (request.method === "POST" && !sameMediaOrigin(request))
    return mediaError("Request origin is not allowed.", 403);

  try {
    if (!(await getMediaOwner()))
      return mediaError("Media owner access required.", 403);
    const { project, path } = await context.params;
    if (!isMediaProject(project)) return mediaError("Unknown project.", 404);

    if (request.method === "GET" && path.length === 1 && path[0] === "usage") {
      const report = await ownerMediaUsage(project);
      return report
        ? mediaReply(report)
        : mediaError("Usage is unavailable for this project.", 503);
    }
    if (
      request.method === "GET" &&
      path.length === 1 &&
      path[0] === "legacy-assets"
    ) {
      const query = parseLegacyFilters(new URL(request.url).searchParams);
      if (!query) return mediaError("Invalid legacy inventory filters.", 400);
      const data = readLegacyInventory(
        project,
        await readOwnerMedia(project, "/legacy-assets", query),
      );
      return data
        ? mediaReply(data)
        : mediaError("Legacy inventory is unavailable for this project.", 503);
    }

    const [collection, id, action] = path;
    const allowed =
      collection === "assets" &&
      ((request.method === "GET" && path.length === 1) ||
        (path.length === 3 &&
          uuid.test(id) &&
          ((request.method === "GET" && action === "preview") ||
            (request.method === "POST" && action === "retry"))));
    if (!allowed) return mediaError("Media operation not found.", 404);

    const server = ownerMediaServer(project);
    if (!server)
      return mediaError("Media credentials are missing or invalid.", 503);
    return await server.proxy(request, `/api/admin/media-owner/${project}`);
  } catch {
    return mediaError("Project media is temporarily unavailable.", 503);
  }
}

export { handle as GET, handle as POST };
