import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TourForm } from "@/components/admin/TourForm";
import { Flash, PageHeader, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { listMedia } from "@/lib/admin/media";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Nuevo tour" };

export default function NewTourPage({ searchParams }: PageProps<"/admin/tours/nuevo">) {
  return (
    <>
      <Link href={adminPath("/tours")} className="mb-4 inline-block text-sm text-muted underline underline-offset-4">
        ← Tours
      </Link>
      <PageHeader title="Nuevo tour" subtitle="Se crea como borrador: publícalo cuando esté listo. Las salidas se agregan después de guardarlo." />
      <Suspense fallback={<Skeleton />}>
        <NewTour searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function NewTour({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [library, query] = await Promise.all([listMedia(), searchParams]);
  return (
    <>
      <Flash query={query} />
      <TourForm tour={null} library={library} />
    </>
  );
}
