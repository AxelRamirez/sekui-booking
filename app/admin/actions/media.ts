"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { slugify, str } from "@/lib/admin/forms";
import { toMedia } from "@/lib/catalog/mappers";
import type { MediaItem } from "@/lib/catalog/types";
import { db, unwrap } from "@/lib/supabase/admin";
import { MEDIA_BUCKET, mediaUrl } from "@/lib/supabase/env";
import { adminPath } from "@/lib/admin/paths";

const MAX_BYTES = 50 * 1024 * 1024;

export type UploadTicket = { ok: true; path: string; token: string } | { ok: false; message: string };

/**
 * Step 1 of an upload: a one-time signed URL so the browser sends the file
 * straight to Supabase Storage (no size limit of Server Actions in the way).
 */
export async function createUploadTicket(input: { name: string; type: string; size: number }): Promise<UploadTicket> {
  await requireAdmin();
  const isImage = input.type.startsWith("image/");
  const isVideo = input.type.startsWith("video/");
  if (!isImage && !isVideo) return { ok: false, message: "Solo se aceptan imágenes y videos." };
  if (input.size > MAX_BYTES) return { ok: false, message: "El archivo pesa más de 50 MB." };

  const dot = input.name.lastIndexOf(".");
  const extension = dot > 0 ? input.name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  const base = slugify(dot > 0 ? input.name.slice(0, dot) : input.name) || "archivo";
  const path = `${isVideo ? "videos" : "fotos"}/${randomUUID().slice(0, 8)}-${base}${extension ? `.${extension}` : ""}`;

  const { data, error } = await db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { ok: false, message: error?.message ?? "No se pudo preparar la subida." };
  return { ok: true, path: data.path, token: data.token };
}

/** Step 2: adds the uploaded file to the media library. */
export async function registerMedia(input: { path: string; type: string; size: number }): Promise<MediaItem | null> {
  await requireAdmin();
  if (!/^(fotos|videos)\/[a-z0-9.-]+$/.test(input.path)) return null;
  const row = unwrap(
    await db()
      .from("media")
      .upsert(
        { path: input.path, url: mediaUrl(input.path), kind: input.type.startsWith("video/") ? "video" : "image", size_bytes: Math.round(input.size) },
        { onConflict: "path" },
      )
      .select("*")
      .single(),
    "register media",
  );
  return toMedia(row as Record<string, unknown>);
}

export async function deleteMedia(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  const row = unwrap<{ path: string } | null>(await db().from("media").select("path").eq("id", id).maybeSingle(), "media");
  if (row) {
    await db().storage.from(MEDIA_BUCKET).remove([row.path]);
    unwrap(await db().from("media").delete().eq("id", id), "delete media");
  }
  redirect(adminPath("/medios?ok=deleted"));
}
