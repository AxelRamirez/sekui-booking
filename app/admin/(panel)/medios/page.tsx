/* eslint-disable @next/next/no-img-element -- back-office thumbnails */
import type { Metadata } from "next";
import { Suspense } from "react";
import { deleteMedia } from "@/app/admin/actions/media";
import { CopyButton, SubmitButton } from "@/components/admin/buttons";
import { MediaUploader } from "@/components/admin/media";
import { Empty, Flash, PageHeader, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { listMedia } from "@/lib/admin/media";

export const metadata: Metadata = { title: "Fotos y videos" };

export default function MediaPage({ searchParams }: PageProps<"/admin/medios">) {
  return (
    <>
      <PageHeader
        title="Fotos y videos"
        subtitle="Biblioteca de archivos del sitio. Súbelos aquí y elígelos después en tours, cabañas, la portada y las secciones del sitio."
      />
      <Suspense fallback={<Skeleton rows={4} />}>
        <Media searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const size = (bytes: number | null) => (bytes === null ? "" : bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);

async function Media({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [items, query] = await Promise.all([listMedia(), searchParams]);

  return (
    <div className="flex flex-col gap-6">
      <Flash query={query} />
      <MediaUploader />
      {items.length === 0 ? (
        <Empty>La biblioteca está vacía.</Empty>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {items.map((item) => (
            <li key={item.id} className="card overflow-hidden">
              {item.kind === "video" ? (
                <video src={item.url} controls muted playsInline preload="metadata" className="aspect-square w-full bg-black object-cover" />
              ) : (
                <a href={item.url} target="_blank" rel="noreferrer">
                  <img src={item.url} alt={item.alt} loading="lazy" className="aspect-square w-full bg-sunken object-cover" />
                </a>
              )}
              <div className="flex flex-col gap-1.5 p-3 text-xs">
                <span className="truncate text-muted" title={item.path}>
                  {item.path.split("/").pop()}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">{size(item.sizeBytes)}</span>
                  <CopyButton text={item.url} label="Copiar URL" />
                </div>
                <form action={deleteMedia}>
                  <input type="hidden" name="id" value={item.id} />
                  <SubmitButton className="text-xs text-danger underline underline-offset-4" confirm="¿Eliminar este archivo? Dejará de verse donde se esté usando.">
                    Eliminar
                  </SubmitButton>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
