import { mediaError, mediaReply } from "@/lib/server/media-http";
import { readPublishedWriteUpVideo } from "@/lib/server/write-up-media";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ reference: string }> },
) {
  const { reference } = await params;
  const video = await readPublishedWriteUpVideo(reference);
  return video ? mediaReply(video) : mediaError("Video is unavailable.", 404);
}
