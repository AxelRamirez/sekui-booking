import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteCabin, saveCabin } from "@/app/admin/actions/catalog";
import { SubmitButton } from "@/components/admin/buttons";
import { GalleryField, MediaField, MediaLibrary } from "@/components/admin/media";
import { Checkbox, Field, Flash, LocalizedField, PageHeader, Section, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { listMedia } from "@/lib/admin/media";
import { getCatalog } from "@/lib/catalog/queries";
import { locations } from "@/lib/content/locations";
import { tr } from "@/lib/i18n/localized";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Cabaña" };

/** Edits a cabin, or creates one when the id is "nueva". */
export default function CabinPage({ params, searchParams }: PageProps<"/admin/cabanas/[id]">) {
  return (
    <>
      <Link href={adminPath("/cabanas")} className="mb-4 inline-block text-sm text-muted underline underline-offset-4">
        ← Cabañas
      </Link>
      <Suspense fallback={<Skeleton rows={4} />}>
        <CabinEditor params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function CabinEditor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const { id } = await params;
  const [{ cabins }, library, query] = await Promise.all([getCatalog(), listMedia(), searchParams]);
  const cabin = id === "nueva" ? null : cabins.find((item) => item.id === id);
  if (cabin === undefined) notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={cabin ? tr(cabin.name, "es") : "Nueva cabaña"} />
      <Flash query={query} />
      <MediaLibrary items={library}>
        <form action={saveCabin} className="flex flex-col gap-6">
          <input type="hidden" name="id" value={cabin?.id ?? ""} />
          <input type="hidden" name="slug" value={cabin?.slug ?? ""} />
          <Section title="Información">
            <div className="grid gap-4">
              <LocalizedField label="Nombre" name="name" value={cabin?.name} required />
              <LocalizedField label="Descripción" name="description" value={cabin?.description} multiline rows={3} />
              <LocalizedField label="Características" name="features" value={cabin?.features} multiline rows={4} hint="Una por línea (cama, baño, WiFi…)." />
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Ubicación">
                  <select name="location" defaultValue={cabin?.location ?? "agua-verde"} className="field">
                    {locations.map((location) => (
                      <option key={location.slug} value={location.slug}>
                        {location.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Tipo de cama">
                  <select name="bedType" defaultValue={cabin?.bedType ?? "queen"} className="field">
                    <option value="queen">Queen</option>
                    <option value="king">King</option>
                    <option value="bunk">Literas</option>
                    <option value="twin">Individuales</option>
                  </select>
                </Field>
                <Field label="Capacidad (personas)">
                  <input type="number" name="capacity" min={1} required defaultValue={cabin?.capacity ?? 2} className="field" />
                </Field>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                <Checkbox name="hasBathroom" label="Tiene baño completo" defaultChecked={cabin?.hasBathroom ?? true} />
                <Checkbox name="isActive" label="Activa (se puede reservar en el sitio)" defaultChecked={cabin?.isActive ?? true} />
              </div>
            </div>
          </Section>

          <Section title="Tarifas por noche (MXN)" hint="Tarifa base de la cabaña. Las temporadas la ajustan por porcentaje y el calendario permite precios especiales por día.">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Domingo a jueves">
                <input name="rateWeekday" inputMode="numeric" required defaultValue={cabin?.rateWeekday ?? ""} className="field" />
              </Field>
              <Field label="Viernes y sábado">
                <input name="rateWeekend" inputMode="numeric" required defaultValue={cabin?.rateWeekend ?? ""} className="field" />
              </Field>
              <Field label="Orden en el sitio">
                <input type="number" name="sortOrder" defaultValue={cabin?.sortOrder ?? 0} className="field" />
              </Field>
            </div>
          </Section>

          <Section title="Fotos">
            <div className="grid gap-6">
              <MediaField name="image" label="Foto principal" defaultValue={cabin?.image ?? ""} />
              <GalleryField name="gallery" label="Más fotos" defaultValue={cabin?.gallery ?? []} />
            </div>
          </Section>

          <div>
            <SubmitButton className="btn btn-primary">{cabin ? "Guardar cabaña" : "Crear cabaña"}</SubmitButton>
          </div>
        </form>
      </MediaLibrary>

      {cabin && (
        <Section title="Eliminar cabaña" hint="Solo se puede eliminar una cabaña sin reservas. Si ya tiene, desactívala.">
          <form action={deleteCabin}>
            <input type="hidden" name="id" value={cabin.id} />
            <SubmitButton className="btn btn-outline btn-sm text-danger" confirm="¿Eliminar esta cabaña?">
              Eliminar cabaña
            </SubmitButton>
          </form>
        </Section>
      )}
    </div>
  );
}
