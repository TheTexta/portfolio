import { createHash, randomUUID } from "node:crypto";

import {
  CopyObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { PhotoGraphMediaObject } from "@/lib/photo-graph/admin-types";

import {
  isPhotoGraphR2StagingKey,
  isPhotoGraphR2PublishedKey,
  PHOTO_GRAPH_R2_MAX_UPLOAD_BYTES,
  PHOTO_GRAPH_R2_PUBLISHED_BUCKET,
  PHOTO_GRAPH_R2_STAGING_BUCKET,
  photoGraphR2Extension,
  photoGraphR2PublishedKey,
} from "@/lib/photo-graph/r2-paths";

const EXPECTED_R2_ENDPOINT =
  "https://9ccb474d564d74115b71265bb22b16ad.r2.cloudflarestorage.com";
const SIGNED_UPLOAD_SECONDS = 60 * 60;
const PUBLISHED_CACHE_CONTROL = "public, max-age=31536000, immutable";
const SHA256 = /^[a-f0-9]{64}$/;

type R2Environment = Record<string, string | undefined>;

export function photoGraphR2Configuration(env: R2Environment) {
  const endpoint = env.PHOTO_GRAPH_R2_S3_ENDPOINT?.trim();
  const accessKeyId = env.PHOTO_GRAPH_R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.PHOTO_GRAPH_R2_SECRET_ACCESS_KEY?.trim();

  if (endpoint !== EXPECTED_R2_ENDPOINT || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Photo Graph R2 credentials and the approved account endpoint are required.",
    );
  }

  return { endpoint, accessKeyId, secretAccessKey };
}

let cachedClient: S3Client | undefined;
let cachedMediaClient: S3Client | undefined;

function createR2Client(maxAttempts?: number) {
  const config = photoGraphR2Configuration(process.env);
  return new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    requestChecksumCalculation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    ...(maxAttempts === undefined ? {} : { maxAttempts }),
  });
}

function r2Client() {
  return (cachedClient ??= createR2Client());
}

function mediaR2Client() {
  // Do not let SDK retries mask an ambiguous reviewed DELETE outcome.
  return (cachedMediaClient ??= createR2Client(1));
}

function checkedUpload(input: {
  key: string;
  contentType: string;
  size: number;
  sha256: string;
}) {
  if (!isPhotoGraphR2StagingKey(input.key)) {
    throw new Error("Invalid Photo Graph R2 staging key.");
  }
  if (
    input.key.slice(input.key.lastIndexOf(".") + 1) !==
    photoGraphR2Extension(input.contentType)
  ) {
    throw new Error("Photo Graph R2 staging key and content type disagree.");
  }
  if (
    !Number.isSafeInteger(input.size) ||
    input.size < 1 ||
    input.size > PHOTO_GRAPH_R2_MAX_UPLOAD_BYTES ||
    !SHA256.test(input.sha256)
  ) {
    throw new Error("Invalid Photo Graph R2 upload size or checksum.");
  }
  return input;
}

export async function signPhotoGraphR2Upload(
  input: { key: string; contentType: string; size: number; sha256: string },
  client?: S3Client,
) {
  checkedUpload(input);
  const s3 = client ?? r2Client();
  const checksum = Buffer.from(input.sha256, "hex").toString("base64");
  const command = new PutObjectCommand({
    Bucket: PHOTO_GRAPH_R2_STAGING_BUCKET,
    Key: input.key,
    ContentType: input.contentType,
    ChecksumSHA256: checksum,
    Metadata: { sourcesha256: input.sha256, expectedsize: String(input.size) },
  });

  return {
    signedUrl: await getSignedUrl(s3, command, {
      expiresIn: SIGNED_UPLOAD_SECONDS,
      signableHeaders: new Set(["content-type"]),
      unhoistableHeaders: new Set([
        "x-amz-checksum-sha256",
        "x-amz-meta-sourcesha256",
        "x-amz-meta-expectedsize",
      ]),
    }),
    expiresInSeconds: SIGNED_UPLOAD_SECONDS,
    // R2 does not persist metadata hoisted into the presigned URL query.
    // Sign and send it as request headers so HEAD can verify the upload.
    headers: {
      "Content-Type": input.contentType,
      "x-amz-checksum-sha256": checksum,
      "x-amz-meta-sourcesha256": input.sha256,
      "x-amz-meta-expectedsize": String(input.size),
    },
  };
}

export async function photoGraphR2StagedObjectStatus(
  key: string,
  client?: S3Client,
) {
  if (!isPhotoGraphR2StagingKey(key))
    throw new Error("Invalid R2 staging key.");
  const s3 = client ?? r2Client();
  try {
    const head = await s3.send(
      new HeadObjectCommand({
        Bucket: PHOTO_GRAPH_R2_STAGING_BUCKET,
        Key: key,
      }),
    );
    return head;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "$metadata" in error &&
      (error.$metadata as { httpStatusCode?: number }).httpStatusCode === 404
    ) {
      return null;
    }
    throw error;
  }
}

