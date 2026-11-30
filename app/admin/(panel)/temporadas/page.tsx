import type { Metadata } from "next";
import { Suspense } from "react";
import { saveSeason } from "@/app/admin/actions/catalog";
import { SubmitButton } from "@/components/admin/buttons";
import { Checkbox, Empty, Field, Flash, PageHeader, Section, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { getCatalog } from "@/lib/catalog/queries";
import type { Season } from "@/lib/catalog/types";

export const metadata: Metadata = { title: "Temporadas" };

export default function SeasonsPage({ searchParams }: PageProps<"/admin/temporadas">) {
  return (
    <>
      <PageHeader
        title="Temporadas"
        subtitle="Periodos que suben o bajan los precios por porcentaje y pueden exigir un mínimo de noches. En cabañas se aplican al instante; en tours, al generar o agregar salidas."
      />
      <Suspense fallback={<Skeleton rows={4} />}>
        <Seasons searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Seasons({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [{ seasons }, query] = await Promise.all([getCatalog(), searchParams]);

  return (
    <div className="flex flex-col gap-6">
      <Flash query={query} />
      <Section title="Nueva temporada">
        <SeasonForm season={null} />
      </Section>
      <Section title="Temporadas" hint="Si dos temporadas se traslapan, gana la que empieza más tarde.">
        {seasons.length === 0 ? (
          <Empty>Aún no hay temporadas: se cobran siempre las tarifas base.</Empty>
        ) : (
          <div className="flex flex-col divide-y divide-line">
            {seasons.map((season) => (
              <div key={season.id} className="py-4 first:pt-0 last:pb-0">
                <SeasonForm season={season} />
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function SeasonForm({ season }: { season: Season | null }) {
  return (
    <form action={saveSeason} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(5,minmax(0,1fr))]">
      <input type="hidden" name="id" value={season?.id ?? ""} />
      <Field label="Nombre">
        <input name="name" required defaultValue={season?.name ?? ""} placeholder="Semana Santa" className="field" />
      </Field>
      <Field label="Desde">
        <input type="date" name="startDate" required defaultValue={season?.startDate ?? ""} className="field" />
      </Field>
      <Field label="Hasta">
        <input type="date" name="endDate" required defaultValue={season?.endDate ?? ""} className="field" />
      </Field>
      <Field label="Ajuste de precio (%)">
        <input name="adjustmentPct" inputMode="decimal" defaultValue={season?.adjustmentPct ?? 0} placeholder="20 o -10" className="field" />
      </Field>
      <Field label="Mín. de noches">
        <input type="number" name="minNights" min={1} defaultValue={season?.minNights ?? 1} className="field" />
      </Field>
      <Field label="Aplica a">
        <select name="appliesTo" defaultValue={season?.appliesTo ?? "both"} className="field">
          <option value="both">Cabañas y tours</option>
          <option value="stay">Solo cabañas</option>
          <option value="tour">Solo tours</option>
        </select>
      </Field>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-6">
        <Checkbox name="isActive" label="Activa" defaultChecked={season?.isActive ?? true} />
        <SubmitButton className={season ? "btn btn-outline btn-sm border-line" : "btn btn-primary btn-sm"}>{season ? "Guardar" : "Agregar temporada"}</SubmitButton>
        {season && (
          <SubmitButton name="intent" value="delete" className="text-xs text-danger underline underline-offset-4" confirm="¿Eliminar esta temporada?">
            Eliminar
          </SubmitButton>
        )}
      </div>
    </form>
  );
}
