import { NextResponse } from "next/server";

import { getAdminUser } from "@/lib/server/admin-auth";
import {
  inspectPhotoGraphR2CleanupJobs,
  processReviewedPhotoGraphR2CleanupJob,
} from "@/lib/server/photo-graph-r2-cleanup";
import { SITE_ORIGIN } from "@/lib/site-config";
import { isPhotoGraphR2PublishedKey } from "@/lib/photo-graph/r2-paths";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

function mediaDeleteEnabled() {
  return process.env.CMS_MEDIA_DELETE_ENABLED === "true";
}

export async function GET() {
  if (!(await getAdminUser())) {
    return reply({ error: "Unauthorized" }, 401);
  }
  try {
    return reply({
      ...(await inspectPhotoGraphR2CleanupJobs()),
      deleteEnabled: mediaDeleteEnabled(),
    });
  } catch {
    return reply(
      { error: "Media references could not be verified. Refresh to retry." },
      503,
    );
  }
}

export async function POST(request: Request) {
  const origin =
    process.env.NODE_ENV === "production"
      ? SITE_ORIGIN
      : new URL(request.url).origin;
  if (request.headers.get("origin") !== origin) return reply(null, 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply(null, 415);
  if (!(await getAdminUser())) return reply({ error: "Unauthorized" }, 401);
  if (!mediaDeleteEnabled()) {
    return reply(
      {
        error:
          "Media is inspection-only. Permanent file cleanup and cleanup reconciliation are disabled.",
      },
      403,
    );
  }
  const input = await request.json().catch(() => null);
  if (
    !input ||
    !Number.isSafeInteger(input.id) ||
    input.id < 1 ||
    !isPhotoGraphR2PublishedKey(input.storagePath) ||
    typeof input.fingerprint !== "string" ||
    !/^[a-f0-9]{64}:[a-f0-9]{64}$/.test(input.fingerprint) ||
    input.confirmation !== "PERMANENTLY DELETE UNUSED"
  ) {
    return reply(
      { error: "Review one unused original before confirming." },
      400,
    );
  }
  try {
    // Never trust the earlier inspection or a client-supplied usage label.
    const result = await processReviewedPhotoGraphR2CleanupJob(
      input.id,
      input.storagePath,
      input.fingerprint,
    );
    return reply({ ok: true, id: input.id, ...result });
  } catch {
    return reply(
      {
        error:
          "Cleanup was not confirmed. The file may be protected or cleanup may be incomplete. Refresh Media before another attempt.",
      },
      409,
    );
  }
}
