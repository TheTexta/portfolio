import { imagePathForLegacyId } from "@/lib/photo-graph/config";
import type {
  PhotoGraphUploadRegistration,
  PhotoGraphUploadResponse,
} from "@/lib/photo-graph/admin-types";
import { isRecoverablePhotoGraphDatabaseError } from "@/lib/photo-graph/database-errors";
import {
  photoGraphMediaUrl,
  photoGraphStorageProvider,
} from "@/lib/photo-graph/media-url";
import {
  DEFAULT_SPARSE_EDGE_GENERATION_CONFIG,
  normalizeSparseEdgeGenerationConfig,
  type RankedPhotoGraphNeighbor,
} from "@/lib/photo-graph/sparse-edge-generation";
import {
  DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
  normalizePhotoGraphRuntimeControls,
} from "@/lib/photo-graph/graph-controls";
import type {
  GraphNode,
  PhotoGraphEdgeRow,
  PhotoGraphNeighborRow,
  PhotoGraphNodeRow,
  PhotoGraphEdgeGenerationConfig,
  PhotoGraphRuntimeControls,
  PhotoGraphSettingRow,
} from "@/lib/photo-graph/types";
import { getServiceRoleSupabase } from "@/lib/server/supabase";

const PAGE_SIZE = 1_000;
const DEFAULT_EDGE_GENERATION_SETTING_KEY = "default_edge_generation";
const DEFAULT_GRAPH_CONTROLS_SETTING_KEY = "default_graph_controls";

type PhotoGraphNodeInsert = Omit<PhotoGraphNodeRow, "created_at">;
type PhotoGraphEdgeInsert = Omit<PhotoGraphEdgeRow, "created_at">;
type PhotoGraphSettingInsert = PhotoGraphSettingRow;

function compareNodeIds(leftId: string, rightId: string) {
  const leftNumber = Number(leftId);
  const rightNumber = Number(rightId);

  if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
    return leftNumber - rightNumber;
  }

  return leftId.localeCompare(rightId);
}

function assertNoSupabaseError<T extends { message?: string }>(
  error: T | null,
  message: string,
) {
  if (!error) {
    return;
  }

  throw new Error(`${message}: ${error.message ?? "Unknown Supabase error"}`);
}

function isMissingTableError(
  error: { message?: string } | null,
  tableName: string,
) {
  return Boolean(error?.message?.includes(tableName));
}

function toNodeId(value: number | string) {
  return String(value);
}

function normalizeStoragePath(node: GraphNode) {
  if (node.storagePath) {
    return node.storagePath;
  }

  if (node.url) {
    return null;
  }

  return imagePathForLegacyId(node.id);
}

function normalizeExternalUrl(node: GraphNode, storagePath: string | null) {
  if (!node.url) {
    return null;
  }

  if (
    storagePath &&
    node.url ===
      photoGraphMediaUrl({
        storagePath,
        storageProvider: node.storageProvider,
      })
  ) {
    return null;
  }

  return node.url;
}

function toNodeRow(node: GraphNode): PhotoGraphNodeInsert {
  const dimensions = node.dimensions;
  const feature = node.feature;
  const storagePath = normalizeStoragePath(node);

  return {
    id: Number(node.id),
    scale: node.scale,
    colour: node.colour,
    storage_path: storagePath,
    ...(node.storageProvider === "r2"
      ? { storage_provider: "r2" as const }
      : {}),
    external_url: normalizeExternalUrl(node, storagePath),
    feature_rgb_r: feature?.rgb[0] ?? null,
    feature_rgb_g: feature?.rgb[1] ?? null,
    feature_rgb_b: feature?.rgb[2] ?? null,
    feature_lab_l: feature?.lab[0] ?? null,
    feature_lab_a: feature?.lab[1] ?? null,
    feature_lab_b: feature?.lab[2] ?? null,
    feature_hue: feature?.hue ?? null,
    feature_long_side: feature?.longSide ?? null,
    feature_color_v1: feature?.colorV1 ?? null,
    image_width: dimensions?.width ?? null,
    image_height: dimensions?.height ?? null,
    image_aspect_ratio: dimensions?.aspectRatio ?? null,
    updated_at: new Date().toISOString(),
  };
}

