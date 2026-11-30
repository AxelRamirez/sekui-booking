"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireAdmin, requireStaff } from "@/lib/admin/auth";
import { bool, date, int, str, strList } from "@/lib/admin/forms";
import { notifyApproved, notifyCancelled, notifyConfirmed, notifyDeclined, notifyPayment, notifyRescheduled } from "@/lib/booking/notify";
import {
  adjustBookingPrice,
  approveBooking,
  cancelBookingAsStaff,
  changeStay,
  changeTourCabins,
  confirmBooking,
  createStayBooking,
  createTourBooking,
  declineBooking,
  extendHold,
  getBundleById,
  markStayProgress,
  recordPayment,
  updateInternalNotes,
  type CreateBookingResult,
} from "@/lib/booking/service";
import type { PaymentPlan, Quote } from "@/lib/booking/types";
import { sendBookingEmail, type BookingEmailKind } from "@/lib/email/send";
import { hasLocale } from "@/lib/i18n/config";
import { executeRefunds } from "@/lib/payments/checkout";
import { isCardPaymentAvailable } from "@/lib/payments/provider";
import { requestOrigin } from "@/lib/request-origin";
import { adminPath } from "@/lib/admin/paths";

const detail = (id: string) => adminPath(`/reservas/${id}`);

/** Price before staff adjustments and added tax: what an agreed total is compared against. */
function listPrice(quote: Quote): number {
  return quote.lines.filter((line) => line.kind !== "adjustment" && line.kind !== "tax").reduce((sum, line) => sum + line.amount, 0);
}

function back(id: string, result: { ok: boolean; reason?: string }, okKey: string): never {
  redirect(result.ok ? `${detail(id)}?ok=${okKey}` : `${detail(id)}?error=${result.reason ?? "failed"}`);
}

export async function approveRequest(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(formData, "id");
  const result = await approveBooking(id, admin.email);
  if (result.ok) {
    const origin = await requestOrigin();
    after(() => notifyApproved(result.bundle, origin));
  }
  back(id, result, "approved");
}

export async function declineRequest(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(formData, "id");
  const result = await declineBooking(id, admin.email, str(formData, "reason", 300));
  if (result.ok) {
    const origin = await requestOrigin();
    after(() => notifyDeclined(result.bundle, origin));
  }
  back(id, result, "declined");
}

export async function confirmWithoutPayment(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(formData, "id");
  const result = await confirmBooking(id, admin.email);
  if (result.ok) {
    const origin = await requestOrigin();
    after(() => notifyConfirmed(result.bundle, origin));
  }
  back(id, result, "confirmed");
}

export async function registerPayment(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(formData, "id");
  const amount = int(formData, "amount");
  const provider = str(formData, "provider");
  if (amount <= 0) redirect(`${detail(id)}?error=invalid`);

  const outcome = await recordPayment(
    id,
    { amount, provider: provider === "cash" || provider === "other" ? provider : "transfer", reference: str(formData, "reference", 120) },
    admin.email,
  );
  if (!outcome) redirect(`${detail(id)}?error=not_allowed`);
  const origin = await requestOrigin();
  after(() => notifyPayment(outcome, origin));
  redirect(outcome.conflict ? `${detail(id)}?error=conflict` : `${detail(id)}?ok=paid`);
}

export async function cancelReservation(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(formData, "id");
  const result = await cancelBookingAsStaff(id, int(formData, "refund"), admin.email);
  if (result.ok) {
    await executeRefunds(result.bundle.booking.code, result.refunds);
    if (bool(formData, "notify")) {
      const origin = await requestOrigin();
      after(() => notifyCancelled(result.bundle, result.refundTotal, 0, origin, false));
    }
  }
  back(id, result, "cancelled");
}

export async function extendPaymentHold(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(formData, "id");
  const hours = Math.min(Math.max(int(formData, "hours", 24), 1), 24 * 30);
  back(id, await extendHold(id, hours, admin.email), "extended");
}

export async function markProgress(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(formData, "id");
  back(id, await markStayProgress(id, str(formData, "step") === "out" ? "out" : "in", admin.email), "changed");
}

export async function saveInternalNotes(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  await updateInternalNotes(id, str(formData, "notes", 4000));
  redirect(`${detail(id)}?ok=saved`);
}

/** Sets the agreed total for a booking (group packages, courtesy discounts…). */
export async function setAgreedTotal(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(formData, "id");
  const bundle = await getBundleById(id);
  if (!bundle) redirect(adminPath("/reservas?error=not_found"));

  const listTotal = listPrice(bundle.booking.quote);
  const raw = str(formData, "total");
  // Empty total removes the adjustment and returns to list prices.
  const adjustment = raw === "" ? null : { label: str(formData, "label", 80) || "Ajuste de precio", amount: int(formData, "total") - listTotal };
  back(id, await adjustBookingPrice(id, adjustment, admin.email), "changed");
}

