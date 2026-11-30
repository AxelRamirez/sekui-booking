/* eslint-disable @next/next/no-img-element -- small back-office thumbnails */
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Empty, Flash, money, PageHeader, Pill, Skeleton, td, th } from "@/components/admin/ui";
import { Reorder } from "@/components/admin/Reorder";
import { requireAdmin } from "@/lib/admin/auth";
import { rateGroups } from "@/lib/booking/pricing";
import { getCatalog } from "@/lib/catalog/queries";
import { locations } from "@/lib/content/locations";
import { weekdayRange } from "@/lib/i18n/format";
import { tr } from "@/lib/i18n/localized";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Cabañas" };

export default function CabinsPage({ searchParams }: PageProps<"/admin/cabanas">) {
  return (
    <>
      <PageHeader title="Cabañas" subtitle="Cada cabaña se reserva por noche. El orden de esta lista es el orden en que aparecen en el sitio.">
        <Link href={adminPath("/cabanas/nueva")} className="btn btn-primary btn-sm">
          + Nueva cabaña
        </Link>
      </PageHeader>
      <Suspense fallback={<Skeleton rows={5} />}>
        <CabinList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function CabinList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [{ cabins }, query] = await Promise.all([getCatalog(), searchParams]);

  return (
    <>
      <Flash query={query} />
      {cabins.length === 0 ? (
        <Empty>Aún no hay cabañas.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line">
              <tr>
                {["Orden", "", "Cabaña", "Ubicación", "Capacidad", "Tarifas por noche", "Estado"].map((heading, i) => (
                  <th key={i} className={th}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {cabins.map((cabin, index) => (
                <tr key={cabin.id}>
                  <td className={`${td} w-28`}>
                    <Reorder table="cabins" id={cabin.id} position={index + 1} total={cabins.length} />
                  </td>
                  <td className={`${td} w-16`}>{cabin.image && <img src={cabin.image} alt="" loading="lazy" className="size-12 rounded-lg object-cover" />}</td>
                  <td className={td}>
                    <Link href={adminPath(`/cabanas/${cabin.id}`)} className="font-semibold underline-offset-4 hover:underline">
                      {tr(cabin.name, "es")}
                    </Link>
                    <span className="block text-xs text-muted">{cabin.hasBathroom ? "Con baño completo" : "Sin baño propio"}</span>
                  </td>
                  <td className={td}>{locations.find((location) => location.slug === cabin.location)?.name ?? cabin.location}</td>
                  <td className={td}>{cabin.capacity} pers.</td>
                  <td className={td}>
                    {rateGroups(cabin.rates).map((group) => (
                      <span key={group.from} className="block whitespace-nowrap">
                        <span className="text-muted first-letter:uppercase">{weekdayRange(group.from, group.to, "es")}:</span> {money(group.rate)}
                      </span>
                    ))}
                  </td>
                  <td className={td}>{cabin.isActive ? <Pill tone="success">Activa</Pill> : <Pill>Inactiva</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