function resolveNodeUrl(row: PhotoGraphNodeRow) {
  return photoGraphMediaUrl({
    storagePath: row.storage_path,
    storageProvider: row.storage_provider,
    externalUrl: row.external_url,
  });
}

function mapNodeRow(row: PhotoGraphNodeRow): GraphNode {
  const provider = photoGraphStorageProvider(row.storage_provider);
  const hasFeature =
    row.feature_rgb_r !== null &&
    row.feature_rgb_g !== null &&
    row.feature_rgb_b !== null &&
    row.feature_lab_l !== null &&
    row.feature_lab_a !== null &&
    row.feature_lab_b !== null &&
    row.feature_hue !== null &&
    row.feature_long_side !== null;

  const hasDimensions =
    row.image_width !== null &&
    row.image_height !== null &&
    row.image_aspect_ratio !== null;
  const feature = hasFeature
    ? {
        rgb: [
          row.feature_rgb_r as number,
          row.feature_rgb_g as number,
          row.feature_rgb_b as number,
        ] as [number, number, number],
        lab: [
          row.feature_lab_l as number,
          row.feature_lab_a as number,
          row.feature_lab_b as number,
        ] as [number, number, number],
        hue: row.feature_hue as number,
        longSide: row.feature_long_side as number,
        colorV1: row.feature_color_v1 ?? undefined,
      }
    : undefined;
  const dimensions = hasDimensions
    ? {
        width: row.image_width as number,
        height: row.image_height as number,
        aspectRatio: row.image_aspect_ratio as number,
      }
    : undefined;

  return {
    id: toNodeId(row.id),
    scale: row.scale,
    colour: row.colour,
    correlations: {},
    storagePath: row.storage_path ?? undefined,
    ...(provider === "r2" ? { storageProvider: "r2" as const } : {}),
    url: resolveNodeUrl(row),
    feature,
    dimensions,
  };
}

function graphNodesToEdgeRows(nodes: GraphNode[]): PhotoGraphEdgeInsert[] {
  const edgeByKey = new Map<string, PhotoGraphEdgeInsert>();

  for (const node of nodes) {
    for (const [targetId, correlation] of Object.entries(node.correlations)) {
      if (!Number.isFinite(correlation) || correlation <= 0) {
        continue;
      }

      if (node.id === targetId) {
        continue;
      }

      const [leftId, rightId] =
        compareNodeIds(node.id, targetId) < 0
          ? [node.id, targetId]
          : [targetId, node.id];
      const key = `${leftId}:${rightId}`;
      const existing = edgeByKey.get(key);

      if (existing) {
        existing.correlation = Math.max(existing.correlation, correlation);
        continue;
      }

      edgeByKey.set(key, {
        left_node_id: Number(leftId),
        right_node_id: Number(rightId),
        correlation,
        updated_at: new Date().toISOString(),
      });
    }
  }

  return [...edgeByKey.values()].sort((left, right) => {
    if (left.left_node_id !== right.left_node_id) {
      return left.left_node_id - right.left_node_id;
    }

    return left.right_node_id - right.right_node_id;
  });
}

async function selectAllRows<T>(
  queryPage: (
    from: number,
    to: number,
  ) => Promise<{
    data: T[] | null;
    error: { message?: string } | null;
  }>,
) {
  const rows: T[] = [];
  let from = 0;

  for (;;) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await queryPage(from, to);
    assertNoSupabaseError(error, "Failed to read photo graph rows");

    const page = data ?? [];
    rows.push(...page);

    if (page.length < PAGE_SIZE) {
      return rows;
    }

    from += PAGE_SIZE;
  }
}

