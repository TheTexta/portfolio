import { getMediaOwner } from "@/lib/server/media-auth";
import { mediaError, mediaReply } from "@/lib/server/media-http";
import { mediaStorage } from "@/lib/server/media-storage";

export async function GET() {
  try {
    if (!(await getMediaOwner()))
      return mediaError("Media owner access required.", 403);
    const report = await mediaStorage();
    if (report) return mediaReply(report);
  } catch {
    // Keep provider errors private.
  }
  return mediaError("Storage measurements are unavailable.", 503);
}
