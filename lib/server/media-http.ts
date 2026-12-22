import "server-only";

export function mediaReply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export function mediaError(error: string, status: number) {
  return mediaReply({ error }, status);
}

export function sameMediaOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || request.headers.get("sec-fetch-site") === "cross-site")
    return false;
  return origin === new URL(request.url).origin;
}