async function upsertNodeRows(rows: PhotoGraphNodeInsert[]) {
  if (!rows.length) {
    return;
  }

  const supabase = getServiceRoleSupabase();

  for (let from = 0; from < rows.length; from += PAGE_SIZE) {
    const batch = rows.slice(from, from + PAGE_SIZE);
    const { error } = await supabase
      .from("photo_graph_nodes")
      .upsert(batch, { onConflict: "id" });

    assertNoSupabaseError(error, "Failed to upsert photo graph nodes");
  }
}

async function insertEdgeRows(rows: PhotoGraphEdgeInsert[]) {
  if (!rows.length) {
    return;
  }

  const supabase = getServiceRoleSupabase();

  for (let from = 0; from < rows.length; from += PAGE_SIZE) {
    const batch = rows.slice(from, from + PAGE_SIZE);
    const { error } = await supabase
      .from("photo_graph_edges")
      .upsert(batch, { onConflict: "left_node_id,right_node_id" });

    assertNoSupabaseError(error, "Failed to upsert photo graph edges");
  }
}

async function upsertSettingRows(rows: PhotoGraphSettingInsert[]) {
  if (!rows.length) {
    return;
  }

  const supabase = getServiceRoleSupabase();
  const { error } = await supabase
    .from("photo_graph_settings")
    .upsert(rows, { onConflict: "key" });

  assertNoSupabaseError(error, "Failed to upsert photo graph settings");
}

async function loadPhotoGraphSettingValue<T>(
  key: string,
  normalizeValue: (value: unknown) => T,
  fallbackValue: T,
) {
  try {
    const supabase = getServiceRoleSupabase();
    const { data, error } = await supabase
      .from("photo_graph_settings")
      .select("value")
      .eq("key", key)
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error, "photo_graph_settings")) {
        return fallbackValue;
      }

      assertNoSupabaseError(error, "Failed to load photo graph setting");
    }

    return normalizeValue(data?.value);
  } catch (error) {
    if (isRecoverablePhotoGraphDatabaseError(error, ["photo_graph_settings"])) {
      return fallbackValue;
    }

    throw error;
  }
}

async function savePhotoGraphSettingValue(key: string, value: unknown) {
  await upsertSettingRows([
    {
      key,
      value,
      updated_at: new Date().toISOString(),
    },
  ]);
}

export async function loadPhotoGraphFromDatabase() {
  const supabase = getServiceRoleSupabase();
  const [nodeRows, edgeRows] = await Promise.all([
    selectAllRows<PhotoGraphNodeRow>(
      async (from, to) =>
        await supabase
          .from("photo_graph_nodes")
          .select("*")
          .order("id", { ascending: true })
          .range(from, to),
    ),
    selectAllRows<PhotoGraphEdgeRow>(
      async (from, to) =>
        await supabase
          .from("photo_graph_edges")
          .select("*")
          .order("left_node_id", { ascending: true })
          .order("right_node_id", { ascending: true })
          .range(from, to),
    ),
  ]);

  const nodes = nodeRows.map(mapNodeRow);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));

  for (const edge of edgeRows) {
    const leftId = toNodeId(edge.left_node_id);
    const rightId = toNodeId(edge.right_node_id);
    const left = nodeById.get(leftId);
    const right = nodeById.get(rightId);

    if (!left || !right) {
      continue;
    }

    left.correlations[rightId] = edge.correlation;
    right.correlations[leftId] = edge.correlation;
  }

  return nodes;
}

export async function upsertPhotoGraphNodes(nodes: GraphNode[]) {
  await upsertNodeRows(nodes.map(toNodeRow));
}

export async function loadPhotoGraphUploadRevision() {
  const { data, error } = await getServiceRoleSupabase().rpc(
    "photo_graph_upload_revision",
    {},
  );
  assertNoSupabaseError(
    error,
    "Upload recovery schema is unavailable; apply the Photo Graph schema",
  );
  if (typeof data !== "string") throw new Error("Invalid graph revision.");
  return data;
}

