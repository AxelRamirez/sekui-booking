import "server-only";
import { toMedia } from "@/lib/catalog/mappers";
import type { MediaItem } from "@/lib/catalog/types";
import { db, unwrap } from "@/lib/supabase/admin";

/** Uploaded photos and videos, newest first. */
export async function listMedia(limit = 300): Promise<MediaItem[]> {
  const rows = unwrap<Record<string, unknown>[]>(await db().from("media").select("*").order("created_at", { ascending: false }).limit(limit), "media");
  return rows.map(toMedia);
}
