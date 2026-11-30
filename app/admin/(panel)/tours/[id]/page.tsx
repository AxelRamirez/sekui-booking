import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteTour } from "@/app/admin/actions/catalog";
import { addDeparture, generateDepartures, saveDeparture } from "@/app/admin/actions/inventory";
import { SubmitButton } from "@/components/admin/buttons";
import { TourForm } from "@/components/admin/TourForm";
import { Checkbox, dayMonth, Empty, Field, Flash, PageHeader, Section, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { listMedia } from "@/lib/admin/media";
import { addDays, todayString } from "@/lib/booking/dates";
import { listDepartures } from "@/lib/booking/service";
import { getCatalog } from "@/lib/catalog/queries";
import type { Tour } from "@/lib/catalog/types";
import { tr } from "@/lib/i18n/localized";
import { adminPath, siteHref } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Tour" };

export default function TourPage({ params, searchParams }: PageProps<"/admin/tours/[id]">) {
  return (
    <>
      <Link href={adminPath("/tours")} className="mb-4 inline-block text-sm text-muted underline underline-offset-4">
        ← Tours
      </Link>
      <Suspense fallback={<Skeleton rows={5} />}>
        <TourEditor params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function TourEditor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const { id } = await params;
  const [{ tours }, library, query] = await Promise.all([getCatalog(), listMedia(), searchParams]);
  const tour = tours.find((item) => item.id === id);
  if (!tour) notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={tr(tour.name, "es")}>
        {tour.status === "published" && (
          <a href={siteHref(`/es/tours/${tour.slug}`)} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm border-line">
            Ver en el sitio ↗
          </a>
        )}
        <a href="#salidas" className="btn btn-outline btn-sm border-line">
          Ir a salidas ↓
        </a>
      </PageHeader>
      <Flash query={query} />
      <TourForm tour={tour} library={library} />
      <Departures tour={tour} />
      <Section title="Eliminar tour" hint="Solo se puede eliminar un tour sin reservas. Si ya tiene, archívalo.">
        <form action={deleteTour}>
          <input type="hidden" name="id" value={tour.id} />
          <SubmitButton className="btn btn-outline btn-sm text-danger" confirm="¿Eliminar este tour y todas sus salidas?">
            Eliminar tour
          </SubmitButton>
        </form>
      </Section>
    </div>
  );
}

async function Departures({ tour }: { tour: Tour }) {
  const today = todayString(new Date());
  const departures = await listDepartures({ tourId: tour.id, includeAll: true });

  return (
    <Section id="salidas" title="Salidas" hint="Cada salida tiene sus lugares y su precio. «Vendidos fuera» son lugares apartados por otros canales (WhatsApp, agencias).">
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <form action={addDeparture} className="flex flex-col gap-3 rounded-xl border border-line p-4">
          <input type="hidden" name="tourId" value={tour.id} />
          <p className="text-sm font-semibold">Agregar una salida</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Fecha">
              <input type="date" name="date" required min={today} className="field" />
            </Field>
            <Field label="Lugares">
              <input type="number" name="capacity" min={1} defaultValue={tour.maxGuests} className="field" />
            </Field>
            <Field label="Precio p/p">
              <input name="price" inputMode="numeric" defaultValue={tour.basePrice} className="field" />
            </Field>
          </div>
          <Checkbox name="isPeak" label="Temporada alta" />
          <div>
            <SubmitButton className="btn btn-outline btn-sm border-line">Agregar</SubmitButton>
          </div>
        </form>
        <form action={generateDepartures} className="flex flex-col gap-3 rounded-xl border border-line p-4">
          <input type="hidden" name="tourId" value={tour.id} />
          <p className="text-sm font-semibold">Generar salidas del calendario</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Desde">
              <input type="date" name="from" required defaultValue={addDays(today, 1)} className="field" />
            </Field>
            <Field label="Hasta">
              <input type="date" name="to" required defaultValue={addDays(today, 180)} className="field" />
            </Field>
          </div>
          <p className="text-xs text-muted">Crea las fechas que falten según los meses y días de salida del tour. Las temporadas activas ajustan el precio.</p>
          <div>
            <SubmitButton className="btn btn-outline btn-sm border-line">Generar</SubmitButton>
          </div>
        </form>
      </div>

      {departures.length === 0 ? (
        <Empty>Este tour no tiene salidas próximas.</Empty>
      ) : (
        <div className="flex flex-col divide-y divide-line">
          {departures.map(({ departure, spotsLeft, booked }) => {
            return (
              <form
                key={departure.id}
                action={saveDeparture}
                className={`grid grid-cols-2 items-end gap-3 py-3 sm:grid-cols-4 lg:grid-cols-[minmax(0,1.3fr)_repeat(4,minmax(0,1fr))_auto] ${departure.status === "cancelled" ? "opacity-60" : ""}`}
              >
                <input type="hidden" name="tourId" value={tour.id} />
                <input type="hidden" name="id" value={departure.id} />
                <div className="col-span-2 sm:col-span-4 lg:col-span-1">
                  <p className="font-semibold first-letter:uppercase">
                    {dayMonth(departure.startDate)} {departure.startDate.slice(0, 4)}
                  </p>
                  <p className="text-xs text-muted">
                    Reservados: {booked} · Disponibles: {spotsLeft}
                  </p>
                </div>
                <Field label="Lugares">
                  <input type="number" name="capacity" min={0} defaultValue={departure.capacity} className="field" />
                </Field>
                <Field label="Vendidos fuera">
                  <input type="number" name="blocked" min={0} defaultValue={departure.blockedSpots} className="field" />
                </Field>
                <Field label="Precio p/p">
                  <input name="price" inputMode="numeric" defaultValue={departure.pricePerPerson} className="field" />
                </Field>
                <Field label="Estado">
                  <select name="status" defaultValue={departure.status} className="field">
                    <option value="scheduled">Programada</option>
                    <option value="cancelled">Cancelada</option>
                  </select>
                </Field>
                <div className="col-span-2 flex items-center gap-3 sm:col-span-4 lg:col-span-1">
                  <Checkbox name="isPeak" label="Alta" defaultChecked={departure.isPeak} />
                  <SubmitButton className="btn btn-outline btn-sm border-line">Guardar</SubmitButton>
                  {booked === 0 && (
                    <SubmitButton name="intent" value="delete" className="text-xs text-danger underline underline-offset-4" confirm="¿Eliminar esta salida?">
                      Eliminar
                    </SubmitButton>
                  )}
                </div>
              </form>
            );
          })}
        </div>
      )}
    </Section>
  );
}
