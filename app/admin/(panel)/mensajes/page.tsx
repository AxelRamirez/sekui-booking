import type { Metadata } from "next";
import { Suspense } from "react";
import { markInquiry } from "@/app/admin/actions/settings";
import { SubmitButton } from "@/components/admin/buttons";
import { dateTime, Empty, Flash, PageHeader, Pill, Section, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { listInquiries } from "@/lib/booking/service";
import { db, unwrap } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Mensajes" };

export default function MessagesPage({ searchParams }: PageProps<"/admin/mensajes">) {
  return (
    <>
      <PageHeader title="Mensajes" subtitle="Lo que llega por el formulario de contacto y las personas suscritas al newsletter." />
      <Suspense fallback={<Skeleton rows={4} />}>
        <Messages searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const KINDS: Record<string, string> = { general: "Pregunta general", private_group: "Salida privada / grupo", custom_dates: "Fechas especiales" };

async function Messages({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [inquiries, subscribers, query] = await Promise.all([
    listInquiries(),
    db().from("subscribers").select("email, locale, created_at").order("created_at", { ascending: false }).limit(500),
    searchParams,
  ]);
  const people = unwrap<{ email: string; locale: string; created_at: string }[]>(subscribers, "subscribers");

  return (
    <div className="flex flex-col gap-6">
      <Flash query={query} />
      <Section title="Formulario de contacto">
        {inquiries.length === 0 ? (
          <Empty>Aún no hay mensajes.</Empty>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {inquiries.map((inquiry) => (
              <li key={inquiry.id} className={`flex flex-col gap-2 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between ${inquiry.status === "handled" ? "opacity-60" : ""}`}>
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">
                    {inquiry.name} {inquiry.status === "new" && <Pill tone="warning">Nuevo</Pill>}
                  </p>
                  <p className="text-xs text-muted">
                    {KINDS[inquiry.kind] ?? inquiry.kind} · {inquiry.groupSize} persona(s)
                    {inquiry.preferredDates && ` · ${inquiry.preferredDates}`} · {dateTime(inquiry.createdAt)}
                  </p>
                  {inquiry.message && <p className="mt-2 whitespace-pre-line text-muted">{inquiry.message}</p>}
                  <a href={`mailto:${inquiry.email}`} className="mt-2 inline-block font-semibold text-accent">
                    {inquiry.email}
                  </a>
                </div>
                <form action={markInquiry} className="shrink-0">
                  <input type="hidden" name="id" value={inquiry.id} />
                  <input type="hidden" name="status" value={inquiry.status === "new" ? "handled" : "new"} />
                  <SubmitButton className="btn btn-outline btn-sm border-line">{inquiry.status === "new" ? "Marcar atendido" : "Reabrir"}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Newsletter (${people.length})`} hint="Correos suscritos desde el pie del sitio.">
        {people.length === 0 ? (
          <p className="text-sm text-muted">Aún no hay suscriptores.</p>
        ) : (
          <textarea readOnly rows={Math.min(8, people.length)} className="field font-mono text-xs" defaultValue={people.map((person) => person.email).join("\n")} />
        )}
      </Section>
    </div>
  );
}
