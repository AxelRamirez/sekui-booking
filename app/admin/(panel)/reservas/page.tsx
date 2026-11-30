import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Empty, Flash, money, PageHeader, shortDate, Skeleton, StatusBadge, td, th } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { daysBetween, isDateString } from "@/lib/booking/dates";
import { listBookings, type BookingFilter } from "@/lib/booking/service";
import type { BookingStatus } from "@/lib/booking/types";
import { tr } from "@/lib/i18n/localized";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Reservas" };

type Query = Record<string, string | string[] | undefined>;

const TABS: { key: string; label: string }[] = [
  { key: "", label: "Todas" },
  { key: "requested", label: "Solicitudes" },
  { key: "pending_payment", label: "Pago pendiente" },
  { key: "confirmed", label: "Confirmadas" },
  { key: "cancelled", label: "Canceladas" },
  { key: "expired", label: "Vencidas" },
  { key: "declined", label: "Rechazadas" },
];

export default function BookingsPage({ searchParams }: PageProps<"/admin/reservas">) {
  return (
    <>
      <PageHeader title="Reservas" subtitle="Solicitudes, apartados y reservas confirmadas de cabañas y tours.">
        <Link href={adminPath("/reservas/nueva")} className="btn btn-primary btn-sm">
          + Nueva reserva
        </Link>
      </PageHeader>
      <Suspense fallback={<Skeleton rows={6} />}>
        <BookingList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

async function BookingList({ searchParams }: { searchParams: Promise<Query> }) {
  await requireStaff();
  const query = await searchParams;
  const status = one(query.status);
  const kind = one(query.kind);
  const filter: BookingFilter = {
    status: TABS.some((tab) => tab.key === status) && status ? (status as BookingStatus) : null,
    kind: kind === "stay" || kind === "tour" ? kind : null,
    search: one(query.q),
    from: isDateString(one(query.from)) ? one(query.from) : null,
    to: isDateString(one(query.to)) ? one(query.to) : null,
  };
  const rows = await listBookings(filter);

  const link = (next: Record<string, string>) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ status, kind, q: one(query.q), from: one(query.from), to: one(query.to), ...next })) {
      if (value) params.set(key, value);
    }
    const text = params.toString();
    return text ? adminPath(`/reservas?${text}`) : adminPath("/reservas");
  };

  return (
    <>
      <Flash query={query} />
      <nav className="mb-4 flex gap-2 overflow-x-auto pb-1 text-sm">
        {TABS.map((tab) => (
          <Link
            key={tab.key}
            href={link({ status: tab.key })}
            className={`shrink-0 rounded-control border px-3 py-1.5 whitespace-nowrap ${status === tab.key ? "border-fg bg-fg text-bg" : "border-line hover:border-fg"}`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      <form className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]">
        {status && <input type="hidden" name="status" value={status} />}
        <input name="q" defaultValue={one(query.q)} placeholder="Buscar por código, nombre, correo o teléfono" className="field" />
        <select name="kind" defaultValue={kind} className="field" aria-label="Tipo">
          <option value="">Cabañas y tours</option>
          <option value="stay">Solo cabañas</option>
          <option value="tour">Solo tours</option>
        </select>
        <input type="date" name="from" defaultValue={one(query.from)} className="field" aria-label="Llegada desde" title="Llegada desde" />
        <input type="date" name="to" defaultValue={one(query.to)} className="field" aria-label="Llegada hasta" title="Llegada hasta" />
        <button type="submit" className="btn btn-outline btn-sm border-line">
          Filtrar
        </button>
      </form>

      {rows.length === 0 ? (
        <Empty>No hay reservas con estos filtros.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line">
              <tr>
                {["Código", "Huésped", "Reserva", "Fechas", "Pers.", "Estado", "Total", "Pagado", "Creada"].map((heading) => (
                  <th key={heading} className={th}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(({ booking, tour, cabins, paid }) => (
                <tr key={booking.id} className="hover:bg-sunken/50">
                  <td className={`${td} font-mono font-semibold whitespace-nowrap`}>
                    <Link href={adminPath(`/reservas/${booking.id}`)} className="text-accent underline-offset-4 hover:underline">
                      {booking.code}
                    </Link>
                  </td>
                  <td className={td}>
                    {booking.leadGuest.firstName} {booking.leadGuest.lastName}
                    <span className="block text-xs text-muted">{booking.leadGuest.email || booking.leadGuest.phone}</span>
                  </td>
                  <td className={td}>
                    {booking.kind === "stay" ? cabins.map((cabin) => tr(cabin.name, "es")).join(", ") || "Cabañas" : tr(tour?.name, "es")}
                    <span className="block text-xs text-muted">
                      {booking.kind === "stay" ? `Estancia · ${daysBetween(booking.startDate, booking.endDate)} noche(s)` : "Tour"}
                      {booking.source === "admin" && " · manual"}
                    </span>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    {shortDate(booking.startDate)}
                    <span className="block text-xs text-muted">→ {shortDate(booking.endDate)}</span>
                  </td>
                  <td className={td}>{booking.guests}</td>
                  <td className={td}>
                    <StatusBadge status={booking.status} />
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{money(booking.quote.total)}</td>
                  <td className={`${td} whitespace-nowrap`}>{money(paid)}</td>
                  <td className={`${td} text-xs whitespace-nowrap text-muted`}>{shortDate(booking.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
