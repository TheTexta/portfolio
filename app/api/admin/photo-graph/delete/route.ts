import { NextRequest, NextResponse } from "next/server";

import { scaleFromLongSide } from "@/lib/photo-graph/correlation";
import {
  cloneGraphNodes,
  ensureProcessingFeatures,
  loadGraphWithFallback,
  writeRuntimeGraph,
} from "@/lib/photo-graph/graph-store";
import {
  deletePhotoGraphNodeRecord,
  queuePhotoGraphR2Deletion,
  upsertPhotoGraphNodes,
} from "@/lib/photo-graph/database";
import { getAdminUser } from "@/lib/server/admin-auth";
import { processPhotoGraphR2CleanupJob } from "@/lib/server/photo-graph-r2-cleanup";
import { getServiceRoleSupabase } from "@/lib/server/supabase";
import { getPhotoGraphStorageBucket } from "@/lib/supabase/config";

type DeletePhotoPayload = {
  nodeId?: string;
};

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!(await getAdminUser())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: DeletePhotoPayload;

  try {
    payload = (await request.json()) as DeletePhotoPayload;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const nodeId = String(payload.nodeId ?? "").trim();

  if (!nodeId) {
    return NextResponse.json({ error: "nodeId is required." }, { status: 400 });
  }

  const loaded = await loadGraphWithFallback();
  if (!loaded.databaseAvailable) {
    return NextResponse.json(
      {
        error:
          "Photo graph persistence is unavailable. Restore Supabase connectivity before deleting photos.",
      },
      { status: 503 },
    );
  }

  const nodes = cloneGraphNodes(loaded.nodes);

  const targetIndex = nodes.findIndex((node) => node.id === nodeId);

  if (targetIndex < 0) {
    return NextResponse.json({ error: "Node not found." }, { status: 404 });
  }

  const [deletedNode] = nodes.splice(targetIndex, 1);

  for (const node of nodes) {
    delete node.correlations[nodeId];
  }

  ensureProcessingFeatures(nodes);

  if (nodes.length > 0) {
    const maxLongSide = Math.max(
      ...nodes.map((node) => node.feature?.longSide ?? 1),
    );

    for (const node of nodes) {
      if (!node.feature) continue;
      node.scale = scaleFromLongSide(node.feature.longSide, maxLongSide);
    }
  }

  let cleanupJobId: number | undefined;
  if (loaded.source === "static") {
    await writeRuntimeGraph(nodes);
  } else {
    if (deletedNode.storageProvider === "r2") {
      cleanupJobId = await queuePhotoGraphR2Deletion(nodeId);
    } else {
      await deletePhotoGraphNodeRecord(nodeId);
    }
    await upsertPhotoGraphNodes(nodes);
  }

  let warning: string | undefined;
  if (cleanupJobId !== undefined) {
    try {
      await processPhotoGraphR2CleanupJob(cleanupJobId);
    } catch {
      warning =
        "Photo was removed from the graph, but its R2 object is queued for cleanup. Review R2 cleanup in Media; protected references keep the original.";
    }
  } else if (deletedNode.storagePath) {
    try {
      const supabase = getServiceRoleSupabase();
      await supabase.storage
        .from(getPhotoGraphStorageBucket())
        .remove([deletedNode.storagePath]);
    } catch {
      // Ignore storage deletion failures so metadata deletion still succeeds.
    }
  }

  return NextResponse.json({
    ok: true,
    deletedId: nodeId,
    nodeCount: nodes.length,
    source: loaded.source,
    warning,
  });
}
