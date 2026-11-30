import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { setCabinDays } from "@/app/admin/actions/inventory";
import { SubmitButton } from "@/components/admin/buttons";
import { Checkbox, Empty, Field, Flash, money, PageHeader, Section, shortDate, Skeleton, td, th } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { addDays, addMonths, eachNight, monthRange, todayString, weekday } from "@/lib/booking/dates";
import { nightlyRate } from "@/lib/booking/pricing";
import { listCabinDays, listDepartures, listOccupancy } from "@/lib/booking/service";
import { getCatalog } from "@/lib/catalog/queries";
import { formatMonth } from "@/lib/i18n/format";
import { tr } from "@/lib/i18n/localized";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Calendario" };

export default function CalendarPage({ searchParams }: PageProps<"/admin/calendario">) {
  return (
    <>
      <PageHeader title="Calendario" subtitle="Ocupación de las cabañas por noche, por estancias y por tours con hospedaje. Bloquea fechas o pon precios especiales por día." />
      <Suspense fallback={<Skeleton rows={6} />}>
        <Calendar searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const WEEKDAYS = ["D", "L", "M", "M", "J", "V", "S"];
const compact = (amount: number) => (amount >= 1000 ? `${(amount / 1000).toFixed(amount % 1000 === 0 ? 0 : 1)}k` : String(amount));

async function Calendar({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const query = await searchParams;
  const today = todayString(new Date());
  const month = typeof query.m === "string" && /^\d{4}-\d{2}$/.test(query.m) ? query.m : today.slice(0, 7);
  const { start, end } = monthRange(month);
  const days = eachNight(start, addDays(end, 1));

  const [catalog, occupancy, cabinDays, departures] = await Promise.all([
    getCatalog(),
    listOccupancy(start, addDays(end, 1)),
    listCabinDays(start, end),
    listDepartures({ month, includeAll: true, from: start }),
  ]);
  const cabins = catalog.cabins.filter((cabin) => cabin.isActive || occupancy.some((range) => range.cabinId === cabin.id));
  const active = cabins.filter((cabin) => cabin.isActive);

  const bookedNights = days.reduce(
    (sum, day) => sum + active.filter((cabin) => occupancy.some((r) => r.cabinId === cabin.id && r.startDate <= day && r.endDate > day)).length,
    0,
  );
  const occupancyRate = active.length > 0 ? Math.round((bookedNights / (active.length * days.length)) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      <Flash query={query} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={adminPath(`/calendario?m=${addMonths(month, -1)}`)} className="btn btn-outline btn-sm border-line" aria-label="Mes anterior">
            ←
          </Link>
          <h2 className="heading min-w-44 text-center text-2xl first-letter:uppercase">{formatMonth(month, "es")}</h2>
          <Link href={adminPath(`/calendario?m=${addMonths(month, 1)}`)} className="btn btn-outline btn-sm border-line" aria-label="Mes siguiente">
            →
          </Link>
          <Link href={adminPath("/calendario")} className="ml-2 text-sm text-muted underline underline-offset-4">
            Hoy
          </Link>
        </div>
        <p className="text-sm text-muted">
          Ocupación del mes: <span className="font-semibold text-fg">{occupancyRate}%</span> ({bookedNights} de {active.length * days.length} noches-cabaña)
        </p>
      </div>

      {cabins.length === 0 ? (
        <Empty>Aún no hay cabañas. Agrégalas en «Cabañas».</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-xs">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 min-w-36 border-b border-line bg-surface px-3 py-2 text-left font-semibold">Cabaña</th>
                {days.map((day) => {
                  const weekend = weekday(day) === 5 || weekday(day) === 6;
                  return (
                    <th
                      key={day}
                      className={`min-w-10 border-b border-l border-line px-1 py-1.5 text-center font-normal ${weekend ? "bg-sunken" : ""} ${day === today ? "text-accent" : "text-muted"}`}
                    >
                      <span className="block text-[10px]">{WEEKDAYS[weekday(day)]}</span>
                      <span className={`block text-sm ${day === today ? "font-bold" : "font-semibold text-fg"}`}>{Number(day.slice(8))}</span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {cabins.map((cabin) => (
                <tr key={cabin.id}>
                  <th className="sticky left-0 z-10 border-b border-line bg-surface px-3 py-2 text-left font-semibold">
                    {tr(cabin.name, "es")}
                    <span className="block font-normal text-muted">
                      {cabin.capacity} pers.{cabin.isActive ? "" : " · inactiva"}
                    </span>
                  </th>
                  {days.map((day) => {
                    const range = occupancy.find((r) => r.cabinId === cabin.id && r.startDate <= day && r.endDate > day);
                    const override = cabinDays.find((d) => d.cabinId === cabin.id && d.date === day);
                    const past = day < today;
                    const cell = "h-12 border-b border-l border-line p-0 text-center align-middle";
                    if (range) {
                      const first = range.startDate === day || day === start;
                      const tone = range.status === "confirmed" ? "bg-success/25 text-success" : "bg-warning/25 text-warning";
                      return (
                        <td key={day} className={`${cell} ${past ? "opacity-60" : ""}`}>
                          <Link
                            href={adminPath(`/reservas/${range.bookingId}`)}
                            title={`${range.kind === "tour" ? "Tour · " : ""}${range.code} · ${range.guestName} · ${range.guests} pers. · ${shortDate(range.startDate)} → ${shortDate(range.endDate)}`}
                            className={`flex h-full items-center justify-center overflow-hidden px-0.5 font-semibold ${tone}`}
                          >
                            {first ? range.guestName.split(" ")[0].slice(0, 6) : "·"}
                          </Link>
                        </td>
                      );
                    }
                    if (override?.isBlocked) {
                      return (
                        <td key={day} title={override.note || "Bloqueada"} className={`${cell} bg-fg/10 text-muted`}>
                          ✕
                        </td>
                      );
                    }
                    return (
                      <td key={day} className={`${cell} ${past ? "bg-sunken/60 text-muted/50" : "text-muted"} ${override?.price != null ? "font-semibold text-highlight" : ""}`}>
                        {past ? "" : compact(nightlyRate(cabin, day, catalog.seasons, cabinDays))}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-success/40" /> Confirmada
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-warning/40" /> Solicitud o pago pendiente
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-fg/15" /> Bloqueada
        </li>
        <li>Número = tarifa de la noche (k = miles)</li>
        <li className="text-highlight">Naranja = precio especial</li>
      </ul>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Bloquear o liberar fechas" hint="Las noches bloqueadas no se pueden reservar en el sitio (mantenimiento, uso propio, etc.).">
          <CabinDaysForm month={month} cabins={active.map((cabin) => ({ id: cabin.id, name: tr(cabin.name, "es") }))} defaultFrom={today > start ? today : start} kind="block" />
        </Section>
        <Section title="Precio especial por noche" hint="Sustituye la tarifa base y la de temporada en las noches elegidas (puentes, eventos, promociones).">
          <CabinDaysForm month={month} cabins={active.map((cabin) => ({ id: cabin.id, name: tr(cabin.name, "es") }))} defaultFrom={today > start ? today : start} kind="price" />
        </Section>
      </div>

      <Section title="Salidas de tours este mes">
        {departures.length === 0 ? (
          <p className="text-sm text-muted">No hay salidas programadas en este mes.</p>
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
                {departures.map(({ departure, spotsLeft, booked }) => {
                  const tour = catalog.tours.find((item) => item.id === departure.tourId);
                  const taken = Math.min(departure.capacity, booked + departure.blockedSpots);
                  return (
                    <tr key={departure.id}>
                      <td className={`${td} whitespace-nowrap`}>{shortDate(departure.startDate)}</td>
                      <td className={td}>
                        <Link href={adminPath(`/tours/${departure.tourId}#salidas`)} className="underline-offset-4 hover:underline">
                          {tr(tour?.name, "es")}
                        </Link>
                      </td>
                      <td className={td}>
                        <div className="flex items-center gap-3">
                          <div className="h-2 w-28 overflow-hidden rounded-full bg-sunken">
                            <div className="h-full bg-accent" style={{ width: `${departure.capacity > 0 ? (taken / departure.capacity) * 100 : 0}%` }} />
                          </div>
                          <span className="text-xs text-muted">
                            {taken}/{departure.capacity}
                          </span>
                        </div>
                      </td>
                      <td className={`${td} whitespace-nowrap`}>{money(departure.pricePerPerson)}</td>
                      <td className={td}>
                        {departure.status === "cancelled" ? "Cancelada" : spotsLeft === 0 ? (taken >= departure.capacity ? "Llena" : "Sin cabañas libres") : "Abierta"}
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

function CabinDaysForm({ month, cabins, defaultFrom, kind }: { month: string; cabins: { id: string; name: string }[]; defaultFrom: string; kind: "block" | "price" }) {
  return (
    <form action={setCabinDays} className="flex flex-col gap-4">
      <input type="hidden" name="month" value={month} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Desde (noche)">
          <input type="date" name="from" required defaultValue={defaultFrom} className="field" />
        </Field>
        <Field label="Hasta (noche, incluida)">
          <input type="date" name="to" required defaultValue={defaultFrom} className="field" />
        </Field>
      </div>
      <div>
        <p className="label">Cabañas (ninguna marcada = todas)</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {cabins.map((cabin) => (
            <Checkbox key={cabin.id} name="cabins" value={cabin.id} label={cabin.name} />
          ))}
        </div>
      </div>
      {kind === "block" ? (
        <>
          <Field label="Motivo (opcional)">
            <input name="note" placeholder="Mantenimiento, uso propio…" className="field" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <SubmitButton name="mode" value="block">
              Bloquear
            </SubmitButton>
            <SubmitButton name="mode" value="unblock" className="btn btn-outline btn-sm border-line">
              Liberar
            </SubmitButton>
          </div>
        </>
      ) : (
        <>
          <Field label="Precio por noche (MXN)">
            <input name="price" inputMode="numeric" placeholder="2500" className="field" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <SubmitButton name="mode" value="price">
              Aplicar precio
            </SubmitButton>
            <SubmitButton name="mode" value="clear_price" className="btn btn-outline btn-sm border-line">
              Quitar precio especial
            </SubmitButton>
          </div>
        </>
      )}
    </form>
  );
}