export async function beginPhotoGraphUpload(
  uploadId: string,
  adminId: string,
  uploads: PhotoGraphUploadRegistration[],
  idFloor: number,
) {
  const { data, error } = await getServiceRoleSupabase().rpc(
    "begin_photo_graph_upload",
    {
      upload_id: uploadId,
      admin_id: adminId,
      upload_payload: uploads,
      id_floor: idFloor,
    },
  );
  assertNoSupabaseError(error, "Failed to reserve recoverable upload");
  const reservation = data as {
    nodeIds: (string | number)[];
    result: PhotoGraphUploadResponse | null;
  };
  if (
    !Array.isArray(reservation?.nodeIds) ||
    reservation.nodeIds.length !== uploads.length
  ) {
    throw new Error("Invalid upload reservation.");
  }
  return {
    nodeIds: reservation.nodeIds.map(String),
    result: reservation.result,
  };
}

export async function commitPhotoGraphUpload(
  uploadId: string,
  revision: string,
  nodes: GraphNode[],
  sourceIds: string[],
  neighbors: RankedPhotoGraphNeighbor[],
  config: PhotoGraphEdgeGenerationConfig,
  result: Omit<PhotoGraphUploadResponse, "edgeCount">,
) {
  const sourceIdSet = new Set(sourceIds);
  const { data, error } = await getServiceRoleSupabase().rpc(
    "commit_photo_graph_upload",
    {
      upload_id: uploadId,
      expected_revision: revision,
      node_rows: nodes.map(toNodeRow),
      source_ids: sourceIds.map(Number),
      neighbor_rows: neighbors
        .filter((neighbor) => sourceIdSet.has(neighbor.sourceId))
        .map((neighbor) => ({
          source_node_id: Number(neighbor.sourceId),
          target_node_id: Number(neighbor.targetId),
          model: neighbor.model,
          feature_version: neighbor.feature_version,
          distance: neighbor.distance,
          correlation: neighbor.correlation,
          rank: neighbor.rank,
        })),
      generation_config: config,
      upload_result: result,
    },
  );
  assertNoSupabaseError(
    error,
    "Upload commit failed; retry registration with the same upload key",
  );
  const response = data as PhotoGraphUploadResponse;
  if (
    !response?.ok ||
    !Array.isArray(response.createdIds) ||
    !Number.isFinite(response.edgeCount)
  ) {
    throw new Error("Invalid upload commit response; retry registration.");
  }
  return response;
}

export async function reservePhotoGraphNodeIds(requestedCount: number) {
  if (
    !Number.isInteger(requestedCount) ||
    requestedCount < 1 ||
    requestedCount > 100
  ) {
    throw new Error(
      "Photo graph ID reservation count must be between 1 and 100.",
    );
  }
  const supabase = getServiceRoleSupabase();
  const { data, error } = await supabase.rpc("reserve_photo_graph_node_ids", {
    requested_count: requestedCount,
  });
  assertNoSupabaseError(error, "Failed to reserve photo graph node IDs");
  if (!Array.isArray(data) || data.length !== requestedCount) {
    throw new Error("Photo graph ID reservation returned an invalid result.");
  }
  return data.map((id) => String(id));
}

export async function loadPhotoGraphNeighbors(
  model: PhotoGraphEdgeGenerationConfig["model"],
  featureVersion = 1,
) {
  const supabase = getServiceRoleSupabase();
  const rows = await selectAllRows<PhotoGraphNeighborRow>(
    async (from, to) =>
      await supabase
        .from("photo_graph_neighbors")
        .select("*")
        .eq("model", model)
        .eq("feature_version", featureVersion)
        .order("source_node_id", { ascending: true })
        .order("rank", { ascending: true })
        .range(from, to),
  );

  return rows.map((row): RankedPhotoGraphNeighbor => ({
    sourceId: String(row.source_node_id),
    targetId: String(row.target_node_id),
    model: row.model,
    feature_version: row.feature_version,
    distance: row.distance,
    correlation: row.correlation,
    rank: row.rank,
  }));
}

