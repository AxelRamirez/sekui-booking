import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CabinCalendar, type CalendarCell, type CalendarDay } from "@/components/admin/CabinCalendar";
import { Empty, Flash, money, PageHeader, Section, shortDate, Skeleton, td, th } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { adminPath } from "@/lib/admin/paths";
import { addDays, eachNight, isDateString, todayString, weekday } from "@/lib/booking/dates";
import { nightlyRate } from "@/lib/booking/pricing";
import { listCabinDays, listDepartures, listOccupancy } from "@/lib/booking/service";
import { getCatalog } from "@/lib/catalog/queries";
import { formatDate, formatDateRange } from "@/lib/i18n/format";
import { tr } from "@/lib/i18n/localized";

export const metadata: Metadata = { title: "Calendario" };

export default function CalendarPage({ searchParams }: PageProps<"/admin/calendario">) {
  return (
    <>
      <PageHeader title="Calendario" subtitle="Las próximas noches de cada cabaña: reservas, estancias de tours, bloqueos y tarifas." />
      <Suspense fallback={<Skeleton rows={6} />}>
        <Calendar searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Nights shown at once, and how far the arrows move. */
const WINDOW_DAYS = 28;
const STEP_DAYS = 14;
const LETTERS = ["D", "L", "M", "M", "J", "V", "S"];
const compact = (amount: number) => (amount >= 1000 ? `${(amount / 1000).toFixed(amount % 1000 === 0 ? 0 : 1)}k` : String(amount));

async function Calendar({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await requireStaff();
  // Reception sees the calendar and books from it; blocking nights and prices are for administrators.
  const canEdit = staff.role === "admin";
  const query = await searchParams;
  const today = todayString(new Date());
  // Starts today unless staff jump to another date: past nights are rarely what they need.
  const start = typeof query.d === "string" && isDateString(query.d) ? query.d : today;
  const end = addDays(start, WINDOW_DAYS);
  const dates = eachNight(start, end);

  const [catalog, occupancy, cabinDays, departures] = await Promise.all([
    getCatalog(),
    listOccupancy(start, end),
    listCabinDays(start, addDays(end, -1)),
    listDepartures({ includeAll: true, from: start }),
  ]);
  const cabins = catalog.cabins.filter((cabin) => cabin.isActive || occupancy.some((range) => range.cabinId === cabin.id));
  const active = cabins.filter((cabin) => cabin.isActive);
  const taken = (cabinId: string, day: string) => occupancy.find((range) => range.cabinId === cabinId && range.startDate <= day && range.endDate > day);

  const days: CalendarDay[] = dates.map((date) => ({
    date,
    letter: LETTERS[weekday(date)],
    number: Number(date.slice(8)),
    weekend: weekday(date) === 5 || weekday(date) === 6,
    today: date === today,
    past: date < today,
    label: formatDate(date, "es", { weekday: "short", day: "numeric", month: "short" }),
  }));
  const months: { label: string; span: number }[] = [];
  for (const date of dates) {
    const label = formatDate(date, "es", { month: "long", year: "numeric" });
    if (months.at(-1)?.label === label) months.at(-1)!.span += 1;
    else months.push({ label, span: 1 });
  }

  const rows = cabins.map((cabin) => ({
    id: cabin.id,
    name: tr(cabin.name, "es"),
    detail: `${cabin.capacity} pers.${cabin.isActive ? "" : " · inactiva"}`,
    cells: dates.map((day): CalendarCell => {
      const range = taken(cabin.id, day);
      if (range) {
        return {
          kind: "booking",
          href: adminPath(`/reservas/${range.bookingId}`),
          label: range.startDate === day || day === start ? range.guestName.split(" ")[0].slice(0, 6) : "·",
          title: `${range.kind === "tour" ? "Tour · " : ""}${range.code} · ${range.guestName} · ${range.guests} pers. · ${shortDate(range.startDate)} → ${shortDate(range.endDate)}`,
          confirmed: range.status === "confirmed",
        };
      }
      const override = cabinDays.find((item) => item.cabinId === cabin.id && item.date === day);
      if (override?.isBlocked) return { kind: "blocked", note: override.note };
      return { kind: "free", price: compact(nightlyRate(cabin, day, catalog.seasons, cabinDays)), special: override?.price != null };
    }),
  }));

  const bookedNights = dates.reduce((sum, day) => sum + active.filter((cabin) => taken(cabin.id, day)).length, 0);
  const occupancyRate = active.length > 0 ? Math.round((bookedNights / (active.length * dates.length)) * 100) : 0;
  const tours = departures.filter(({ departure }) => departure.startDate < end);
  const link = (date: string) => adminPath(`/calendario?d=${date}`);

  return (
    <div className="flex flex-col gap-6">
      <Flash query={query} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={link(addDays(start, -STEP_DAYS))} className="btn btn-outline btn-sm border-line" aria-label="Dos semanas antes" title="Dos semanas antes">
            ←
          </Link>
          <h2 className="heading px-1 text-2xl">{formatDateRange(start, addDays(end, -1), "es")}</h2>
          <Link href={link(addDays(start, STEP_DAYS))} className="btn btn-outline btn-sm border-line" aria-label="Dos semanas después" title="Dos semanas después">
            →
          </Link>
          {start !== today && (
            <Link href={adminPath("/calendario")} className="ml-1 text-sm text-muted underline underline-offset-4">
              Volver a hoy
            </Link>
          )}
          <form className="ml-2 flex items-center gap-2 text-sm">
            <label htmlFor="jump" className="text-muted">
              Ir a
            </label>
            <input id="jump" type="date" name="d" defaultValue={start} className="field !w-auto !py-1.5" />
            <button type="submit" className="btn btn-outline btn-sm border-line">
              Ver
            </button>
          </form>
        </div>
        <p className="text-sm text-muted">
          Ocupación de estas 4 semanas: <span className="font-semibold text-fg">{occupancyRate}%</span> ({bookedNights} de {active.length * dates.length} noches-cabaña)
        </p>
      </div>

      {cabins.length === 0 ? (
        <Empty>Aún no hay cabañas. Agrégalas en «Cabañas».</Empty>
      ) : (
        // The key changes with the grid's content, so a saved change starts the grid (and its selection) over.
        <CabinCalendar key={start + rows.map((row) => row.cells.map((item) => (item.kind === "free" ? item.price : item.kind[0])).join("")).join("|")} start={start} days={days} months={months} rows={rows} canEdit={canEdit} />
      )}

      <Section title="Salidas de tours en estas fechas">
        {tours.length === 0 ? (
          <p className="text-sm text-muted">No hay salidas programadas en estas fechas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line">
                <tr>
                  {["Salida", "Tour", "Ocupación", "Precio p/p", "Estado"].map((heading) => (
                    <th key={heading} className={th}>
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tours.map(({ departure, spotsLeft, booked }) => {
                  const tour = catalog.tours.find((item) => item.id === departure.tourId);
                  const sold = Math.min(departure.capacity, booked + departure.blockedSpots);
                  return (
                    <tr key={departure.id}>
                      <td className={`${td} whitespace-nowrap`}>{shortDate(departure.startDate)}</td>
                      <td className={td}>
                        {canEdit ? (
                          <Link href={adminPath(`/tours/${departure.tourId}?sm=${departure.startDate.slice(0, 7)}#salidas`)} className="underline-offset-4 hover:underline">
                            {tr(tour?.name, "es")}
                          </Link>
                        ) : (
                          tr(tour?.name, "es")
                        )}
                      </td>
                      <td className={td}>
                        <div className="flex items-center gap-3">
                          <div className="h-2 w-28 overflow-hidden rounded-full bg-sunken">
                            <div className="h-full bg-accent" style={{ width: `${departure.capacity > 0 ? (sold / departure.capacity) * 100 : 0}%` }} />
                          </div>
                          <span className="text-xs text-muted">
                            {sold}/{departure.capacity}
                          </span>
                        </div>
                      </td>
                      <td className={`${td} whitespace-nowrap`}>{money(departure.pricePerPerson)}</td>
                      <td className={td}>
                        {departure.status === "cancelled" ? "Cancelada" : spotsLeft === 0 ? (sold >= departure.capacity ? "Llena" : "Sin cabañas libres") : "Abierta"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