export async function changeStayDates(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(formData, "id");
  const checkIn = date(formData, "checkIn");
  const checkOut = date(formData, "checkOut");
  const cabinIds = strList(formData, "cabins");
  if (!checkIn || !checkOut || cabinIds.length === 0) redirect(`${detail(id)}?error=invalid`);

  const result = await changeStay(id, { checkIn, checkOut, cabinIds, guests: Math.max(1, int(formData, "guests", 1)) }, admin.email);
  if (result.ok && bool(formData, "notify")) {
    const origin = await requestOrigin();
    after(() => notifyRescheduled(result.bundle, origin, false));
  }
  back(id, result, "changed");
}

export async function assignTourCabins(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(formData, "id");
  back(id, await changeTourCabins(id, strList(formData, "cabins"), admin.email), "changed");
}

const RESENDABLE: BookingEmailKind[] = ["request_received", "payment_instructions", "confirmed", "reminder"];

export async function resendEmail(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  const kind = str(formData, "kind") as BookingEmailKind;
  const bundle = await getBundleById(id);
  if (!bundle || !RESENDABLE.includes(kind)) redirect(`${detail(id)}?error=invalid`);
  await sendBookingEmail(kind, bundle, { origin: await requestOrigin(), cardAvailable: isCardPaymentAvailable() });
  redirect(`${detail(id)}?ok=sent`);
}

/** A booking taken by staff (WhatsApp, phone, walk-in). */
export async function createReservation(formData: FormData): Promise<void> {
  // The one change reception may make; every other action here is for administrators.
  const admin = await requireStaff();
  const kind = str(formData, "kind") === "tour" ? "tour" : "stay";
  const locale = str(formData, "locale");
  const plan: PaymentPlan = str(formData, "paymentPlan") === "full" ? "full" : "deposit";
  const status = str(formData, "status") === "confirmed" ? "confirmed" : "pending_payment";
  const params = new URLSearchParams();
  for (const key of ["kind", "in", "out", "tour"]) if (formData.get(key)) params.set(key, String(formData.get(key)));
  const formUrl = adminPath(`/reservas/nueva?${params}`);

  const base = {
    guests: Math.max(1, int(formData, "guests", 1)),
    addonIds: strList(formData, "addons"),
    leadGuest: {
      firstName: str(formData, "firstName", 120),
      lastName: str(formData, "lastName", 120),
      email: str(formData, "email", 200).toLowerCase(),
      phone: str(formData, "phone", 40),
      country: str(formData, "country", 60) || "MX",
    },
    travelers: [],
    notes: str(formData, "notes", 1000),
    paymentPlan: plan,
    paymentMethod: "transfer" as const,
    locale: hasLocale(locale) ? locale : ("es" as const),
    staff: { actor: admin.email, status, adjustment: null, internalNotes: str(formData, "internalNotes", 4000) } as const,
  };
  if (!base.leadGuest.firstName) redirect(`${formUrl}&error=invalid`);

  let result: CreateBookingResult;
  if (kind === "stay") {
    const checkIn = date(formData, "in");
    const checkOut = date(formData, "out");
    const cabinIds = strList(formData, "cabins");
    if (!checkIn || !checkOut || cabinIds.length === 0) redirect(`${formUrl}&error=invalid`);
    result = await createStayBooking({ ...base, checkIn, checkOut, cabinIds }, false);
  } else {
    result = await createTourBooking({ ...base, departureId: str(formData, "departureId") }, false);
  }
  if (!result.ok) redirect(`${formUrl}&error=${result.reason}`);

  let bundle = result.bundle;
  const id = bundle.booking.id;

  // Agreed price for the whole booking, when it differs from list prices.
  const agreed = str(formData, "agreedTotal");
  const listTotal = listPrice(bundle.booking.quote);
  if (agreed !== "" && int(formData, "agreedTotal") !== listTotal) {
    const adjusted = await adjustBookingPrice(id, { label: "Precio acordado", amount: int(formData, "agreedTotal") - listTotal }, admin.email);
    if (adjusted.ok) bundle = adjusted.bundle;
  }

  const paid = int(formData, "payAmount");
  const provider = str(formData, "payProvider");
  const origin = await requestOrigin();
  const wantsEmail = bool(formData, "notify") && Boolean(bundle.booking.leadGuest.email);

  if (paid > 0) {
    const outcome = await recordPayment(
      id,
      { amount: paid, provider: provider === "cash" || provider === "other" ? provider : "transfer", reference: str(formData, "payReference", 120) },
      admin.email,
    );
    if (outcome && wantsEmail) after(() => sendBookingEmail("confirmed", outcome.bundle, { origin }));
  } else if (wantsEmail) {
    const current = bundle;
    after(() =>
      sendBookingEmail(current.booking.status === "confirmed" ? "confirmed" : "payment_instructions", current, {
        origin,
        cardAvailable: isCardPaymentAvailable(),
      }),
    );
  }
  redirect(`${detail(id)}?ok=created`);
}
