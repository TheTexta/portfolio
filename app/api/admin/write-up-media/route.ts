import { getAdminUser } from "@/lib/server/admin-auth";
import {
  mediaError,
  mediaReply,
  sameMediaOrigin,
} from "@/lib/server/media-http";
import {
  portfolioMediaEnabled,
  portfolioMediaServer,
} from "@/lib/server/portfolio-media";
import { writeUpPlacement } from "@/lib/server/write-up-media";

export async function POST(request: Request) {
  if (!portfolioMediaEnabled()) return mediaError("Media is disabled.", 404);
  if (!sameMediaOrigin(request))
    return mediaError("Request origin is not allowed.", 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return mediaError("Provide a JSON placement request.", 415);

  try {
    if (!(await getAdminUser()))
      return mediaError("Portfolio access required.", 403);
    const input: unknown = await request.json().catch(() => null);
    if (
      !input ||
      typeof input !== "object" ||
      Array.isArray(input) ||
      Object.keys(input).length !== 2 ||
      !("reference" in input) ||
      typeof input.reference !== "string" ||
      !("action" in input) ||
      (input.action !== "publish" && input.action !== "unpublish")
    )
      return mediaError(
        "Provide a valid placement and publication action.",
        400,
      );

    const placement = writeUpPlacement(input.reference);
    if (!placement)
      return mediaError(
        "This placement is not declared in the portfolio.",
        404,
      );
    const server = portfolioMediaServer();
    if (!server) return mediaError("Portfolio media is not configured.", 503);

    const asset = await server.get(placement.assetId);
    if (
      asset.kind !== "video" ||
      asset.project !== "portfolio" ||
      asset.id !== placement.assetId
    )
      return mediaError(
        "This placement does not match a portfolio video.",
        409,
      );
    if (
      input.action === "publish" &&
      !["ready", "published"].includes(asset.status)
    )
      return mediaError(
        "Wait for processing to finish before publishing.",
        409,
      );

    const updated =
      input.action === "publish"
        ? await server.publish(placement.assetId, placement.reference)
        : await server.unpublish(placement.assetId, placement.reference);
    return mediaReply({
      published: updated.references?.includes(placement.reference) === true,
    });
  } catch {
    return mediaError(
      "Could not confirm the publication change. Refresh the media list before retrying.",
      503,
    );
  }
}