function copySource(key: string) {
  return `${PHOTO_GRAPH_R2_STAGING_BUCKET}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

export async function publishPhotoGraphR2Upload(
  input: {
    source: string;
    nodeId: string;
    contentType: string;
    size: number;
    sha256: string;
  },
  client?: S3Client,
) {
  checkedUpload({
    key: input.source,
    contentType: input.contentType,
    size: input.size,
    sha256: input.sha256,
  });
  const s3 = client ?? r2Client();
  const destination = photoGraphR2PublishedKey(input.nodeId, input.source);
  const source = await photoGraphR2StagedObjectStatus(input.source, s3);
  if (
    !source ||
    source.ContentLength !== input.size ||
    source.ContentType !== input.contentType ||
    source.Metadata?.sourcesha256 !== input.sha256 ||
    source.Metadata?.expectedsize !== String(input.size) ||
    !source.ETag
  ) {
    throw new Error(
      "Staged Photo Graph image does not match its reserved metadata.",
    );
  }
  const sourceETag = source.ETag;

  async function publishedMatches() {
    try {
      const existing = await s3.send(
        new HeadObjectCommand({
          Bucket: PHOTO_GRAPH_R2_PUBLISHED_BUCKET,
          Key: destination,
        }),
      );
      return (
        existing.ContentLength === input.size &&
        existing.ContentType === input.contentType &&
        existing.Metadata?.sourcesha256 === input.sha256 &&
        existing.Metadata?.sourceetag === sourceETag.replace(/^"|"$/g, "")
      );
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "$metadata" in error &&
        (error.$metadata as { httpStatusCode?: number }).httpStatusCode === 404
      ) {
        return false;
      }
      throw error;
    }
  }

  if (await publishedMatches()) return destination;
  try {
    await s3.send(
      new CopyObjectCommand({
        Bucket: PHOTO_GRAPH_R2_PUBLISHED_BUCKET,
        Key: destination,
        CopySource: copySource(input.source),
        CopySourceIfMatch: sourceETag,
        IfNoneMatch: "*",
        ContentType: input.contentType,
        CacheControl: PUBLISHED_CACHE_CONTROL,
        MetadataDirective: "REPLACE",
        Metadata: {
          sourcesha256: input.sha256,
          sourceetag: sourceETag.replace(/^"|"$/g, ""),
        },
      }),
    );
  } catch (error) {
    if (!(await publishedMatches())) throw error;
  }
  if (!(await publishedMatches())) {
    throw new Error("Published Photo Graph image did not pass verification.");
  }
  return destination;
}

export async function removePhotoGraphR2StagedObject(
  key: string,
  client?: S3Client,
) {
  if (!isPhotoGraphR2StagingKey(key))
    throw new Error("Invalid R2 staging key.");
  await (client ?? r2Client()).send(
    new DeleteObjectCommand({
      Bucket: PHOTO_GRAPH_R2_STAGING_BUCKET,
      Key: key,
    }),
  );
}

export async function removePhotoGraphR2PublishedObject(
  key: string,
  client?: S3Client,
) {
  if (!isPhotoGraphR2PublishedKey(key))
    throw new Error("Invalid published R2 image key.");
  await (client ?? r2Client()).send(
    new DeleteObjectCommand({
      Bucket: PHOTO_GRAPH_R2_PUBLISHED_BUCKET,
      Key: key,
    }),
  );
}

function publishedObjectScope(key: string) {
  if (!isPhotoGraphR2PublishedKey(key))
    throw new Error("Invalid published R2 image key.");
  return createHash("sha256")
    .update(
      JSON.stringify([
        "photo-graph-media-v1",
        "r2",
        EXPECTED_R2_ENDPOINT,
        PHOTO_GRAPH_R2_PUBLISHED_BUCKET,
        key,
      ]),
    )
    .digest("hex");
}

/** Only a named object-not-found 404 proves absence; ambiguous HEADs fail closed. */
export async function inspectPhotoGraphR2PublishedObject(
  key: string,
  client?: S3Client,
): Promise<PhotoGraphMediaObject> {
  const scope = publishedObjectScope(key);
  let head;
  try {
    head = await (client ?? mediaR2Client()).send(
      new HeadObjectCommand({
        Bucket: PHOTO_GRAPH_R2_PUBLISHED_BUCKET,
        Key: key,
      }),
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "$metadata" in error &&
      (error.$metadata as { httpStatusCode?: number }).httpStatusCode === 404 &&
      "name" in error &&
      (error.name === "NotFound" || error.name === "NoSuchKey")
    ) {
      return {
        exists: false,
        fingerprint: `${scope}:${createHash("sha256")
          .update(JSON.stringify([scope, "absent"]))
          .digest("hex")}`,
      };
    }
    throw error;
  }
  if (
    typeof head.ETag !== "string" ||
    !/^"[\x21\x23-\x7e]+"$/.test(head.ETag) ||
    !(head.LastModified instanceof Date) ||
    !Number.isFinite(head.LastModified.getTime()) ||
    typeof head.ContentLength !== "number" ||
    !Number.isSafeInteger(head.ContentLength) ||
    head.ContentLength < 0
  ) {
    throw new Error(
      "Published R2 original identity is incomplete; file retained.",
    );
  }
  const etag = head.ETag;
  const lastModified = head.LastModified.toISOString();
  const size = head.ContentLength;
  const version = createHash("sha256")
    .update(JSON.stringify([scope, etag, lastModified, size]))
    .digest("hex");
  return {
    exists: true,
    etag,
    lastModified,
    size,
    fingerprint: `${scope}:${version}`,
  };
}

/** Media only: never fall back to the unconditional Photos removal helper. */
export async function removeReviewedPhotoGraphR2PublishedObject(
  key: string,
  fingerprint: string,
  {
    client,
    reconcileOnly = false,
  }: { client?: S3Client; reconcileOnly?: boolean } = {},
) {
  const scope = publishedObjectScope(key);
  // The separate scope digest binds absence reconciliation to the reviewed
  // provider/account, bucket and key, even when no object metadata remains.
  if (
    !/^[a-f0-9]{64}:[a-f0-9]{64}$/.test(fingerprint) ||
    !fingerprint.startsWith(`${scope}:`)
  ) {
    throw new Error("Reviewed R2 provider identity changed. Refresh Media.");
  }
  const s3 = client ?? mediaR2Client();
  const current = await inspectPhotoGraphR2PublishedObject(key, s3);
  if (!current.exists) return { alreadyAbsent: true };
  if (reconcileOnly || current.fingerprint !== fingerprint) {
    throw new Error(
      "Reviewed R2 original changed. Refresh Media; file retained.",
    );
  }
  try {
    await s3.send(
      new DeleteObjectCommand({
        Bucket: PHOTO_GRAPH_R2_PUBLISHED_BUCKET,
        Key: key,
        IfMatch: current.etag,
      }),
    );
  } catch {
    // A lost DELETE acknowledgement requires a fresh named object-not-found 404.
    // A precondition failure must never trigger an unconditional retry.
  }
  if ((await inspectPhotoGraphR2PublishedObject(key, s3)).exists) {
    throw new Error("R2 original absence was not verified. Refresh Media.");
  }
  return { alreadyAbsent: false };
}

/** Admin-only rollout probe. It never creates a graph row or published object. */
export async function diagnosePhotoGraphR2Access(client?: S3Client) {
  const s3 = client ?? r2Client();
  const body = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  );
  const checksum = createHash("sha256").update(body).digest();
  const key = `staging/${randomUUID()}.png`;
  let stage:
    "published read" | "staging write" | "staging read" | "staging cleanup" =
    "published read";
  let wrote = false;

  try {
    // Existing, verified published canary. The private staging object is synthetic.
    const published = await s3.send(
      new HeadObjectCommand({
        Bucket: PHOTO_GRAPH_R2_PUBLISHED_BUCKET,
        Key: "photography-images/83.jpg",
      }),
    );
    if (published.ContentLength !== 42709) {
      throw new Error("Published canary does not match expected size.");
    }

    stage = "staging write";
    await s3.send(
      new PutObjectCommand({
        Bucket: PHOTO_GRAPH_R2_STAGING_BUCKET,
        Key: key,
        Body: body,
        ContentType: "image/png",
        ChecksumSHA256: checksum.toString("base64"),
        Metadata: {
          sourcesha256: checksum.toString("hex"),
          expectedsize: String(body.length),
        },
      }),
    );
    wrote = true;
    stage = "staging read";
    const head = await photoGraphR2StagedObjectStatus(key, s3);
    if (
      head?.ContentLength !== body.length ||
      head.ContentType !== "image/png" ||
      head.Metadata?.sourcesha256 !== checksum.toString("hex") ||
      head.Metadata?.expectedsize !== String(body.length)
    ) {
      throw new Error("Private staging read-back failed.");
    }
    stage = "staging cleanup";
    await removePhotoGraphR2StagedObject(key, s3);
    wrote = false;
    return { ok: true as const };
  } catch (error) {
    const upstreamStatus =
      typeof error === "object" && error !== null && "$metadata" in error
        ? (error.$metadata as { httpStatusCode?: number }).httpStatusCode
        : undefined;
    let cleanupPending = wrote;
    if (wrote) {
      try {
        await removePhotoGraphR2StagedObject(key, s3);
        cleanupPending = false;
      } catch {
        // Keep the failure visible for an operator to inspect private staging.
      }
    }
    return {
      ok: false as const,
      stage,
      upstreamStatus: Number.isInteger(upstreamStatus) ? upstreamStatus : null,
      cleanupPending,
    };
  }
}
