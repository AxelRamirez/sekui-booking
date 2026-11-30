import type { Metadata } from "next";
import { Suspense } from "react";
import { saveAddon } from "@/app/admin/actions/catalog";
import { SubmitButton } from "@/components/admin/buttons";
import { Checkbox, Empty, Field, Flash, LocalizedField, PageHeader, Section, Skeleton } from "@/components/admin/ui";
import { Reorder } from "@/components/admin/Reorder";
import { requireAdmin } from "@/lib/admin/auth";
import { getCatalog } from "@/lib/catalog/queries";
import type { Addon } from "@/lib/catalog/types";

export const metadata: Metadata = { title: "Extras y actividades" };

export default function AddonsPage({ searchParams }: PageProps<"/admin/extras">) {
  return (
    <>
      <PageHeader
        title="Extras y actividades"
        subtitle="Lo que el huésped puede agregar al reservar: actividades (snorkel, senderismo, paddle board…), servicios o paquetes. Solo los activos aparecen en el sitio."
      />
      <Suspense fallback={<Skeleton rows={4} />}>
        <Addons searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Addons({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [{ addons }, query] = await Promise.all([getCatalog(), searchParams]);

  return (
    <div className="flex flex-col gap-6">
      <Flash query={query} />
      {addons.length === 0 && <Empty>Aún no hay extras.</Empty>}
      {addons.map((addon, index) => (
        <div key={addon.id} className={`card p-5 ${addon.isActive ? "" : "opacity-75"}`}>
          <div className="mb-4 flex items-center gap-2 text-xs text-muted">
            <Reorder table="addons" id={addon.id} position={index + 1} total={addons.length} />
            <span>Orden en el sitio</span>
          </div>
          <AddonForm addon={addon} />
        </div>
      ))}
      <Section title="Nuevo extra o actividad">
        <AddonForm addon={null} />
      </Section>
    </div>
  );
}

function AddonForm({ addon }: { addon: Addon | null }) {
  return (
    <form action={saveAddon} className="grid gap-4">
      <input type="hidden" name="id" value={addon?.id ?? ""} />
      <div className="grid gap-4 lg:grid-cols-2">
        <LocalizedField label="Nombre" name="name" value={addon?.name} required />
        <LocalizedField label="Descripción" name="description" value={addon?.description} />
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-3">
        <Field label="Precio (MXN)">
          <input name="price" inputMode="numeric" required defaultValue={addon?.price ?? ""} className="field" />
        </Field>
        <Field label="Se cobra">
          <select name="unit" defaultValue={addon?.unit ?? "person"} className="field">
            <option value="person">Por persona</option>
            <option value="booking">Por reserva</option>
            <option value="night">Por noche</option>
            <option value="person_night">Por persona, por noche</option>
          </select>
        </Field>
        <Field label="Se ofrece en">
          <select name="appliesTo" defaultValue={addon?.appliesTo ?? "stay"} className="field">
            <option value="stay">Estancias en cabañas</option>
            <option value="tour">Tours</option>
            <option value="both">Ambos</option>
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Checkbox name="isActive" label="Activo (visible al reservar)" defaultChecked={addon?.isActive ?? true} />
        <SubmitButton className={addon ? "btn btn-outline btn-sm border-line" : "btn btn-primary btn-sm"}>{addon ? "Guardar" : "Agregar"}</SubmitButton>
        {addon && (
          <SubmitButton name="intent" value="delete" className="text-xs text-danger underline underline-offset-4" confirm="¿Eliminar este extra?">
            Eliminar
          </SubmitButton>
        )}
      </div>
    </form>
  );
}
