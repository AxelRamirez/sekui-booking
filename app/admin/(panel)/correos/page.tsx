import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { runRemindersNow } from "@/app/admin/actions/settings";
import { SubmitButton } from "@/components/admin/buttons";
import { dateTime, Empty, Flash, PageHeader, Pill, Skeleton, td, th } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { getSettings } from "@/lib/catalog/queries";
import { isEmailProviderConfigured, listEmails } from "@/lib/email/send";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Correos" };

export default function EmailsPage({ searchParams }: PageProps<"/admin/correos">) {
  return (
    <>
      <PageHeader title="Correos" subtitle="Todo lo que el sistema envía: confirmaciones, datos de pago, recordatorios y avisos al equipo.">
        <form action={runRemindersNow}>
          <SubmitButton className="btn btn-outline btn-sm border-line">Enviar recordatorios pendientes</SubmitButton>
        </form>
      </PageHeader>
      <Suspense fallback={<Skeleton rows={6} />}>
        <Emails searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const KINDS: Record<string, string> = {
  request_received: "Solicitud recibida",
  payment_instructions: "Datos de pago",
  confirmed: "Confirmación",
  payment: "Recibo de pago",
  rescheduled: "Cambio de fechas",
  cancelled: "Cancelación",
  declined: "Solicitud rechazada",
  reminder: "Recordatorio",
  staff: "Aviso al equipo",
};

const kindLabel = (kind: string) => KINDS[kind] ?? (kind.startsWith("reminder-") ? `Recordatorio (${kind.slice(9)} días antes)` : kind);

async function Emails({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [emails, settings, query] = await Promise.all([listEmails(200), getSettings(), searchParams]);

  return (
    <>
      <Flash query={query} />
      {!isEmailProviderConfigured() && (
        <p className="mb-5 rounded-card border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <strong>Los correos todavía no se envían.</strong> Falta la llave de Resend (<code>RESEND_API_KEY</code>): mientras tanto solo quedan registrados aquí.
        </p>
      )}
      <p className="mb-4 text-sm text-muted">
        Recordatorios de llegada: {settings.notifications.reminderDays.length > 0 ? `${settings.notifications.reminderDays.join(" y ")} día(s) antes` : "desactivados"}. Se envían
        solos una vez al día; el botón de arriba los envía ahora.
      </p>
      {emails.length === 0 ? (
        <Empty>Aún no se ha enviado ningún correo.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line">
              <tr>
                {["Fecha", "Tipo", "Asunto", "Para", "Estado"].map((heading) => (
                  <th key={heading} className={th}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {emails.map((email) => (
                <tr key={email.id}>
                  <td className={`${td} text-xs whitespace-nowrap text-muted`}>{dateTime(email.createdAt)}</td>
                  <td className={`${td} whitespace-nowrap`}>{kindLabel(email.kind)}</td>
                  <td className={td}>
                    <Link href={adminPath(`/correos/${email.id}`)} className="underline-offset-4 hover:underline">
                      {email.subject}
                    </Link>
                  </td>
                  <td className={`${td} text-xs text-muted`}>{email.to}</td>
                  <td className={td}>
                    {email.status === "sent" ? (
                      <Pill tone="success">Enviado</Pill>
                    ) : email.status === "failed" ? (
                      <span title={email.error ?? ""}>
                        <Pill tone="danger">Falló</Pill>
                      </span>
                    ) : (
                      <Pill>Solo registrado</Pill>
                    )}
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