export async function replacePhotoGraphNeighborSnapshot(
  sourceIds: string[],
  neighbors: RankedPhotoGraphNeighbor[],
  config: PhotoGraphEdgeGenerationConfig,
) {
  if (sourceIds.length === 0) {
    return 0;
  }
  const sourceIdSet = new Set(sourceIds);
  const rows = neighbors
    .filter((neighbor) => sourceIdSet.has(neighbor.sourceId))
    .map((neighbor) => ({
      source_node_id: Number(neighbor.sourceId),
      target_node_id: Number(neighbor.targetId),
      model: neighbor.model,
      feature_version: neighbor.feature_version,
      distance: neighbor.distance,
      correlation: neighbor.correlation,
      rank: neighbor.rank,
    }));
  const supabase = getServiceRoleSupabase();
  const { data, error } = await supabase.rpc(
    "replace_photo_graph_neighbor_snapshot",
    {
      source_ids: sourceIds.map(Number),
      neighbor_rows: rows,
      generation_config: config,
    },
  );
  assertNoSupabaseError(
    error,
    "Failed to replace photo graph neighbor snapshot",
  );
  if (typeof data !== "number" || !Number.isFinite(data)) {
    throw new Error(
      "Photo graph neighbor snapshot returned an invalid edge count.",
    );
  }
  return data;
}

export async function loadPhotoGraphEdgeGenerationConfig() {
  return loadPhotoGraphSettingValue(
    DEFAULT_EDGE_GENERATION_SETTING_KEY,
    normalizeSparseEdgeGenerationConfig,
    DEFAULT_SPARSE_EDGE_GENERATION_CONFIG,
  );
}

export async function savePhotoGraphEdgeGenerationConfig(
  config: PhotoGraphEdgeGenerationConfig,
) {
  await savePhotoGraphSettingValue(DEFAULT_EDGE_GENERATION_SETTING_KEY, config);
}

export async function loadPhotoGraphRuntimeControls() {
  return loadPhotoGraphSettingValue(
    DEFAULT_GRAPH_CONTROLS_SETTING_KEY,
    normalizePhotoGraphRuntimeControls,
    DEFAULT_PHOTO_GRAPH_RUNTIME_CONTROLS,
  );
}

export async function savePhotoGraphRuntimeControls(
  controls: PhotoGraphRuntimeControls,
) {
  await savePhotoGraphSettingValue(
    DEFAULT_GRAPH_CONTROLS_SETTING_KEY,
    controls,
  );
}

export async function replacePhotoGraphEdges(nodes: GraphNode[]) {
  const supabase = getServiceRoleSupabase();
  const { error } = await supabase
    .from("photo_graph_edges")
    .delete()
    .gte("left_node_id", 0);

  assertNoSupabaseError(error, "Failed to clear photo graph edges");
  await insertEdgeRows(graphNodesToEdgeRows(nodes));
}

export async function replacePhotoGraphGraph(nodes: GraphNode[]) {
  const supabase = getServiceRoleSupabase();

  const clearEdgesResult = await supabase
    .from("photo_graph_edges")
    .delete()
    .gte("left_node_id", 0);
  assertNoSupabaseError(
    clearEdgesResult.error,
    "Failed to clear photo graph edges",
  );

  const clearNodesResult = await supabase
    .from("photo_graph_nodes")
    .delete()
    .gte("id", 0);
  assertNoSupabaseError(
    clearNodesResult.error,
    "Failed to clear photo graph nodes",
  );

  await upsertNodeRows(nodes.map(toNodeRow));
  await insertEdgeRows(graphNodesToEdgeRows(nodes));
}

