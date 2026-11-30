import type { Metadata } from "next";
import { Suspense } from "react";
import { addStaff, changeMyPassword, removeStaff, saveSettings } from "@/app/admin/actions/settings";
import { SubmitButton } from "@/components/admin/buttons";
import { Checkbox, Field, Flash, LocalizedField, PageHeader, Pill, Section, Skeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { getSettings } from "@/lib/catalog/queries";
import { isEmailProviderConfigured } from "@/lib/email/send";
import { isStripeEnabled } from "@/lib/payments/provider";
import { db, unwrap } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Ajustes" };

export default function SettingsPage({ searchParams }: PageProps<"/admin/ajustes">) {
  return (
    <>
      <PageHeader title="Ajustes" subtitle="Datos del negocio, reglas de reservación, pagos, avisos y cuentas del equipo." />
      <Suspense fallback={<Skeleton rows={5} />}>
        <SettingsForms searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function SettingsForms({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const [settings, staffRows, query] = await Promise.all([
    getSettings(),
    db().from("admins").select("user_id, email, name, role").order("created_at"),
    searchParams,
  ]);
  const staff = unwrap<{ user_id: string; email: string; name: string; role: string }[]>(staffRows, "staff");
  const { brand, bank, policies, stay, notifications } = settings;
  const tiers = [...policies.cancellationTiers].sort((a, b) => b.minDays - a.minDays);
  const section = (name: string) => <input type="hidden" name="section" value={name} />;

  const integrations = [
    { name: "Supabase (base de datos, fotos y acceso)", ok: true, note: "Conectado." },
    {
      name: "Resend (correos)",
      ok: isEmailProviderConfigured(),
      note: isEmailProviderConfigured() ? `Enviando desde ${process.env.EMAIL_FROM ?? "onboarding@resend.dev"}.` : "Falta RESEND_API_KEY: los correos solo se registran en el panel.",
    },
    {
      name: "Stripe (pago con tarjeta)",
      ok: isStripeEnabled(),
      note: isStripeEnabled() ? "Activo: los huéspedes pueden pagar con tarjeta." : "Sin llaves: los huéspedes pagan por transferencia y tú registras el pago.",
    },
    {
      name: "Tareas diarias (recordatorios y vencimientos)",
      ok: Boolean(process.env.CRON_SECRET),
      note: process.env.CRON_SECRET ? "CRON_SECRET configurado." : "Falta CRON_SECRET para que el cron diario pueda ejecutarse.",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <Flash query={query} />

      <Section title="Integraciones">
        <ul className="flex flex-col gap-3 text-sm">
          {integrations.map((item) => (
            <li key={item.name} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Pill tone={item.ok ? "success" : "warning"}>{item.ok ? "Listo" : "Pendiente"}</Pill>
              <span className="font-semibold">{item.name}</span>
              <span className="text-muted">{item.note}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="brand" title="Negocio y contacto" hint="Aparecen en el sitio, los correos y el botón de WhatsApp. Los campos vacíos se ocultan.">
        <form action={saveSettings} className="grid gap-4">
          {section("brand")}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre corto">
              <input name="name" defaultValue={brand.name} className="field" />
            </Field>
            <Field label="Nombre completo">
              <input name="fullName" defaultValue={brand.fullName} className="field" />
            </Field>
            <Field label="WhatsApp" hint="Con clave de país, p. ej. +52 664 693 0269.">
              <input name="whatsapp" defaultValue={brand.whatsapp} className="field" />
            </Field>
            <Field label="Correo de contacto" hint="También es la dirección de respuesta de los correos.">
              <input name="email" type="email" defaultValue={brand.email} className="field" />
            </Field>
            <Field label="Dirección" className="sm:col-span-2">
              <input name="address" defaultValue={brand.address} className="field" />
            </Field>
            <Field label="Instagram (URL)">
              <input name="instagram" defaultValue={brand.instagram} placeholder="https://instagram.com/…" className="field" />
            </Field>
            <Field label="Facebook (URL)">
              <input name="facebook" defaultValue={brand.facebook} className="field" />
            </Field>
            <Field label="TikTok (URL)">
              <input name="tiktok" defaultValue={brand.tiktok} className="field" />
            </Field>
            <Field label="Razón social">
              <input name="legalName" defaultValue={brand.legalName} className="field" />
            </Field>
          </div>
          <div>
            <SubmitButton>Guardar</SubmitButton>
          </div>
        </form>
      </Section>

      <Section id="bank" title="Cuenta para transferencias" hint="Se muestra al huésped (correo y «Mi viaje») cuando debe pagar por transferencia.">
        <form action={saveSettings} className="grid gap-4">
          {section("bank")}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Banco">
              <input name="bank" defaultValue={bank.bank} className="field" />
            </Field>
            <Field label="Beneficiario">
              <input name="holder" defaultValue={bank.holder} className="field" />
            </Field>
            <Field label="CLABE">
              <input name="clabe" inputMode="numeric" defaultValue={bank.clabe} className="field font-mono" />
            </Field>
            <Field label="Número de cuenta">
              <input name="account" inputMode="numeric" defaultValue={bank.account} className="field font-mono" />
            </Field>
          </div>
          <div>
            <SubmitButton>Guardar</SubmitButton>
          </div>
        </form>
      </Section>

      <Section id="policies" title="Reglas de reservación y pagos">
        <form action={saveSettings} className="grid gap-6">
          {section("policies")}
          <div>
            <Checkbox name="requireApproval" label="Las reservas del sitio llegan como solicitud y las apruebo antes de que el huésped pague" defaultChecked={policies.requireApproval} />
            <p className="mt-1 pl-6 text-xs text-muted">
              Desactívalo para reserva inmediata: las fechas se apartan al momento y el huésped paga con tarjeta (si Stripe está activo) o recibe los datos de transferencia.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Anticipo (%)" hint="Para apartar fechas. 100 = solo pago total.">
              <input name="depositPercent" inputMode="decimal" defaultValue={Math.round(policies.depositRate * 100)} className="field" />
            </Field>
            <Field label="Saldo: días antes del viaje" hint="0 = se paga al llegar.">
              <input name="balanceDueDays" type="number" min={0} defaultValue={policies.balanceDueDays} className="field" />
            </Field>
            <Field label="Anticipo solo si faltan más de (días)" hint="0 = siempre disponible.">
              <input name="depositMinDays" type="number" min={0} defaultValue={policies.depositMinDays} className="field" />
            </Field>
            <Field label="Plazo de apartado (horas)" hint="Lo que una solicitud o un pago por transferencia aparta las fechas.">
              <input name="transferHoldHours" type="number" min={1} defaultValue={policies.transferHoldHours} className="field" />
            </Field>
            <Field label="Plazo de pago con tarjeta (min)">
              <input name="cardHoldMinutes" type="number" min={31} defaultValue={policies.cardHoldMinutes} className="field" />
            </Field>
            <Field label="Cabañas: anticipación mínima (días)" hint="0 = se puede reservar para hoy.">
              <input name="stayCutoffDays" type="number" min={0} defaultValue={policies.stayCutoffDays} className="field" />
            </Field>
            <Field label="Cabañas: máximo de noches">
              <input name="maxStayNights" type="number" min={1} defaultValue={policies.maxStayNights} className="field" />
            </Field>
            <Field label="Tours: cierre de venta (días antes)">
              <input name="tourCutoffDays" type="number" min={0} defaultValue={policies.tourCutoffDays} className="field" />
            </Field>
            <Field label="Tours: «últimos lugares» desde">
              <input name="limitedThreshold" type="number" min={0} defaultValue={policies.limitedThreshold} className="field" />
            </Field>
            <Field label="IVA (%)">
              <input name="taxPercent" inputMode="decimal" defaultValue={Math.round(policies.taxRate * 100)} className="field" />
            </Field>
          </div>
          <div>
            <Checkbox name="pricesIncludeTax" label="Los precios publicados ya incluyen IVA" defaultChecked={policies.pricesIncludeTax} />
            <p className="mt-1 pl-6 text-xs text-muted">Si lo desactivas, el IVA se suma como un renglón aparte al reservar.</p>
          </div>

          <div>
            <p className="label">Cancelaciones: reembolso según los días que faltan para el viaje</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {[0, 1, 2].map((index) => (
                <div key={index} className="flex items-end gap-2 rounded-xl border border-line p-3">
                  <Field label="Desde (días antes)">
                    <input name={`tierDays_${index}`} type="number" min={0} defaultValue={tiers[index]?.minDays ?? ""} className="field" />
                  </Field>
                  <Field label="Reembolso (%)">
                    <input name={`tierRate_${index}`} inputMode="decimal" defaultValue={tiers[index] ? Math.round(tiers[index].refundRate * 100) : ""} className="field" />
                  </Field>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className="label">Cambios de fecha en tours (los hace el huésped desde «Mi viaje»)</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Cambios permitidos">
                <input name="rescheduleMax" type="number" min={0} defaultValue={policies.reschedule.maxCount} className="field" />
              </Field>
              <Field label="Hasta (días antes)">
                <input name="rescheduleMinDays" type="number" min={0} defaultValue={policies.reschedule.minDaysBefore} className="field" />
              </Field>
              <Field label="Gratis hasta (días antes)">
                <input name="rescheduleFreeDays" type="number" min={0} defaultValue={policies.reschedule.freeDaysBefore} className="field" />
              </Field>
              <Field label="Cargo después (MXN)">
                <input name="rescheduleFee" inputMode="numeric" defaultValue={policies.reschedule.fee} className="field" />
              </Field>
            </div>
          </div>
          <div>
            <SubmitButton>Guardar reglas</SubmitButton>
          </div>
        </form>
      </Section>

      <Section id="stay" title="Estancia en cabañas" hint="Horarios, depósito en garantía, amenidades y reglas que se muestran en el sitio y en los correos.">
        <form action={saveSettings} className="grid gap-4">
          {section("stay")}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Check-in">
              <input type="time" name="checkInTime" defaultValue={stay.checkInTime} className="field" />
            </Field>
            <Field label="Check-out">
              <input type="time" name="checkOutTime" defaultValue={stay.checkOutTime} className="field" />
            </Field>
            <Field label="Depósito al llegar, por cabaña (MXN)">
              <input name="securityDeposit" inputMode="numeric" defaultValue={stay.securityDeposit} className="field" />
            </Field>
          </div>
          <LocalizedField label="Amenidades" name="amenities" value={stay.amenities} multiline rows={6} hint="Una por línea." />
          <LocalizedField label="Reglas de la casa" name="rules" value={stay.rules} multiline rows={6} hint="Una por línea." />
          <div>
            <SubmitButton>Guardar</SubmitButton>
          </div>
        </form>
      </Section>

      <Section id="notifications" title="Avisos y recordatorios">
        <form action={saveSettings} className="grid gap-4">
          {section("notifications")}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Correos del equipo" hint="Reciben nuevas solicitudes, pagos, cancelaciones y mensajes. Uno por línea.">
              <textarea name="adminEmails" rows={3} defaultValue={notifications.adminEmails.join("\n")} className="field" />
            </Field>
            <Field label="Recordatorio al huésped (días antes de llegar)" hint="Separados por coma. Ejemplo: 7, 1. Vacío = sin recordatorios.">
              <input name="reminderDays" defaultValue={notifications.reminderDays.join(", ")} className="field" />
            </Field>
          </div>
          <div>
            <SubmitButton>Guardar</SubmitButton>
          </div>
        </form>
      </Section>

      <Section id="equipo" title="Equipo" hint="Personas que pueden entrar a este panel.">
        <ul className="mb-6 flex flex-col divide-y divide-line text-sm">
          {staff.map((person) => (
            <li key={person.user_id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <span>
                <span className="font-semibold">{person.name || person.email}</span>
                <span className="ml-2 text-muted">{person.email}</span>
                <span className="ml-2">
                  <Pill>{person.role === "reception" ? "Recepción" : "Administrador"}</Pill>
                </span>
              </span>
              {admin.role === "admin" && person.user_id !== admin.id && (
                <form action={removeStaff}>
                  <input type="hidden" name="userId" value={person.user_id} />
                  <SubmitButton className="text-xs text-danger underline underline-offset-4" confirm={`¿Quitar el acceso de ${person.email}?`}>
                    Quitar acceso
                  </SubmitButton>
                </form>
              )}
            </li>
          ))}
        </ul>
        <div className="grid gap-6 lg:grid-cols-2">
          {admin.role === "admin" && (
            <form action={addStaff} className="flex flex-col gap-3 rounded-xl border border-line p-4">
              <p className="text-sm font-semibold">Agregar persona</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nombre">
                  <input name="name" className="field" autoComplete="off" />
                </Field>
                <Field label="Rol">
                  <select name="role" defaultValue="reception" className="field">
                    <option value="reception">Recepción</option>
                    <option value="admin">Administrador</option>
                  </select>
                </Field>
                <Field label="Correo">
                  <input name="email" type="email" required className="field" autoComplete="off" />
                </Field>
                <Field label="Contraseña inicial" hint="Mínimo 8 caracteres.">
                  <input name="password" type="text" required minLength={8} className="field" autoComplete="off" />
                </Field>
              </div>
              <div>
                <SubmitButton className="btn btn-outline btn-sm border-line">Agregar</SubmitButton>
              </div>
            </form>
          )}
          <form action={changeMyPassword} className="flex flex-col gap-3 rounded-xl border border-line p-4">
            <p className="text-sm font-semibold">Cambiar mi contraseña</p>
            <Field label="Nueva contraseña" hint="Mínimo 8 caracteres.">
              <input name="password" type="password" required minLength={8} className="field" autoComplete="new-password" />
            </Field>
            <div>
              <SubmitButton className="btn btn-outline btn-sm border-line">Cambiar contraseña</SubmitButton>
            </div>
          </form>
        </div>
      </Section>
    </div>
  );
}
