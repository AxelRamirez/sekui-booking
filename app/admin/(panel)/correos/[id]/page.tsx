import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { dateTime, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { getEmail } from "@/lib/email/send";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Correo" };

export default function EmailPage({ params }: PageProps<"/admin/correos/[id]">) {
  return (
    <>
      <Link href={adminPath("/correos")} className="mb-4 inline-block text-sm text-muted underline underline-offset-4">
        ← Correos
      </Link>
      <Suspense fallback={<Skeleton />}>
        <EmailPreview params={params} />
      </Suspense>
    </>
  );
}

async function EmailPreview({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const email = await getEmail(id);
  if (!email) notFound();

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="heading text-2xl">{email.subject}</h1>
        <p className="mt-1 text-sm text-muted">
          Para {email.to} · {dateTime(email.createdAt)} ·{" "}
          {email.status === "sent" ? "enviado" : email.status === "failed" ? `falló: ${email.error ?? "error desconocido"}` : "solo registrado (sin proveedor de correo)"}
        </p>
        {email.bookingId && (
          <Link href={adminPath(`/reservas/${email.bookingId}`)} className="mt-2 inline-block text-sm font-semibold text-accent">
            Ver reserva →
          </Link>
        )}
      </div>
      <iframe title={email.subject} srcDoc={email.html} sandbox="" className="h-[720px] w-full rounded-card border border-line bg-white" />
    </div>
  );
}
