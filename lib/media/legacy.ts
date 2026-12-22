import type { MediaKind } from "@/lib/dextery-media/dextery-media";

export type LegacyInventory = {
  items: {
    kind: MediaKind;
    filename: string;
    contentType: string | null;
    size: number | null;
    status: string;
    updatedAt: string | null;
  }[];
  total: number;
};
