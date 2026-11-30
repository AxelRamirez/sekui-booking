"use client";

/* eslint-disable @next/next/no-img-element -- back-office thumbnails come from any host and don't need optimization */

import { useRouter } from "next/navigation";
import { createContext, useContext, useRef, useState } from "react";
import { createUploadTicket, registerMedia } from "@/app/admin/actions/media";
import type { MediaItem } from "@/lib/catalog/types";
import { createStorageClient } from "@/lib/supabase/browser";
import { MEDIA_BUCKET } from "@/lib/supabase/env";

const MAX_IMAGE_EDGE = 2400;

/** Phone photos are far larger than the site needs: shrink them before uploading. */
async function downscale(file: File): Promise<File> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size < 600 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 2 * 1024 * 1024) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export async function uploadMedia(original: File): Promise<MediaItem> {
  const file = await downscale(original);
  const ticket = await createUploadTicket({ name: file.name, type: file.type, size: file.size });
  if (!ticket.ok) throw new Error(ticket.message);
  const { error } = await createStorageClient().storage.from(MEDIA_BUCKET).uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
  if (error) throw new Error(error.message);
  const item = await registerMedia({ path: ticket.path, type: file.type, size: file.size });
  if (!item) throw new Error("No se pudo registrar el archivo.");
  return item;
}

// ─── Library shared by every picker on a page ───────────────────────────────

const LibraryContext = createContext<{ items: MediaItem[]; add: (item: MediaItem) => void }>({ items: [], add: () => undefined });

export function MediaLibrary({ items, children }: { items: MediaItem[]; children: React.ReactNode }) {
  const [library, setLibrary] = useState(items);
  return <LibraryContext value={{ items: library, add: (item) => setLibrary((current) => [item, ...current]) }}>{children}</LibraryContext>;
}

function Thumb({ url, kind, className = "" }: { url: string; kind: "image" | "video"; className?: string }) {
  if (!url) return <div className={`bg-sunken ${className}`} />;
  return kind === "video" ? (
    <video src={url} muted playsInline preload="metadata" className={`bg-black object-cover ${className}`} />
  ) : (
    <img src={url} alt="" loading="lazy" className={`bg-sunken object-cover ${className}`} />
  );
}

const isVideoUrl = (url: string) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url);

/** Buttons to pick from the library or upload a new file; calls `onPick` with the public URL. */
function Chooser({ kind, onPick }: { kind: "image" | "video"; onPick: (url: string) => void }) {
  const { items, add } = useContext(LibraryContext);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const choices = items.filter((item) => item.kind === kind);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        const item = await uploadMedia(file);
        add(item);
        onPick(item.url);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo subir el archivo.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="btn btn-outline btn-sm border-line">
          {busy ? "Subiendo…" : kind === "video" ? "Subir video" : "Subir foto"}
        </button>
        <button type="button" onClick={() => setOpen((value) => !value)} className="btn btn-ghost btn-sm">
          {open ? "Cerrar biblioteca" : "Elegir de la biblioteca"}
        </button>
        <input ref={input} type="file" accept={`${kind}/*`} multiple={false} hidden onChange={(event) => onFiles(event.target.files)} />
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
      {open && (
        <div className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto rounded-xl border border-line p-2 sm:grid-cols-6">
          {choices.length === 0 && <p className="col-span-full p-3 text-xs text-muted">La biblioteca está vacía. Sube el primer archivo.</p>}
          {choices.map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.path}
              onClick={() => {
                onPick(item.url);
                setOpen(false);
              }}
              className="overflow-hidden rounded-lg ring-accent hover:ring-2"
            >
              <Thumb url={item.url} kind={item.kind} className="aspect-square w-full" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** One photo or video: preview, URL field (submitted as `name`), upload and library. */
export function MediaField({ name, label, defaultValue = "", kind = "image", hint }: { name: string; label: string; defaultValue?: string; kind?: "image" | "video"; hint?: string }) {
  const [url, setUrl] = useState(defaultValue);
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex gap-3">
        <Thumb url={url} kind={kind === "video" || isVideoUrl(url) ? "video" : "image"} className="size-20 shrink-0 rounded-xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <input name={name} value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://…" className="field text-xs" />
          <Chooser kind={kind} onPick={setUrl} />
        </div>
      </div>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </div>
  );
}

/** An ordered list of photos, submitted as repeated `name` fields. */
export function GalleryField({ name, label, defaultValue = [] }: { name: string; label: string; defaultValue?: string[] }) {
  const [urls, setUrls] = useState(defaultValue);
  const move = (index: number, delta: number) =>
    setUrls((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  return (
    <div>
      <span className="label">{label}</span>
      <div className="mb-3 flex flex-wrap gap-3">
        {urls.length === 0 && <p className="text-xs text-muted">Sin fotos todavía.</p>}
        {urls.map((url, index) => (
          <div key={`${url}-${index}`} className="flex flex-col items-center gap-1">
            <input type="hidden" name={name} value={url} />
            <Thumb url={url} kind="image" className="size-24 rounded-xl" />
            <div className="flex gap-2 text-xs text-muted">
              <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Mover antes">
                ←
              </button>
              <button type="button" onClick={() => setUrls((current) => current.filter((_, i) => i !== index))} className="text-danger">
                Quitar
              </button>
              <button type="button" onClick={() => move(index, 1)} disabled={index === urls.length - 1} aria-label="Mover después">
                →
              </button>
            </div>
          </div>
        ))}
      </div>
      <Chooser kind="image" onPick={(url) => setUrls((current) => (current.includes(url) ? current : [...current, url]))} />
    </div>
  );
}

/** Drop zone of the media page: uploads several files and refreshes the list. */
export function MediaUploader() {
  const router = useRouter();
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    let done = 0;
    try {
      for (const file of Array.from(files)) {
        setProgress(`Subiendo ${done + 1} de ${files.length}: ${file.name}`);
        await uploadMedia(file);
        done += 1;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo subir el archivo.");
    } finally {
      setProgress(null);
      router.refresh();
    }
  }

  return (
    <label className="flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-line p-8 text-center hover:border-accent">
      <span className="font-semibold">{progress ?? "Subir fotos o videos"}</span>
      <span className="text-xs text-muted">
        JPG, PNG, WebP o MP4 · máximo 50 MB por archivo. Las fotos grandes se reducen automáticamente a {MAX_IMAGE_EDGE}px.
      </span>
      <input type="file" accept="image/*,video/*" multiple hidden disabled={progress !== null} onChange={(event) => onFiles(event.target.files)} />
      {error && <span className="text-sm text-danger">{error}</span>}
    </label>
  );
}
