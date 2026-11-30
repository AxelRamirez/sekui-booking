"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { isDateString } from "@/lib/booking/dates";
import { notifyBookingCreated, notifyCancelled, notifyPayment, notifyRescheduled } from "@/lib/booking/notify";
import {
  cancelBooking,
  createFollowUpPayment,
  createStayBooking,
  createTourBooking,
  getPaymentContext,
  lookupBooking,
  markPaymentClosed,
  markPaymentSucceeded,
  rescheduleBooking,
  type CreateBookingResult,
} from "@/lib/booking/service";
import { getSettings } from "@/lib/catalog/queries";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { dictionaryFor } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/format";
import { localePath, routes } from "@/lib/i18n/paths";
import { beginCheckout, executeRefunds } from "@/lib/payments/checkout";
import { isCardPaymentAvailable, isSimulatedCheckoutAllowed } from "@/lib/payments/provider";
import { requestOrigin } from "@/lib/request-origin";
import type { FormState } from "./form-state";

function localeFrom(formData: FormData): Locale {
  const value = String(formData.get("locale") ?? "");
  return hasLocale(value) ? value : "en";
}

const MAX_TRAVELERS = 40;
const text = (max = 120) => z.string().trim().min(1).max(max);

const guestFields = {
  guests: z.coerce.number().int().min(1).max(MAX_TRAVELERS),
  addonIds: z.array(z.uuid()),
  firstName: text(),
  lastName: text(),
  email: z.email(),
  phone: text(40),
  country: text(60),
  notes: z.string().trim().max(1000),
  paymentPlan: z.enum(["full", "deposit"]),
  paymentMethod: z.enum(["card", "transfer"]),
  terms: z.literal("on"),
};

const tourSchema = z
  .object({
    ...guestFields,
    departureId: z.uuid(),
    travelers: z.array(z.object({ fullName: text(), dietary: z.string().trim().max(200) })),
  })
  .refine((data) => data.travelers.length === data.guests, { path: ["travelers"] });

const staySchema = z.object({
  ...guestFields,
  checkIn: z.string().refine(isDateString),
  checkOut: z.string().refine(isDateString),
  cabinIds: z.array(z.uuid()).min(1).max(20),
});

function guestInput(formData: FormData) {
  return {
    guests: formData.get("guests"),
    addonIds: formData.getAll("addons"),
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    email: formData.get("email"),
    phone: formData.get("phone"),
    country: formData.get("country"),
    notes: formData.get("notes") ?? "",
    paymentPlan: formData.get("paymentPlan"),
    paymentMethod: formData.get("paymentMethod") ?? "transfer",
    terms: formData.get("terms"),
  };
}

function validationErrors(issues: { path: PropertyKey[] }[], locale: Locale): FormState {
  const t = dictionaryFor(locale);
  const messages: Record<string, string> = {
    email: t.booking.errors.email,
    terms: t.booking.errors.terms,
    travelers: t.booking.errors.travelers,
    cabinIds: t.stay.selectCabin,
  };
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const field = String(issue.path[0]);
    fieldErrors[field] = messages[field] ?? t.booking.errors.required;
  }
  return { status: "error", message: t.common.genericError, fieldErrors };
}

/** Sends the guest where their new booking continues: checkout, or their trip page. */
async function continueBooking(result: CreateBookingResult, locale: Locale, kind: "tour" | "stay"): Promise<FormState> {
  const t = dictionaryFor(locale);
  if (!result.ok) {
    const { policies } = await getSettings();
    const template = kind === "stay" && result.reason === "unavailable" ? t.booking.stayUnavailable : t.booking.failures[result.reason];
    return {
      status: "error",
      message: fill(template, { count: result.spotsLeft ?? result.minNights ?? 0, days: policies.depositMinDays }),
    };
  }

  const { bundle, payment } = result;
  const origin = await requestOrigin();
  const manage = localePath(locale, routes.manageTrip(bundle.booking.code, bundle.booking.accessToken));

  if (!payment) {
    after(() => notifyBookingCreated(bundle, origin));
    redirect(`${manage}&notice=${bundle.booking.status === "requested" ? "requested" : "held"}`);
  }

  let checkoutUrl: string;
  try {
    checkoutUrl = await beginCheckout({ bundle, payment, origin });
  } catch (error) {
    console.error("[checkout] failed to start", error);
    return { status: "error", message: t.common.genericError };
  }
  redirect(checkoutUrl);
}

