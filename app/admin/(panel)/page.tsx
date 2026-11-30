import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ColumnChart, Meter } from "@/components/admin/charts";
import { dayMonth, Empty, money, PageHeader, Section, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { getDashboard } from "@/lib/admin/metrics";
import { daysBetween } from "@/lib/booking/dates";
import type { BookingRow } from "@/lib/booking/service";
import { formatDate } from "@/lib/i18n/format";
import { tr } from "@/lib/i18n/localized";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Resumen" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Resumen" subtitle="Lo que necesita atención hoy y cómo va el negocio.">
        <Link href={adminPath("/reservas/nueva")} className="btn btn-primary btn-sm">
          + Nueva reserva
        </Link>
      </PageHeader>
      <Suspense fallback={<Skeleton rows={5} />}>
        <Dashboard />
      </Suspense>
    </>
  );
}

const monthLabel = (month: string) => formatDate(`${month}-01`, "es", { month: "short" }).replace(".", "");
const compactMoney = (amount: number) =>
  amount >= 1000 ? `$${new Intl.NumberFormat("es-MX", { notation: "compact", maximumFractionDigits: 1 }).format(amount)}` : money(amount);

function describe(row: BookingRow): string {
  const { booking, tour, cabins } = row;
  return booking.kind === "stay"
    ? `${cabins.map((cabin) => tr(cabin.name, "es")).join(", ")} · ${daysBetween(booking.startDate, booking.endDate)} noche(s)`
    : tr(tour?.name, "es");
}

function BookingList({ rows, empty, showBalance = false }: { rows: BookingRow[]; empty: string; showBalance?: boolean }) {
  if (rows.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line text-sm">
      {rows.map((row) => (
        <li key={row.booking.id}>
          <Link href={adminPath(`/reservas/${row.booking.id}`)} className="flex items-center justify-between gap-3 py-2.5 hover:text-accent">
            <span className="min-w-0">
              <span className="block truncate font-semibold">
                {row.booking.leadGuest.firstName} {row.booking.leadGuest.lastName}
                <span className="ml-2 font-mono text-xs font-normal text-muted">{row.booking.code}</span>
              </span>
              <span className="block truncate text-xs text-muted">
                <span className="first-letter:uppercase">{dayMonth(row.booking.startDate)}</span> · {describe(row)} · {row.booking.guests} pers.
              </span>
            </span>
            <span className="shrink-0 text-right text-xs">
              {showBalance && row.booking.quote.total - row.paid > 0 ? (
                <>
                  <span className="block text-muted">Saldo</span>
                  <span className="font-semibold">{money(row.booking.quote.total - row.paid)}</span>
                </>
              ) : (
                <span className="font-semibold">{money(row.booking.quote.total)}</span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Dashboard() {
  await requireAdmin();
  const data = await getDashboard();
  const currentMonth = data.today.slice(0, 7);
  const tiles = [
    { label: "Solicitudes por aprobar", value: String(data.requests.length), href: adminPath("/reservas?status=requested"), alert: data.requests.length > 0 },
    { label: "Esperando pago", value: String(data.awaitingPayment.length), href: adminPath("/reservas?status=pending_payment"), alert: false },
    { label: "Cobrado este mes", value: money(data.collectedThisMonth), href: adminPath("/reservas?status=confirmed"), alert: false },
    { label: "Saldos por cobrar", value: money(data.receivable), href: adminPath("/reservas?status=confirmed"), alert: false },
  ];
  const totalSales = data.salesByKind.stay + data.salesByKind.tour;

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {tiles.map((tile) => (
          <Link key={tile.label} href={tile.href} className={`card block p-5 transition hover:border-accent ${tile.alert ? "border-warning/60" : ""}`}>
            <dt className="text-sm text-muted">{tile.label}</dt>
            <dd className="mt-1 text-3xl font-semibold tracking-tight">{tile.value}</dd>
          </Link>
        ))}
        <Link href={adminPath("/calendario")} className="card block p-5 transition hover:border-accent">
          <dt className="text-sm text-muted">Ocupación de cabañas este mes</dt>
          <dd className="mt-1 mb-3 text-3xl font-semibold tracking-tight">{data.occupancyThisMonth}%</dd>
          <Meter percent={data.occupancyThisMonth} label="Ocupación de cabañas este mes" />
        </Link>
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Solicitudes por aprobar" hint="Reservas del sitio que esperan tu respuesta. Sus fechas quedan apartadas por tiempo limitado.">
          {data.requests.length === 0 ? (
            <p className="text-sm text-muted">No hay solicitudes pendientes.</p>
          ) : (
            <BookingList rows={data.requests} empty="" />
          )}
        </Section>
        <Section title="Esperando pago" hint="Aprobadas y con fechas apartadas hasta que venza su plazo.">
          <ul className="flex flex-col divide-y divide-line text-sm">
            {data.awaitingPayment.length === 0 && <li className="text-muted">Nadie está en plazo de pago.</li>}
            {data.awaitingPayment.map((row) => (
              <li key={row.booking.id}>
                <Link href={adminPath(`/reservas/${row.booking.id}`)} className="flex items-center justify-between gap-3 py-2.5 hover:text-accent">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {row.booking.leadGuest.firstName} {row.booking.leadGuest.lastName}
                      <span className="ml-2 font-mono text-xs font-normal text-muted">{row.booking.code}</span>
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {row.booking.holdExpiresAt
                        ? `Vence ${formatDate(row.booking.holdExpiresAt, "es", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`
                        : "Sin fecha límite"}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold">{money(row.booking.quote.total)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Hospedados hoy">
          <BookingList rows={data.inHouse} empty="No hay huéspedes en las cabañas hoy." showBalance />
        </Section>
        <Section title="Próximas llegadas" hint="Confirmadas, en los siguientes 14 días.">
          <BookingList rows={data.arrivals} empty="No hay llegadas confirmadas en los próximos 14 días." showBalance />
        </Section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Ingresos cobrados por mes" hint="Pagos recibidos menos reembolsos, últimos 6 meses.">
          <ColumnChart
            title="Ingresos cobrados por mes"
            highlight={5}
            points={data.revenueByMonth.map((point) => ({ label: monthLabel(point.month), value: point.value, display: compactMoney(point.value) }))}
          />
        </Section>
        <Section title="Ocupación de cabañas por mes" hint={`Noches vendidas o apartadas de ${data.activeCabins} cabaña(s), este mes y los 5 siguientes.`}>
          <ColumnChart
            title="Ocupación de cabañas por mes"
            highlight={0}
            max={100}
            points={data.occupancyByMonth.map((point) => ({ label: monthLabel(point.month), value: point.value, display: `${point.value}%` }))}
          />
        </Section>
      </div>

      <Section title={`Ventas confirmadas ${currentMonth.slice(0, 4)}`} hint="Total de las reservas confirmadas con fecha de viaje este año.">
        {totalSales === 0 ? (
          <Empty>Aún no hay reservas confirmadas este año.</Empty>
        ) : (
          <dl className="grid gap-4 sm:grid-cols-3">
            {[
              { label: "Cabañas", value: data.salesByKind.stay },
              { label: "Tours", value: data.salesByKind.tour },
              { label: "Total", value: totalSales },
            ].map((item) => (
              <div key={item.label}>
                <dt className="text-sm text-muted">{item.label}</dt>
                <dd className="mt-1 text-2xl font-semibold tracking-tight">{money(item.value)}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-4 text-sm text-muted">
          Reservas confirmadas este mes: <span className="font-semibold text-fg">{data.confirmedThisMonth}</span>
        </p>
      </Section>
    </div>
  );
}

