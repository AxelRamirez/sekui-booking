import type { Metadata } from "next";
import { Suspense } from "react";
import { saveFaq } from "@/app/admin/actions/catalog";
import { SubmitButton } from "@/components/admin/buttons";
import { ContentTabs } from "@/components/admin/ContentTabs";
import { Checkbox, Empty, Flash, LocalizedField, PageHeader, Section, Skeleton } from "@/components/admin/ui";
import { Reorder } from "@/components/admin/Reorder";
import { requireAdmin } from "@/lib/admin/auth";
import { getCatalog } from "@/lib/catalog/queries";
import type { Faq } from "@/lib/catalog/types";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Preguntas frecuentes" };

export default function FaqsPage({ searchParams }: PageProps<"/admin/contenido/preguntas">) {
  return (
    <>
      <PageHeader title="Contenido del sitio" subtitle="Preguntas frecuentes de la página «Preguntas»." />
      <ContentTabs current={adminPath("/contenido/preguntas")} />
      <Suspense fallback={<Skeleton rows={4} />}>
        <Faqs searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Faqs({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const [{ faqs }, query] = await Promise.all([getCatalog(), searchParams]);

  return (
    <div className="flex flex-col gap-6">
      <Flash query={query} />
      {faqs.length === 0 && <Empty>Aún no hay preguntas.</Empty>}
      {faqs.map((faq, index) => (
        <div key={faq.id} className={`card p-5 ${faq.isPublished ? "" : "opacity-75"}`}>
          <div className="mb-4 flex items-center gap-2 text-xs text-muted">
            <Reorder table="faqs" id={faq.id} position={index + 1} total={faqs.length} />
            <span>Orden en el sitio</span>
          </div>
          <FaqForm faq={faq} />
        </div>
      ))}
      <Section title="Nueva pregunta">
        <FaqForm faq={null} />
      </Section>
    </div>
  );
}

function FaqForm({ faq }: { faq: Faq | null }) {
  return (
    <form action={saveFaq} className="grid gap-4">
      <input type="hidden" name="id" value={faq?.id ?? ""} />
      <LocalizedField label="Pregunta" name="question" value={faq?.question} required />
      <LocalizedField label="Respuesta" name="answer" value={faq?.answer} multiline rows={3} />
      <div className="flex flex-wrap items-end gap-4">
        <Checkbox name="isPublished" label="Publicada" defaultChecked={faq?.isPublished ?? true} />
        <SubmitButton className={faq ? "btn btn-outline btn-sm border-line" : "btn btn-primary btn-sm"}>{faq ? "Guardar" : "Agregar"}</SubmitButton>
        {faq && (
          <SubmitButton name="intent" value="delete" className="text-xs text-danger underline underline-offset-4" confirm="¿Eliminar esta pregunta?">
            Eliminar
          </SubmitButton>
        )}
      </div>
    </form>
  );
}
