import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteTour } from "@/app/admin/actions/catalog";
import { addDeparture, clearDepartures, generateDepartures, saveDeparture } from "@/app/admin/actions/inventory";
import { DayButton, SubmitButton } from "@/components/admin/buttons";
import { TourForm } from "@/components/admin/TourForm";
import { Checkbox, Empty, Field, Flash, PageHeader, Section, shortDate, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { listMedia } from "@/lib/admin/media";
import type { DepartureAvailability } from "@/lib/booking/availability";
import { addDays, addMonths, eachNight, monthRange, todayString, weekday } from "@/lib/booking/dates";
import { listDepartures } from "@/lib/booking/service";
import { getCatalog } from "@/lib/catalog/queries";
import type { Tour } from "@/lib/catalog/types";
import { formatDate, formatMonth } from "@/lib/i18n/format";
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
      <Departures tour={tour} month={typeof query.sm === "string" && /^\d{4}-\d{2}$/.test(query.sm) ? query.sm : null} />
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

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
/** Calendar columns, Monday first. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const CALENDAR_MONTHS = 3;
/** "vie 4 dic" */
const compactDay = (date: string) => `${formatDate(date, "es", { weekday: "short" })} ${formatDate(date, "es", { day: "numeric", month: "short" })}`;

async function Departures({ tour, month }: { tour: Tour; month: string | null }) {
  const today = todayString(new Date());
  // With the month almost over there is nothing left to schedule in it: start at the next one.
  const first = month ?? addDays(today, 7).slice(0, 7);
  const departures = await listDepartures({ tourId: tour.id, includeAll: true });
  const months = Array.from({ length: CALENDAR_MONTHS }, (_, i) => addMonths(first, i));
  const base = adminPath(`/tours/${tour.id}`);
  const hidden = (
    <>
      <input type="hidden" name="tourId" value={tour.id} />
      <input type="hidden" name="sm" value={first} />
    </>
  );
  // The list below follows the calendar: only the months on screen.
  const byMonth = new Map<string, DepartureAvailability[]>(months.map((key) => [key, []]));
  for (const item of departures) byMonth.get(item.departure.startDate.slice(0, 7))?.push(item);
  const shown = [...byMonth.values()].reduce((sum, items) => sum + items.length, 0);

  return (
    <Section id="salidas" title="Salidas" hint="Las fechas en que sale este tour. Cada salida tiene sus propios lugares y su precio por persona.">
      {/* 1. Calendar: click a day to schedule */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          <span className="font-semibold">Haz clic en un día libre para programar una salida.</span>{" "}
          <span className="text-muted">Se crea con {tour.maxGuests} lugares y el precio base; abajo puedes ajustar cada una.</span>
        </p>
        <div className="flex items-center gap-2 text-sm">
          <Link href={`${base}?sm=${addMonths(first, -CALENDAR_MONTHS)}#salidas`} className="btn btn-outline btn-sm border-line" aria-label="Meses anteriores">
            ←
          </Link>
          <Link href={`${base}#salidas`} className="text-muted underline underline-offset-4">
            Hoy
          </Link>
          <Link href={`${base}?sm=${addMonths(first, CALENDAR_MONTHS)}#salidas`} className="btn btn-outline btn-sm border-line" aria-label="Meses siguientes">
            →
          </Link>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {months.map((key) => {
          const { start, end } = monthRange(key);
          const days = eachNight(start, addDays(end, 1));
          const offset = WEEK.indexOf(weekday(start));
          return (
            <form key={key} action={addDeparture} className="rounded-xl border border-line p-3">
              {hidden}
              <p className="mb-2 text-center text-sm font-semibold first-letter:uppercase">{formatMonth(key, "es")}</p>
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
                {WEEK.map((day) => (
                  <span key={day}>{WEEKDAYS[day].slice(0, 2)}</span>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-7 gap-1">
                {Array.from({ length: offset }, (_, i) => (
                  <span key={`blank-${i}`} />
                ))}
                {days.map((day) => {
                  const number = Number(day.slice(8));
                  const item = departures.find(({ departure }) => departure.startDate === day);
                  const during = departures.some(({ departure }) => departure.status === "scheduled" && departure.startDate < day && departure.endDate >= day);
                  if (item) {
                    const { departure, booked, spotsLeft } = item;
                    const cancelled = departure.status === "cancelled";
                    const tone = cancelled ? "bg-sunken text-muted line-through" : spotsLeft === 0 ? "bg-warning text-white" : "bg-accent text-accent-fg";
                    return (
                      <a
                        key={day}
                        href={`#salida-${departure.id}`}
                        title={`${cancelled ? "Salida cancelada" : "Salida"} · ${booked + departure.blockedSpots} de ${departure.capacity} lugares ocupados`}
                        className={`flex aspect-square flex-col items-center justify-center rounded-lg text-sm font-semibold ${tone}`}
                      >
                        {number}
                        <span className="text-[10px] leading-none font-normal">
                          {booked + departure.blockedSpots}/{departure.capacity}
                        </span>
                      </a>
                    );
                  }
                  if (day <= today) {
                    return (
                      <span key={day} className="flex aspect-square items-center justify-center text-sm text-muted/50">
                        {number}
                      </span>
                    );
                  }
                  return (
                    <span key={day} className={`aspect-square rounded-lg ${during ? "bg-accent/15" : ""}`}>
                      <DayButton date={day} day={number} confirm={`¿Programar una salida el ${shortDate(day)}?`} />
                    </span>
                  );
                })}
              </div>
            </form>
          );
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-accent" /> Salida (ocupados / lugares)
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-accent/15" /> Días que dura el tour
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-warning" /> Llena
        </li>
      </ul>

      {/* 2. Bulk tools */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <form action={generateDepartures} className="flex flex-col gap-3 rounded-xl border border-line p-4">
          {hidden}
          <div>
            <p className="font-semibold">Programar salidas que se repiten</p>
            <p className="text-xs text-muted">Crea una salida cada semana, en los días que marques, dentro del periodo. Las fechas que ya tienen salida no se tocan.</p>
          </div>
          <div>
            <p className="label">Sale los días</p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {WEEK.map((day) => (
                <Checkbox key={day} name="weekdays" value={String(day)} label={WEEKDAYS[day]} defaultChecked={tour.departureWeekdays.includes(day)} />
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Desde">
              <input type="date" name="from" required defaultValue={addDays(today, 1)} className="field" />
            </Field>
            <Field label="Hasta">
              <input type="date" name="to" required defaultValue={addDays(today, 180)} className="field" />
            </Field>
            <Field label="Lugares por salida">
              <input type="number" name="capacity" min={1} defaultValue={tour.maxGuests} className="field" />
            </Field>
            <Field label="Precio por persona (MXN)" hint="Las temporadas activas lo ajustan.">
              <input name="price" inputMode="numeric" defaultValue={tour.basePrice} className="field" />
            </Field>
          </div>
          <div>
            <SubmitButton>Programar salidas</SubmitButton>
          </div>
        </form>

        <form action={clearDepartures} className="flex flex-col gap-3 rounded-xl border border-line p-4">
          {hidden}
          <div>
            <p className="font-semibold">Quitar salidas de un periodo</p>
            <p className="text-xs text-muted">Elimina las salidas del periodo que no tienen reservas. Las que ya tienen reservas se conservan: esas se cancelan una por una.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Desde">
              <input type="date" name="from" required className="field" />
            </Field>
            <Field label="Hasta">
              <input type="date" name="to" required className="field" />
            </Field>
          </div>
          <div>
            <SubmitButton className="btn btn-outline btn-sm text-danger" confirm="¿Eliminar las salidas sin reservas de ese periodo?">
              Quitar salidas
            </SubmitButton>
          </div>
        </form>
      </div>

      {/* 3. Every upcoming departure, editable */}
      <h3 className="heading mt-8 mb-1 text-lg">Salidas de estos meses ({shown})</h3>
      <p className="mb-3 text-xs text-muted">
        «Vendidos fuera» son lugares apartados por otros canales (WhatsApp, agencias): se descuentan de los disponibles. El tour tiene {departures.length} salida(s)
        próximas en total; usa las flechas del calendario para ver otros meses.
      </p>
      {shown === 0 ? (
        <Empty>No hay salidas en estos meses.</Empty>
      ) : (
        [...byMonth.entries()].filter(([, items]) => items.length > 0).map(([key, items]) => (
          <div key={key} className="mb-4">
            <p className="sticky top-0 z-10 border-b border-line bg-surface py-2 text-sm font-semibold first-letter:uppercase">
              {formatMonth(key, "es")} <span className="font-normal text-muted">· {items.length} salida(s)</span>
            </p>
            <div className="flex flex-col divide-y divide-line">
              {items.map(({ departure, spotsLeft, booked }) => (
                <form
                  key={departure.id}
                  id={`salida-${departure.id}`}
                  action={saveDeparture}
                  className={`grid scroll-mt-16 grid-cols-2 items-end gap-3 rounded-lg px-1 py-3 target:bg-accent/10 sm:grid-cols-4 lg:grid-cols-[minmax(0,1.3fr)_repeat(4,minmax(0,1fr))_auto] ${departure.status === "cancelled" ? "opacity-60" : ""}`}
                >
                  {hidden}
                  <input type="hidden" name="id" value={departure.id} />
                  <div className="col-span-2 sm:col-span-4 lg:col-span-1">
                    <p className="font-semibold whitespace-nowrap first-letter:uppercase">
                      {compactDay(departure.startDate)}
                      {departure.endDate > departure.startDate && <span className="font-normal text-muted"> → {compactDay(departure.endDate)}</span>}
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
                    <Checkbox name="isPeak" label="Temp. alta" defaultChecked={departure.isPeak} />
                    <SubmitButton className="btn btn-outline btn-sm border-line">Guardar</SubmitButton>
                    {booked === 0 && (
                      <SubmitButton name="intent" value="delete" className="text-xs text-danger underline underline-offset-4" confirm="¿Eliminar esta salida?">
                        Eliminar
                      </SubmitButton>
                    )}
                  </div>
                </form>
              ))}
            </div>
          </div>
        ))
      )}
    </Section>
  );
}
