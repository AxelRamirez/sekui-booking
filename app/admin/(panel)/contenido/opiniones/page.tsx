import type { Metadata } from "next";
import { Suspense } from "react";
import { saveReview } from "@/app/admin/actions/catalog";
import { SubmitButton } from "@/components/admin/buttons";
import { ContentTabs } from "@/components/admin/ContentTabs";
import { MediaField, MediaLibrary } from "@/components/admin/media";
import { Checkbox, Empty, Field, Flash, LocalizedField, PageHeader, Section, Skeleton } from "@/components/admin/ui";
import { Reorder } from "@/components/admin/Reorder";
import { requireAdmin } from "@/lib/admin/auth";
import { listMedia } from "@/lib/admin/media";
import { getCatalog } from "@/lib/catalog/queries";
import type { Review, Tour } from "@/lib/catalog/types";
import { tr } from "@/lib/i18n/localized";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Opiniones" };

export default function ReviewsPage({ searchParams }: PageProps<"/admin/contenido/opiniones">) {
  return (
    <>
      <PageHeader title="Contenido del sitio" subtitle="Opiniones de huéspedes en la página de inicio. Solo se muestran las publicadas; sin ninguna, la sección se oculta." />
      <ContentTabs current={adminPath("/contenido/opiniones")} />
      <Suspense fallback={<Skeleton rows={4} />}>
        <Reviews searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Reviews({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [{ reviews, tours }, library, query] = await Promise.all([getCatalog(), listMedia(), searchParams]);

  return (
    <MediaLibrary items={library}>
      <div className="flex flex-col gap-6">
        <Flash query={query} />
        {reviews.length === 0 && <Empty>Aún no hay opiniones.</Empty>}
        {reviews.map((review, index) => (
          <div key={review.id} className={`card p-5 ${review.isPublished ? "" : "opacity-75"}`}>
            <div className="mb-4 flex items-center gap-2 text-xs text-muted">
              <Reorder table="reviews" id={review.id} position={index + 1} total={reviews.length} />
              <span>Orden en el sitio</span>
            </div>
            <ReviewForm review={review} tours={tours} />
          </div>
        ))}
        <Section title="Nueva opinión">
          <ReviewForm review={null} tours={tours} />
        </Section>
      </div>
    </MediaLibrary>
  );
}

function ReviewForm({ review, tours }: { review: Review | null; tours: Tour[] }) {
  return (
    <form action={saveReview} className="grid gap-4">
      <input type="hidden" name="id" value={review?.id ?? ""} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label="Nombre">
          <input name="name" required defaultValue={review?.name ?? ""} className="field" />
        </Field>
        <LocalizedField label="De dónde es" name="origin" value={review?.origin} />
      </div>
      <LocalizedField label="Opinión" name="quote" value={review?.quote} multiline rows={3} />
      <div className="grid items-end gap-4 sm:grid-cols-2">
        <Field label="Calificación (1 a 5)">
          <input name="rating" inputMode="decimal" defaultValue={review?.rating ?? 5} className="field" />
        </Field>
        <Field label="Tour (opcional)">
          <select name="tourId" defaultValue={review?.tourId ?? ""} className="field">
            <option value="">Estancia en cabañas / ninguno</option>
            {tours.map((tour) => (
              <option key={tour.id} value={tour.id}>
                {tr(tour.name, "es")}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <MediaField name="photo" label="Foto del huésped" defaultValue={review?.photo ?? ""} />
      <div className="flex flex-wrap items-center gap-4">
        <Checkbox name="isPublished" label="Publicada" defaultChecked={review?.isPublished ?? true} />
        <SubmitButton className={review ? "btn btn-outline btn-sm border-line" : "btn btn-primary btn-sm"}>{review ? "Guardar" : "Agregar"}</SubmitButton>
        {review && (
          <SubmitButton name="intent" value="delete" className="text-xs text-danger underline underline-offset-4" confirm="¿Eliminar esta opinión?">
            Eliminar
          </SubmitButton>
        )}
      </div>
    </form>
  );
}