export async function startBooking(_prev: FormState, formData: FormData): Promise<FormState> {
  const locale = localeFrom(formData);
  const guests = Number(formData.get("guests"));

  const parsed = tourSchema.safeParse({
    ...guestInput(formData),
    departureId: formData.get("departureId"),
    travelers: Array.from({ length: Number.isFinite(guests) ? Math.min(Math.max(guests, 0), MAX_TRAVELERS) : 0 }, (_, i) => ({
      fullName: formData.get(`traveler_${i}`) ?? "",
      dietary: formData.get(`dietary_${i}`) ?? "",
    })),
  });
  if (!parsed.success) return validationErrors(parsed.error.issues, locale);

  const input = parsed.data;
  const result = await createTourBooking(
    {
      departureId: input.departureId,
      guests: input.guests,
      addonIds: input.addonIds,
      leadGuest: { firstName: input.firstName, lastName: input.lastName, email: input.email.toLowerCase(), phone: input.phone, country: input.country },
      travelers: input.travelers,
      notes: input.notes,
      paymentPlan: input.paymentPlan,
      paymentMethod: input.paymentMethod,
      locale,
    },
    isCardPaymentAvailable(),
  );
  return continueBooking(result, locale, "tour");
}

export async function startStayBooking(_prev: FormState, formData: FormData): Promise<FormState> {
  const locale = localeFrom(formData);
  const parsed = staySchema.safeParse({
    ...guestInput(formData),
    checkIn: formData.get("checkIn"),
    checkOut: formData.get("checkOut"),
    cabinIds: formData.getAll("cabins"),
  });
  if (!parsed.success) return validationErrors(parsed.error.issues, locale);

  const input = parsed.data;
  const result = await createStayBooking(
    {
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      cabinIds: input.cabinIds,
      guests: input.guests,
      addonIds: input.addonIds,
      leadGuest: { firstName: input.firstName, lastName: input.lastName, email: input.email.toLowerCase(), phone: input.phone, country: input.country },
      travelers: [],
      notes: input.notes,
      paymentPlan: input.paymentPlan,
      paymentMethod: input.paymentMethod,
      locale,
    },
    isCardPaymentAvailable(),
  );
  return continueBooking(result, locale, "stay");
}

// ─── My trip ────────────────────────────────────────────────────────────────

export async function findMyTrip(_prev: FormState, formData: FormData): Promise<FormState> {
  const locale = localeFrom(formData);
  const found = await lookupBooking(String(formData.get("code") ?? ""), String(formData.get("email") ?? ""));
  if (!found) return { status: "error", message: dictionaryFor(locale).myTrip.lookup.notFound };
  redirect(localePath(locale, routes.manageTrip(found.code, found.token)));
}

/** Pays the next installment by card: the deposit of an unpaid booking, or the balance. */
export async function payOutstanding(formData: FormData): Promise<void> {
  const locale = localeFrom(formData);
  const code = String(formData.get("code"));
  const token = String(formData.get("token"));
  const manage = localePath(locale, routes.manageTrip(code, token));
  if (!isCardPaymentAvailable()) redirect(`${manage}&error=card_unavailable`);

  const result = await createFollowUpPayment(code, token);
  if (!result.ok) redirect(`${manage}&error=${result.reason}`);

  const url = await beginCheckout({ bundle: result.bundle, payment: result.payment, origin: await requestOrigin() });
  redirect(url);
}

export async function confirmReschedule(formData: FormData): Promise<void> {
  const locale = localeFrom(formData);
  const code = String(formData.get("code"));
  const token = String(formData.get("token"));
  const result = await rescheduleBooking(code, token, String(formData.get("departureId")));
  const manage = localePath(locale, routes.manageTrip(code, token));
  if (!result.ok) redirect(`${manage}&error=${result.reason}`);

  await executeRefunds(code, result.refunds);
  const origin = await requestOrigin();
  after(() => notifyRescheduled(result.bundle, origin));
  redirect(`${manage}&notice=rescheduled`);
}

export async function confirmCancellation(formData: FormData): Promise<void> {
  const locale = localeFrom(formData);
  const code = String(formData.get("code"));
  const token = String(formData.get("token"));
  const result = await cancelBooking(code, token);
  const manage = localePath(locale, routes.manageTrip(code, token));
  if (!result.ok) redirect(`${manage}&error=${result.reason}`);

  await executeRefunds(code, result.refunds);
  const origin = await requestOrigin();
  const manualRefund = result.refunds.filter((refund) => refund.provider !== "stripe").reduce((sum, refund) => sum + refund.amount, 0);
  after(() => notifyCancelled(result.bundle, result.refundTotal, manualRefund, origin));
  redirect(`${manage}&notice=cancelled`);
}

// ─── Simulated checkout (development only) ──────────────────────────────────

export async function completeSimulatedPayment(formData: FormData): Promise<void> {
  const locale = localeFrom(formData);
  const paymentId = String(formData.get("paymentId"));
  const outcome = formData.get("outcome") === "decline" ? "decline" : "pay";
  const context = await getPaymentContext(paymentId);

  if (!isSimulatedCheckoutAllowed() || !context || context.payment.provider !== "simulated" || context.payment.status !== "pending") {
    redirect(localePath(locale, routes.myTrip));
  }

  if (outcome === "decline") {
    await markPaymentClosed(paymentId, "failed");
  } else {
    await notifyPayment(await markPaymentSucceeded(paymentId, null), await requestOrigin());
  }
  redirect(localePath(locale, `/booking/confirmation?payment=${paymentId}`));
}