export async function deletePhotoGraphNodeRecord(nodeId: string) {
  const supabase = getServiceRoleSupabase();
  const parsedNodeId = Number(nodeId);
  const { error } = await supabase
    .from("photo_graph_nodes")
    .delete()
    .eq("id", parsedNodeId);

  assertNoSupabaseError(error, "Failed to delete photo graph node");
}

export async function queuePhotoGraphR2Deletion(nodeId: string) {
  const parsedNodeId = Number(nodeId);
  if (!Number.isSafeInteger(parsedNodeId) || parsedNodeId < 1) {
    throw new Error("Invalid Photo Graph node ID.");
  }
  const { data, error } = await getServiceRoleSupabase().rpc(
    "queue_photo_graph_r2_deletion",
    { p_node_id: parsedNodeId },
  );
  assertNoSupabaseError(error, "Failed to queue R2 Photo Graph deletion");
  const jobId = Number(data);
  if (!Number.isSafeInteger(jobId) || jobId < 1) {
    throw new Error("R2 cleanup job ID is missing.");
  }
  return jobId;
}

export async function listPendingPhotoGraphR2CleanupJobs(limit = 20) {
  const { data, error } = await getServiceRoleSupabase()
    .from("photo_graph_media_cleanup_jobs")
    .select("id, node_id, storage_provider, storage_path")
    .is("completed_at", null)
    .order("id", { ascending: true })
    .limit(limit);
  assertNoSupabaseError(error, "Failed to list Photo Graph R2 cleanup jobs");
  return data ?? [];
}

export async function loadPhotoGraphR2CleanupJob(id: number) {
  const { data, error } = await getServiceRoleSupabase()
    .from("photo_graph_media_cleanup_jobs")
    .select("id, node_id, storage_provider, storage_path, completed_at")
    .eq("id", id)
    .maybeSingle();
  assertNoSupabaseError(error, "Failed to load Photo Graph R2 cleanup job");
  if (!data) throw new Error("Photo Graph R2 cleanup job is missing.");
  return data;
}

export async function photoGraphR2PathIsReferenced(storagePath: string) {
  const { data, error } = await getServiceRoleSupabase()
    .from("photo_graph_nodes")
    .select("id")
    .eq("storage_provider", "r2")
    .eq("storage_path", storagePath)
    .limit(1);
  assertNoSupabaseError(
    error,
    "Failed to verify R2 Photo Graph object references",
  );
  if (data?.length) return true;
  // External-only catalogue rows can still point to the same published original
  // or transform. They are not cleanup targets, but their references must count.
  const external = await selectAllRows<{ external_url: string }>(
    async (from, to) =>
      await getServiceRoleSupabase()
        .from("photo_graph_nodes")
        .select("external_url")
        .not("external_url", "is", null)
        .order("id", { ascending: true })
        .range(from, to),
  );
  return external.some(({ external_url }) => {
    try {
      new URL(external_url);
      return decodeURIComponent(external_url).includes(storagePath);
    } catch {
      // Malformed references are uncertain, never evidence of non-use.
      return true;
    }
  });
}

/** Reserved node IDs are never reused; unfinished publication must keep its original. */
export async function photoGraphNodeHasActiveUpload(nodeId: number) {
  const { data, error } = await getServiceRoleSupabase()
    .from("photo_graph_uploads")
    .select("id")
    .is("result", null)
    .contains("node_ids", [nodeId])
    .limit(1);
  assertNoSupabaseError(error, "Failed to verify active Photo Graph uploads");
  return Boolean(data?.length);
}

export async function completePhotoGraphR2CleanupJob(id: number) {
  const { error } = await getServiceRoleSupabase()
    .from("photo_graph_media_cleanup_jobs")
    .update({ completed_at: new Date().toISOString() })
    .eq("id", id)
    .is("completed_at", null);
  assertNoSupabaseError(
    error,
    "Failed to mark Photo Graph R2 cleanup complete",
  );
}
