import type { Metadata } from "next";
import { Suspense } from "react";
import { changeMyPassword } from "@/app/admin/actions/settings";
import { SubmitButton } from "@/components/admin/buttons";
import { Field, Flash, PageHeader, Section, Skeleton } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Mi cuenta" };

export default function AccountPage({ searchParams }: PageProps<"/admin/cuenta">) {
  return (
    <>
      <PageHeader title="Mi cuenta" />
      <Suspense fallback={<Skeleton rows={2} />}>
        <Account searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Account({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await requireStaff();
  const query = await searchParams;

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <Flash query={query} />
      <Section title={staff.name || staff.email}>
        <dl className="grid gap-3 text-sm">
          <div>
            <dt className="label">Correo</dt>
            <dd>{staff.email}</dd>
          </div>
          <div>
            <dt className="label">Rol</dt>
            <dd>
              {staff.role === "admin"
                ? "Administrador: acceso a todo el panel."
                : "Recepción: puede ver las reservas y el calendario, y crear reservas."}
            </dd>
          </div>
        </dl>
      </Section>
      <Section title="Cambiar mi contraseña">
        <form action={changeMyPassword} className="flex flex-col gap-3">
          <Field label="Nueva contraseña" hint="Mínimo 8 caracteres.">
            <input name="password" type="password" required minLength={8} className="field" autoComplete="new-password" />
          </Field>
          <div>
            <SubmitButton>Cambiar contraseña</SubmitButton>
          </div>
        </form>
      </Section>
    </div>
  );
}
