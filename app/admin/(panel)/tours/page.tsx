/* eslint-disable @next/next/no-img-element -- small back-office thumbnails */
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Empty, Flash, money, PageHeader, Pill, Skeleton, td, th } from "@/components/admin/ui";
import { Reorder } from "@/components/admin/Reorder";
import { requireAdmin } from "@/lib/admin/auth";
import { listDepartures } from "@/lib/booking/service";
import { getCatalog } from "@/lib/catalog/queries";
import { tr } from "@/lib/i18n/localized";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Tours" };

export default function ToursPage({ searchParams }: PageProps<"/admin/tours">) {
  return (
    <>
      <PageHeader title="Tours y salidas" subtitle="Edita los paquetes, sus fotos y las fechas de salida. El orden de esta lista es el orden en que aparecen en el sitio.">
        <Link href={adminPath("/tours/nuevo")} className="btn btn-primary btn-sm">
          + Nuevo tour
        </Link>
      </PageHeader>
      <Suspense fallback={<Skeleton rows={6} />}>
        <TourList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const STATUS = { draft: { label: "Borrador", tone: "muted" }, published: { label: "Publicado", tone: "success" }, archived: { label: "Archivado", tone: "muted" } } as const;

async function TourList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [{ tours }, departures, query] = await Promise.all([getCatalog(), listDepartures({ includeAll: true }), searchParams]);
  const upcoming = new Map<string, number>();
  for (const { departure } of departures) {
    if (departure.status === "scheduled") upcoming.set(departure.tourId, (upcoming.get(departure.tourId) ?? 0) + 1);
  }

  return (
    <>
      <Flash query={query} />
      {tours.length === 0 ? (
        <Empty>Aún no hay tours.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line">
              <tr>
                {["Orden", "", "Tour", "Estado", "Duración", "Precio base", "Próximas salidas", ""].map((heading, i) => (
                  <th key={i} className={th}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {tours.map((tour, index) => (
                <tr key={tour.id}>
                  <td className={`${td} w-28`}>
                    <Reorder table="tours" id={tour.id} position={index + 1} total={tours.length} />
                  </td>
                  <td className={`${td} w-16`}>{tour.image && <img src={tour.image} alt="" loading="lazy" className="size-12 rounded-lg object-cover" />}</td>
                  <td className={td}>
                    <Link href={adminPath(`/tours/${tour.id}`)} className="font-semibold underline-offset-4 hover:underline">
                      {tr(tour.name, "es")}
                    </Link>
                    <span className="block text-xs text-muted">/{tour.slug}</span>
                  </td>
                  <td className={td}>
                    <Pill tone={STATUS[tour.status].tone}>{STATUS[tour.status].label}</Pill>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    {tour.days} días · {tour.nights} noches
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{money(tour.basePrice)}</td>
                  <td className={td}>{upcoming.get(tour.id) ?? 0}</td>
                  <td className={`${td} text-right whitespace-nowrap`}>
                    <Link href={adminPath(`/tours/${tour.id}#salidas`)} className="font-semibold text-accent">
                      Salidas →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
