import { assertPhotoGraphR2ImageBasePath } from "@/lib/photo-graph/config";
import { isPhotoGraphR2PublishedKey } from "@/lib/photo-graph/r2-paths";
import {
  buildSupabaseStoragePublicUrl,
  buildSupabaseStorageRenderUrl,
} from "@/lib/supabase/config";

export type PhotoGraphStorageProvider = "supabase" | "r2";

export type PhotoGraphMediaReference = {
  storagePath?: string | null;
  storageProvider?: PhotoGraphStorageProvider | null;
  externalUrl?: string | null;
};

export type PhotoGraphMediaTransform = {
  width: number;
  quality: number;
  resize?: "cover";
};

const R2_ORIGINAL_ORIGIN = "https://media.dextery.dev/photo-graph/";
const R2_IMAGE_ORIGIN = "https://images.dextery.dev/photo-graph/";

/** Provider-less legacy rows and upload journals must continue to mean Supabase. */
export function photoGraphStorageProvider(
  value: unknown,
): PhotoGraphStorageProvider {
  if (value === null || value === undefined || value === "supabase") {
    return "supabase";
  }
  if (value === "r2") return "r2";
  throw new Error("Unsupported Photo Graph storage provider.");
}

export function photoGraphMediaUrl(
  reference: PhotoGraphMediaReference,
  transform?: PhotoGraphMediaTransform,
): string | undefined {
  const { storagePath, externalUrl } = reference;
  const provider = photoGraphStorageProvider(reference.storageProvider);

  if (!storagePath) {
    if (provider === "r2")
      throw new Error("R2 Photo Graph image is missing its key.");
    return externalUrl ?? undefined;
  }

  if (provider === "supabase") {
    return transform
      ? buildSupabaseStorageRenderUrl(storagePath, transform)
      : buildSupabaseStoragePublicUrl(storagePath);
  }

  assertPhotoGraphR2ImageBasePath();
  if (!isPhotoGraphR2PublishedKey(storagePath)) {
    throw new Error("Invalid published Photo Graph R2 image key.");
  }

  const encoded = storagePath.split("/").map(encodeURIComponent).join("/");
  const url = new URL(
    encoded,
    transform ? R2_IMAGE_ORIGIN : R2_ORIGINAL_ORIGIN,
  );
  if (transform) {
    url.searchParams.set("width", String(transform.width));
    url.searchParams.set("quality", String(transform.quality));
    url.searchParams.set("format", "auto");
    if (transform.resize) url.searchParams.set("resize", transform.resize);
  }
  return url.toString();
}
