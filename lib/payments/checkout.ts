import "server-only";
import { notifyPayment } from "@/lib/booking/notify";
import {
  attachCheckoutSession,
  markPaymentClosed,
  markPaymentSucceeded,
  type RefundInstruction,
} from "@/lib/booking/service";
import type { BookingBundle, Payment } from "@/lib/booking/types";
import { getSettings } from "@/lib/catalog/queries";
import { dictionaryFor } from "@/lib/i18n/dictionaries";
import { formatDateRange, plural } from "@/lib/i18n/format";
import { tr } from "@/lib/i18n/localized";
import { createCheckoutSession, isStripeEnabled, refundProviderPayment, retrieveCheckoutStatus } from "./provider";

/** Opens a hosted checkout (Stripe or simulated) for a pending payment and returns its URL. */
export async function beginCheckout(input: { bundle: BookingBundle; payment: Payment; origin: string }): Promise<string> {
  const { bundle, payment, origin } = input;
  const { booking, tour } = bundle;
  const locale = booking.locale;
  const t = dictionaryFor(locale);
  const settings = await getSettings();
  const manageUrl = `${origin}/${locale}/my-trip/${booking.code}?t=${encodeURIComponent(booking.accessToken)}`;
  const title = booking.kind === "stay" ? t.stay.summaryTitle : tr(tour?.name, locale);
  const people = plural(booking.kind === "stay" ? t.common.guests : t.common.travelers, booking.guests, locale);
  const installment = payment.purpose === "balance" ? "balance" : booking.paymentPlan === "deposit" ? "deposit" : "full";

  const result = await createCheckoutSession({
    paymentId: payment.id,
    bookingCode: booking.code,
    amount: payment.amount,
    customerEmail: booking.leadGuest.email,
    productName: `${settings.brand.name} · ${title} · ${booking.code}`,
    productDescription: `${formatDateRange(booking.startDate, booking.endDate, locale)} · ${people} · ${t.myTrip.installments[installment]}`,
    locale,
    holdMinutes: settings.policies.cardHoldMinutes,
    successUrl: `${origin}/${locale}/booking/confirmation?payment=${payment.id}`,
    cancelUrl: `${manageUrl}&canceled=1`,
  });

  await attachCheckoutSession(payment.id, result.provider, result.sessionId);
  return result.url;
}

/** Pulls the latest status of a Stripe Checkout Session into our records. */
export async function syncCheckoutSession(sessionId: string, origin?: string): Promise<void> {
  if (!isStripeEnabled()) return;
  const status = await retrieveCheckoutStatus(sessionId);
  if (!status.paymentId) return;
  if (status.paid) {
    await notifyPayment(await markPaymentSucceeded(status.paymentId, status.paymentIntentId), origin);
  } else if (status.expired) {
    await markPaymentClosed(status.paymentId, "expired");
  }
}

export async function executeRefunds(bookingCode: string, refunds: RefundInstruction[]): Promise<void> {
  for (const refund of refunds) {
    try {
      await refundProviderPayment({ ...refund, bookingCode });
    } catch (error) {
      // Recorded in our ledger already; surface for manual follow-up.
      console.error(`[refund] ${bookingCode} ${refund.paymentId} failed`, error);
    }
  }
}
