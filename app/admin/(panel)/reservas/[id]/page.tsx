import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  approveRequest,
  assignTourCabins,
  cancelReservation,
  changeStayDates,
  confirmWithoutPayment,
  declineRequest,
  extendPaymentHold,
  markProgress,
  registerPayment,
  resendEmail,
  saveInternalNotes,
  setAgreedTotal,
} from "@/app/admin/actions/bookings";
import { SubmitButton } from "@/components/admin/buttons";
import { Checkbox, dateTime, dayMonth, Field, Flash, money, Pill, Section, shortDate, Skeleton, StatusBadge } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { daysBetween } from "@/lib/booking/dates";
import { getAdminBooking, type BookingView } from "@/lib/booking/service";
import type { BookingEvent, PaymentProvider, PriceLine } from "@/lib/booking/types";
import { getActiveCabins, getSettings } from "@/lib/catalog/queries";
import { listBookingEmails } from "@/lib/email/send";
import { tr } from "@/lib/i18n/localized";
import { formatClock } from "@/lib/settings/types";
import { adminPath, siteHref } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Reserva" };

export default function BookingPage({ params, searchParams }: PageProps<"/admin/reservas/[id]">) {
  return (
    <>
      <Link href={adminPath("/reservas")} className="mb-4 inline-block text-sm text-muted underline underline-offset-4">
        ← Reservas
      </Link>
      <Suspense fallback={<Skeleton rows={5} />}>
        <BookingDetail params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const PROVIDERS: Record<PaymentProvider, string> = {
  stripe: "Tarjeta (Stripe)",
  simulated: "Tarjeta (simulada)",
  transfer: "Transferencia",
  cash: "Efectivo",
  other: "Otro",
};

const EVENTS: Record<BookingEvent["type"], string> = {
  created: "Reserva creada",
  approved: "Solicitud aprobada",
  declined: "Solicitud rechazada",
  payment_succeeded: "Pago recibido",
  confirmed: "Reserva confirmada",
  rescheduled: "Fechas cambiadas",
  cabins_changed: "Cabañas cambiadas",
  cancelled: "Reserva cancelada",
  refunded: "Reembolso registrado",
  expired: "Venció el plazo de pago",
  reopened: "Apartado reactivado",
  hold_extended: "Plazo de pago extendido",
  price_adjusted: "Precio ajustado",
  checked_in: "Check-in",
  checked_out: "Check-out",
};

function eventDetail(event: BookingEvent): string {
  const { data } = event;
  const parts: string[] = [];
  if (typeof data.amount === "number") parts.push(money(data.amount));
  if (typeof data.provider === "string") parts.push(PROVIDERS[data.provider as PaymentProvider] ?? data.provider);
  if (typeof data.from === "string" && typeof data.to === "string") parts.push(`${shortDate(data.from)} → ${shortDate(data.to)}`);
  if (typeof data.total === "number") parts.push(`nuevo total ${money(data.total)}`);
  if (typeof data.hours === "number") parts.push(`+${data.hours} h`);
  if (typeof data.reason === "string") parts.push(`“${data.reason}”`);
  if (typeof data.manual === "number" && data.manual > 0) parts.push(`${money(data.manual)} por devolver manualmente`);
  if (data.conflict === true) parts.push("⚠️ posible sobreventa");
  return parts.join(" · ");
}

function lineLabel(line: PriceLine): string {
  const name = tr(line.label, "es");
  switch (line.kind) {
    case "base":
      return `Paquete todo incluido × ${line.quantity}`;
    case "cabin":
      return `${name} · ${line.quantity} noche(s)`;
    case "addon":
      return `${name} × ${line.quantity}`;
    case "reschedule_fee":
      return "Cargo por cambio de fecha";
    case "tax":
      return "IVA";
    default:
      return name || "Ajuste";
  }
}

function whatsappLink(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10) return null;
  return `https://wa.me/${digits.length === 10 ? `52${digits}` : digits}`;
}

async function BookingDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await requireStaff();
  // Reception consults bookings; only administrators change them.
  const canManage = staff.role === "admin";
  const { id } = await params;
  const [view, settings, emails, query] = await Promise.all([getAdminBooking(id), getSettings(), listBookingEmails(id), searchParams]);
  if (!view) notFound();

  const { booking, tour, cabins, payments, paid, balance, schedule, next, cancellation } = view;
  const isStay = booking.kind === "stay";
  const open = booking.status === "requested" || booking.status === "pending_payment" || booking.status === "expired";
  const closed = booking.status === "cancelled" || booking.status === "declined";
  const nights = daysBetween(booking.startDate, booking.endDate);
  const hidden = <input type="hidden" name="id" value={booking.id} />;
  const whatsapp = whatsappLink(booking.leadGuest.phone);
  const manageUrl = siteHref(`/${booking.locale}/my-trip/${booking.code}?t=${encodeURIComponent(booking.accessToken)}`);
  const adjustment = booking.quote.lines.find((line) => line.kind === "adjustment");
  const holdExpired = booking.status === "pending_payment" && !!booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= new Date();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="heading font-mono text-3xl tracking-wider">{booking.code}</h1>
        <StatusBadge status={booking.status} />
        <Pill>{isStay ? "Cabañas" : "Tour"}</Pill>
        {booking.source === "admin" && <Pill>Manual</Pill>}
        {booking.checkedInAt && !booking.checkedOutAt && <Pill tone="success">Hospedado</Pill>}
        {booking.checkedOutAt && <Pill>Check-out hecho</Pill>}
      </div>
      <Flash query={query} />
      {!canManage && (
        <p className="rounded-card border border-line bg-sunken px-4 py-3 text-sm text-muted">
          Tu cuenta es de recepción: puedes consultar esta reserva. Los cambios (aprobar, cobrar, mover fechas o cancelar) los hace un administrador.
        </p>
      )}

      {booking.status === "requested" && (
        <div className="card flex flex-col gap-4 border-warning/50 p-5">
          <p className="font-semibold">
            {canManage ? "Esta solicitud espera tu respuesta." : "Esta solicitud espera la respuesta de un administrador."}{" "}
            {booking.holdExpiresAt && new Date(booking.holdExpiresAt) > new Date()
              ? `Las fechas quedan apartadas hasta: ${dateTime(booking.holdExpiresAt)}`
              : "Su apartado ya venció: al aprobarla se revisa que las fechas sigan libres."}
          </p>
          {canManage && (
            <div className="flex flex-wrap gap-6">
              <form action={approveRequest} className="flex flex-col gap-2">
                {hidden}
                <p className="max-w-xs text-sm text-muted">
                  Al aprobar, el huésped recibe los datos de pago y tiene {settings.policies.transferHoldHours} h para pagar su anticipo.
                </p>
                <SubmitButton>Aprobar solicitud</SubmitButton>
              </form>
              <form action={declineRequest} className="flex flex-col gap-2">
                {hidden}
                <input name="reason" placeholder="Motivo (opcional, uso interno)" className="field" />
                <SubmitButton className="btn btn-outline btn-sm text-danger" confirm="¿Rechazar esta solicitud? Se avisará al huésped.">
                  Rechazar
                </SubmitButton>
              </form>
            </div>
          )}
        </div>
      )}

      {(booking.status === "pending_payment" || booking.status === "expired") && (
        <div className="card flex flex-wrap items-center justify-between gap-4 border-warning/50 p-5">
          <p className="text-sm">
            {booking.status === "expired" || holdExpired ? (
              <span className="font-semibold">El plazo de pago venció y las fechas se liberaron.</span>
            ) : (
              <>
                <span className="font-semibold">Esperando pago.</span>{" "}
                {booking.holdExpiresAt && <>Apartado hasta: {dateTime(booking.holdExpiresAt)}.</>}
              </>
            )}{" "}
            {next && <>Por cobrar ahora: {money(next.outstanding)}.</>}
          </p>
          {canManage && (
            <form action={extendPaymentHold} className="flex items-center gap-2">
              {hidden}
              <select name="hours" defaultValue="48" className="field !w-auto" aria-label="Horas">
                <option value="24">24 h</option>
                <option value="48">48 h</option>
                <option value="72">72 h</option>
                <option value="168">7 días</option>
              </select>
              <SubmitButton className="btn btn-outline btn-sm border-line">{booking.status === "expired" || holdExpired ? "Reactivar apartado" : "Extender plazo"}</SubmitButton>
            </form>
          )}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Section title={isStay ? "Estancia" : "Tour"}>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2">
                <dt className="label">{isStay ? "Cabañas" : "Tour"}</dt>
                <dd className="font-semibold">{isStay ? cabins.map((cabin) => tr(cabin.name, "es")).join(", ") : tr(tour?.name, "es")}</dd>
              </div>
              {!isStay && (
                <div className="sm:col-span-2">
                  <dt className="label">Hospedaje</dt>
                  <dd className="font-semibold">
                    {cabins.length > 0 ? cabins.map((cabin) => tr(cabin.name, "es")).join(", ") : <span className="font-normal text-muted">Sin cabañas asignadas</span>}
                  </dd>
                </div>
              )}
              <div>
                <dt className="label">{isStay ? "Llegada" : "Salida"}</dt>
                <dd className="font-semibold first-letter:uppercase">{dayMonth(booking.startDate)} {booking.startDate.slice(0, 4)}</dd>
                {isStay && <dd className="text-xs text-muted">Check-in {formatClock(settings.stay.checkInTime, "es-MX")}</dd>}
              </div>
              <div>
                <dt className="label">{isStay ? "Salida" : "Regreso"}</dt>
                <dd className="font-semibold first-letter:uppercase">{dayMonth(booking.endDate)} {booking.endDate.slice(0, 4)}</dd>
                {isStay && <dd className="text-xs text-muted">Check-out {formatClock(settings.stay.checkOutTime, "es-MX")}</dd>}
              </div>
              <div>
                <dt className="label">Personas</dt>
                <dd className="font-semibold">{booking.guests}</dd>
              </div>
              {isStay && (
                <div>
                  <dt className="label">Noches</dt>
                  <dd className="font-semibold">{nights}</dd>
                </div>
              )}
            </dl>

            {booking.status === "confirmed" && isStay && (
              <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
                {canManage && !booking.checkedInAt && (
                  <form action={markProgress}>
                    {hidden}
                    <input type="hidden" name="step" value="in" />
                    <SubmitButton className="btn btn-outline btn-sm border-line">Registrar check-in</SubmitButton>
                  </form>
                )}
                {canManage && booking.checkedInAt && !booking.checkedOutAt && (
                  <form action={markProgress}>
                    {hidden}
                    <input type="hidden" name="step" value="out" />
                    <SubmitButton className="btn btn-outline btn-sm border-line">Registrar check-out</SubmitButton>
                  </form>
                )}
                <p className="self-center text-xs text-muted">
                  Al llegar: depósito de {money(settings.stay.securityDeposit)} por cabaña o identificación oficial.
                </p>
              </div>
            )}

            {canManage && isStay && !closed && <ChangeStayForm view={view} />}
            {canManage && !isStay && !closed && nights > 0 && <TourCabinsForm view={view} />}
          </Section>

          <Section title="Huésped">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="label">Nombre</dt>
                <dd className="font-semibold">
                  {booking.leadGuest.firstName} {booking.leadGuest.lastName}
                </dd>
              </div>
              <div>
                <dt className="label">Contacto</dt>
                <dd>
                  {booking.leadGuest.email && (
                    <a href={`mailto:${booking.leadGuest.email}`} className="block underline underline-offset-4">
                      {booking.leadGuest.email}
                    </a>
                  )}
                  {booking.leadGuest.phone}
                  {whatsapp && (
                    <a href={whatsapp} target="_blank" rel="noreferrer" className="ml-2 font-semibold text-accent">
                      WhatsApp ↗
                    </a>
                  )}
                </dd>
              </div>
              {booking.travelers.length > 0 && (
                <div className="sm:col-span-2">
                  <dt className="label">Viajeros</dt>
                  <dd>
                    <ul className="divide-y divide-line">
                      {booking.travelers.map((traveler, i) => (
                        <li key={i} className="flex justify-between gap-4 py-1.5">
                          <span>{traveler.fullName}</span>
                          <span className="text-muted">{traveler.dietary}</span>
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
              )}
              {booking.notes && (
                <div className="sm:col-span-2">
                  <dt className="label">Notas del huésped</dt>
                  <dd className="text-muted">“{booking.notes}”</dd>
                </div>
              )}
            </dl>
            <p className="mt-4 border-t border-line pt-4 text-sm">
              <a href={manageUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                Ver la página del huésped ↗
              </a>
              <span className="ml-2 text-xs text-muted">(idioma: {booking.locale.toUpperCase()})</span>
            </p>
          </Section>

          <Section title="Notas internas" hint="Solo las ve el equipo.">
            {canManage ? (
              <form action={saveInternalNotes} className="flex flex-col gap-3">
                {hidden}
                <textarea name="notes" rows={3} defaultValue={booking.internalNotes} className="field" />
                <div>
                  <SubmitButton className="btn btn-outline btn-sm border-line">Guardar notas</SubmitButton>
                </div>
              </form>
            ) : (
              <p className="text-sm whitespace-pre-line text-muted">{booking.internalNotes || "Sin notas."}</p>
            )}
          </Section>

          <Section title="Actividad">
            <ol className="flex flex-col gap-3 border-l border-line pl-5 text-sm">
              {[...booking.history].reverse().map((event, i) => (
                <li key={i} className="relative">
                  <span className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full bg-accent" />
                  <span className="font-medium">{EVENTS[event.type] ?? event.type}</span>
                  {eventDetail(event) && <span className="text-muted"> · {eventDetail(event)}</span>}
                  <span className="block text-xs text-muted">
                    {dateTime(event.at)} · {event.actor === "guest" ? "huésped" : event.actor === "system" ? "sistema" : event.actor}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Section title="Precio">
            <ul className="flex flex-col gap-1.5 text-sm">
              {booking.quote.lines.map((line, i) => (
                <li key={i} className="flex justify-between gap-4">
                  <span className="text-muted">{lineLabel(line)}</span>
                  <span className="whitespace-nowrap">{money(line.amount)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-end justify-between border-t border-line pt-3">
              <span className="font-semibold">Total</span>
              <span className="heading text-2xl">{money(booking.quote.total)}</span>
            </div>
            <p className="mt-1 text-right text-xs text-muted">{settings.policies.pricesIncludeTax ? "IVA incluido" : "IVA desglosado"}</p>

            {canManage && !closed && (
              <details className="mt-4 border-t border-line pt-3">
                <summary className="cursor-pointer text-sm font-semibold select-none">Ajustar precio (paquete, descuento…)</summary>
                <form action={setAgreedTotal} className="mt-3 flex flex-col gap-3">
                  {hidden}
                  <Field
                    label={settings.policies.pricesIncludeTax ? "Total acordado (MXN)" : "Total acordado antes de IVA (MXN)"}
                    hint="Déjalo vacío para volver al precio de lista."
                  >
                    <input name="total" inputMode="numeric" placeholder={String(booking.quote.total)} className="field" />
                  </Field>
                  <Field label="Concepto">
                    <input name="label" defaultValue={adjustment ? tr(adjustment.label, "es") : "Precio de paquete"} className="field" />
                  </Field>
                  <div>
                    <SubmitButton className="btn btn-outline btn-sm border-line">Aplicar</SubmitButton>
                  </div>
                </form>
              </details>
            )}
          </Section>

          <Section title="Pagos">
            <ul className="flex flex-col gap-3 text-sm">
              {schedule.map((item) => (
                <li key={item.key} className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">{item.key === "full" ? "Pago total" : item.key === "deposit" ? "Anticipo" : "Saldo"}</p>
                    <p className="text-xs text-muted">Vence {shortDate(item.dueDate)}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">{money(item.amount)}</p>
                    {item.outstanding === 0 ? <Pill tone="success">Pagado</Pill> : <span className="text-xs text-muted">Pendiente: {money(item.outstanding)}</span>}
                  </div>
                </li>
              ))}
            </ul>
            <dl className="mt-4 grid gap-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Pagado</dt>
                <dd className="font-semibold">{money(paid)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Saldo</dt>
                <dd className="font-semibold">{balance === 0 ? "Liquidado" : money(balance)}</dd>
              </div>
            </dl>

            {payments.length > 0 && (
              <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-3 text-sm">
                {payments.map((payment) => (
                  <li key={payment.id} className="flex justify-between gap-3">
                    <span>
                      {PROVIDERS[payment.provider]}
                      {payment.reference && <span className="text-muted"> · {payment.reference}</span>}
                      <span className="block text-xs text-muted">
                        {dateTime(payment.paidAt ?? payment.createdAt)}
                        {payment.status !== "succeeded" && ` · ${payment.status === "pending" ? "en proceso" : payment.status === "failed" ? "rechazado" : "no completado"}`}
                      </span>
                    </span>
                    <span className={`whitespace-nowrap ${payment.status === "succeeded" ? "" : "text-muted line-through"}`}>
                      {money(payment.amount)}
                      {payment.refundedAmount > 0 && <span className="ml-2 text-xs text-danger">−{money(payment.refundedAmount)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {canManage && !closed && balance > 0 && (
              <form action={registerPayment} className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
                {hidden}
                <p className="text-sm font-semibold">Registrar pago recibido</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Monto (MXN)">
                    <input name="amount" inputMode="numeric" required defaultValue={next?.outstanding ?? balance} className="field" />
                  </Field>
                  <Field label="Forma de pago">
                    <select name="provider" defaultValue="transfer" className="field">
                      <option value="transfer">Transferencia</option>
                      <option value="cash">Efectivo</option>
                      <option value="other">Otro</option>
                    </select>
                  </Field>
                </div>
                <Field label="Referencia (opcional)">
                  <input name="reference" placeholder="Folio o nota del comprobante" className="field" />
                </Field>
                <div>
                  <SubmitButton>{open ? "Registrar pago y confirmar" : "Registrar pago"}</SubmitButton>
                </div>
                <p className="text-xs text-muted">El huésped recibe un correo de confirmación o de recibo de pago.</p>
              </form>
            )}

            {canManage && open && (
              <form action={confirmWithoutPayment} className="mt-4 border-t border-line pt-4">
                {hidden}
                <SubmitButton className="btn btn-outline btn-sm border-line" confirm="¿Confirmar esta reserva sin registrar un pago?">
                  Confirmar sin pago
                </SubmitButton>
              </form>
            )}
          </Section>

          <Section title="Correos" hint="Enviados sobre esta reserva.">
            {emails.length === 0 ? (
              <p className="text-sm text-muted">Aún no se ha enviado ninguno.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {emails.map((email) => (
                  <li key={email.id}>
                    {canManage ? (
                      <Link href={adminPath(`/correos/${email.id}`)} className="underline-offset-4 hover:underline">
                        {email.subject}
                      </Link>
                    ) : (
                      email.subject
                    )}
                    <span className="block text-xs text-muted">
                      {email.kind === "staff" ? "Aviso al equipo · " : ""}
                      {dateTime(email.createdAt)} · {email.status === "sent" ? "enviado" : email.status === "failed" ? "falló" : "solo registrado"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {canManage && booking.leadGuest.email && !closed && (
              <form action={resendEmail} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4">
                {hidden}
                <Field label="Reenviar" className="min-w-0 flex-1">
                  <select name="kind" defaultValue={booking.status === "confirmed" ? "confirmed" : "payment_instructions"} className="field">
                    <option value="payment_instructions">Datos de pago</option>
                    <option value="confirmed">Confirmación</option>
                    <option value="reminder">Recordatorio de llegada</option>
                    <option value="request_received">Solicitud recibida</option>
                  </select>
                </Field>
                <SubmitButton className="btn btn-outline btn-sm border-line">Enviar</SubmitButton>
              </form>
            )}
          </Section>

          {canManage && !closed && (
            <Section title="Cancelar reserva">
              <form action={cancelReservation} className="flex flex-col gap-3">
                {hidden}
                {paid > 0 && (
                  <Field
                    label="Monto a reembolsar (MXN)"
                    hint={`Pagado: ${money(paid)}. Según la política corresponde ${money(booking.status === "confirmed" ? cancellation.refundAmount : paid)}. Los pagos con tarjeta se devuelven por Stripe; transferencias y efectivo se devuelven a mano.`}
                  >
                    <input name="refund" inputMode="numeric" defaultValue={booking.status === "confirmed" ? cancellation.refundAmount : paid} className="field" />
                  </Field>
                )}
                {booking.leadGuest.email && <Checkbox name="notify" label="Avisar al huésped por correo" defaultChecked />}
                <div>
                  <SubmitButton className="btn btn-sm bg-danger text-white" confirm="¿Cancelar esta reserva? Las fechas se liberan de inmediato.">
                    Cancelar reserva
                  </SubmitButton>
                </div>
              </form>
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}

async function ChangeStayForm({ view }: { view: BookingView }) {
  const { booking } = view;
  const cabins = await getActiveCabins();
  return (
    <details className="mt-5 border-t border-line pt-4">
      <summary className="cursor-pointer text-sm font-semibold select-none">Cambiar fechas, cabañas o personas</summary>
      <form action={changeStayDates} className="mt-4 flex flex-col gap-4">
        <input type="hidden" name="id" value={booking.id} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Llegada">
            <input type="date" name="checkIn" required defaultValue={booking.startDate} className="field" />
          </Field>
          <Field label="Salida">
            <input type="date" name="checkOut" required defaultValue={booking.endDate} className="field" />
          </Field>
          <Field label="Personas">
            <input type="number" name="guests" min={1} required defaultValue={booking.guests} className="field" />
          </Field>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {cabins.map((cabin) => (
            <Checkbox key={cabin.id} name="cabins" value={cabin.id} label={`${tr(cabin.name, "es")} (${cabin.capacity})`} defaultChecked={booking.cabinIds.includes(cabin.id)} />
          ))}
        </div>
        {booking.leadGuest.email && <Checkbox name="notify" label="Avisar al huésped por correo" />}
        <p className="text-xs text-muted">
          Las cabañas se vuelven a cotizar con las tarifas de las nuevas fechas; extras y ajustes de precio se conservan. Se valida la disponibilidad al guardar.
        </p>
        <div>
          <SubmitButton className="btn btn-outline btn-sm border-line">Guardar cambios</SubmitButton>
        </div>
      </form>
    </details>
  );
}

/** Tours sleep in the cabins of their location; staff can move the group to other cabins. */
async function TourCabinsForm({ view }: { view: BookingView }) {
  const { booking, tour } = view;
  const cabins = await getActiveCabins(tour?.location);
  if (cabins.length === 0) return null;
  return (
    <details className="mt-5 border-t border-line pt-4">
      <summary className="cursor-pointer text-sm font-semibold select-none">Cambiar cabañas del grupo</summary>
      <form action={assignTourCabins} className="mt-4 flex flex-col gap-4">
        <input type="hidden" name="id" value={booking.id} />
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {cabins.map((cabin) => (
            <Checkbox key={cabin.id} name="cabins" value={cabin.id} label={`${tr(cabin.name, "es")} (${cabin.capacity})`} defaultChecked={booking.cabinIds.includes(cabin.id)} />
          ))}
        </div>
        <p className="text-xs text-muted">
          Las cabañas quedan ocupadas durante las noches del tour y dejan de ofrecerse para estancias. Se valida que estén libres al guardar; sin ninguna marcada, el
          grupo no ocupa cabañas.
        </p>
        <div>
          <SubmitButton className="btn btn-outline btn-sm border-line">Guardar cabañas</SubmitButton>
        </div>
      </form>
    </details>
  );
}
