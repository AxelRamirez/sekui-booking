import "server-only";
import { adminUrl } from "@/lib/admin/paths";
import { notifyStaff, sendBookingEmail, siteUrl } from "@/lib/email/send";
import { formatDateRange, formatMoney } from "@/lib/i18n/format";
import { tr } from "@/lib/i18n/localized";
import { isCardPaymentAvailable } from "@/lib/payments/provider";
import type { PaymentOutcome } from "./service";
import type { BookingBundle } from "./types";

/* Who gets told what when a booking changes: the guest in their language, staff in Spanish. */

function describe(bundle: BookingBundle): string {
  const { booking, tour, cabins } = bundle;
  const what = booking.kind === "stay" ? `Estancia (${cabins.map((cabin) => tr(cabin.name, "es")).join(", ")})` : `Tour ${tr(tour?.name, "es")}`;
  return `${what} · ${formatDateRange(booking.startDate, booking.endDate, "es")} · ${booking.guests} persona(s) · ${formatMoney(booking.quote.total, "es")}`;
}

function staffLink(bundle: BookingBundle, origin?: string) {
  return { href: adminUrl(`/reservas/${bundle.booking.id}`, origin ?? siteUrl()), label: "Abrir en el panel" };
}

function guestLine(bundle: BookingBundle): string {
  const { leadGuest } = bundle.booking;
  return `${leadGuest.firstName} ${leadGuest.lastName} · ${leadGuest.email} · ${leadGuest.phone}`.trim();
}

/** A guest just booked on the website (card payments are announced once paid). */
export async function notifyBookingCreated(bundle: BookingBundle, origin?: string): Promise<void> {
  const { booking } = bundle;
  if (booking.status === "requested") {
    await sendBookingEmail("request_received", bundle, { origin });
    await notifyStaff({
      subject: `Nueva solicitud de reserva · ${booking.code}`,
      lines: ["Hay una nueva solicitud por aprobar.", describe(bundle), guestLine(bundle), booking.notes ? `Notas: ${booking.notes}` : ""].filter(Boolean),
      link: staffLink(bundle, origin),
      bookingId: booking.id,
    });
  } else if (booking.status === "pending_payment" && booking.paymentMethod === "transfer") {
    await sendBookingEmail("payment_instructions", bundle, { origin, cardAvailable: isCardPaymentAvailable() });
    await notifyStaff({
      subject: `Nueva reserva en espera de transferencia · ${booking.code}`,
      lines: ["Un huésped reservó y pagará por transferencia.", describe(bundle), guestLine(bundle)],
      link: staffLink(bundle, origin),
      bookingId: booking.id,
    });
  }
}

export async function notifyApproved(bundle: BookingBundle, origin?: string): Promise<void> {
  await sendBookingEmail("payment_instructions", bundle, { origin, cardAvailable: isCardPaymentAvailable() });
}

export async function notifyDeclined(bundle: BookingBundle, origin?: string): Promise<void> {
  await sendBookingEmail("declined", bundle, { origin });
}

/** Sends the right email after a successful payment (once). */
export async function notifyPayment(outcome: PaymentOutcome | null, origin?: string): Promise<void> {
  if (!outcome || outcome.alreadyProcessed) return;
  const { bundle, payment } = outcome;
  await sendBookingEmail(outcome.newlyConfirmed ? "confirmed" : "payment", bundle, { amount: payment.amount, origin });
  await notifyStaff({
    subject: `${outcome.conflict ? "⚠️ Revisar: " : ""}Pago recibido · ${bundle.booking.code}`,
    lines: [
      `Se registró un pago de ${formatMoney(payment.amount, "es")} (${payment.provider}).`,
      describe(bundle),
      guestLine(bundle),
      outcome.conflict ? "El apartado había vencido y el espacio se vendió a alguien más: hay una sobreventa por resolver." : "",
    ].filter(Boolean),
    link: staffLink(bundle, origin),
    bookingId: bundle.booking.id,
  });
}

export async function notifyConfirmed(bundle: BookingBundle, origin?: string): Promise<void> {
  await sendBookingEmail("confirmed", bundle, { origin });
}

export async function notifyRescheduled(bundle: BookingBundle, origin?: string, byGuest = true): Promise<void> {
  await sendBookingEmail("rescheduled", bundle, { origin });
  if (byGuest) {
    await notifyStaff({
      subject: `Cambio de fecha · ${bundle.booking.code}`,
      lines: ["El huésped cambió su salida.", describe(bundle), guestLine(bundle)],
      link: staffLink(bundle, origin),
      bookingId: bundle.booking.id,
    });
  }
}

export async function notifyCancelled(bundle: BookingBundle, refundTotal: number, manualRefund: number, origin?: string, byGuest = true): Promise<void> {
  await sendBookingEmail("cancelled", bundle, { amount: refundTotal, origin });
  if (byGuest) {
    await notifyStaff({
      subject: `Reserva cancelada por el huésped · ${bundle.booking.code}`,
      lines: [
        describe(bundle),
        guestLine(bundle),
        refundTotal > 0 ? `Reembolso según política: ${formatMoney(refundTotal, "es")}.` : "Sin reembolso según la política.",
        manualRefund > 0 ? `Hay que devolver ${formatMoney(manualRefund, "es")} manualmente (pagos por transferencia o efectivo).` : "",
      ].filter(Boolean),
      link: staffLink(bundle, origin),
      bookingId: bundle.booking.id,
    });
  }
}
