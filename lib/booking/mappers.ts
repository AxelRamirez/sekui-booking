import { hasLocale } from "@/lib/i18n/config";
import type { Booking, BookingEvent, Departure, EmailMessage, Inquiry, Payment, Quote } from "./types";

/* Database rows (snake_case) → app objects (camelCase). */

type Row = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const int = (value: unknown): number => (typeof value === "number" ? value : Number(value) || 0);
const nullable = (value: unknown): string | null => (typeof value === "string" ? value : null);

export function toDeparture(row: Row): Departure {
  return {
    id: text(row.id),
    tourId: text(row.tour_id),
    startDate: text(row.start_date),
    endDate: text(row.end_date),
    capacity: int(row.capacity),
    blockedSpots: int(row.blocked_spots),
    pricePerPerson: int(row.price_per_person),
    isPeak: Boolean(row.is_peak),
    status: row.status === "cancelled" ? "cancelled" : "scheduled",
    notes: text(row.notes),
  };
}

export function toPayment(row: Row): Payment {
  return {
    id: text(row.id),
    bookingId: text(row.booking_id),
    purpose: row.purpose === "balance" ? "balance" : "initial",
    amount: int(row.amount),
    refundedAmount: int(row.refunded_amount),
    status: text(row.status) as Payment["status"],
    provider: text(row.provider) as Payment["provider"],
    checkoutSessionId: nullable(row.checkout_session_id),
    paymentIntentId: nullable(row.payment_intent_id),
    reference: text(row.reference),
    createdAt: text(row.created_at),
    paidAt: nullable(row.paid_at),
  };
}

function toEvent(row: Row): BookingEvent {
  return {
    at: text(row.at),
    type: text(row.type) as BookingEvent["type"],
    data: (row.data && typeof row.data === "object" ? row.data : {}) as BookingEvent["data"],
    actor: text(row.actor),
  };
}

/** Expects the row selected with `booking_cabins(cabin_id)` and `booking_events(...)`. */
export function toBooking(row: Row): Booking {
  const locale = text(row.locale);
  const cabins = Array.isArray(row.booking_cabins) ? (row.booking_cabins as Row[]) : [];
  const events = Array.isArray(row.booking_events) ? (row.booking_events as Row[]) : [];
  return {
    id: text(row.id),
    code: text(row.code),
    accessToken: text(row.access_token),
    kind: row.kind === "stay" ? "stay" : "tour",
    status: text(row.status) as Booking["status"],
    locale: hasLocale(locale) ? locale : "es",
    source: row.source === "admin" ? "admin" : "web",
    tourId: nullable(row.tour_id),
    departureId: nullable(row.departure_id),
    startDate: text(row.start_date),
    endDate: text(row.end_date),
    cabinIds: cabins.map((cabin) => text(cabin.cabin_id)),
    guests: int(row.guests),
    leadGuest: {
      firstName: text(row.first_name),
      lastName: text(row.last_name),
      email: text(row.email),
      phone: text(row.phone),
      country: text(row.country),
    },
    travelers: Array.isArray(row.travelers) ? (row.travelers as Booking["travelers"]) : [],
    notes: text(row.notes),
    internalNotes: text(row.internal_notes),
    paymentPlan: row.payment_plan === "full" ? "full" : "deposit",
    paymentMethod: row.payment_method === "card" ? "card" : "transfer",
    quote: (row.quote ?? { lines: [], total: int(row.total) }) as Quote,
    extraFees: int(row.extra_fees),
    holdExpiresAt: nullable(row.hold_expires_at),
    rescheduleCount: int(row.reschedule_count),
    history: events.map(toEvent).sort((a, b) => a.at.localeCompare(b.at)),
    createdAt: text(row.created_at),
    confirmedAt: nullable(row.confirmed_at),
    cancelledAt: nullable(row.cancelled_at),
    checkedInAt: nullable(row.checked_in_at),
    checkedOutAt: nullable(row.checked_out_at),
  };
}

export function toEmail(row: Row): EmailMessage {
  return {
    id: text(row.id),
    to: text(row.to_email),
    subject: text(row.subject),
    html: text(row.html),
    kind: text(row.kind),
    bookingId: nullable(row.booking_id),
    status: text(row.status) as EmailMessage["status"],
    error: nullable(row.error),
    createdAt: text(row.created_at),
  };
}

export function toInquiry(row: Row): Inquiry {
  const locale = text(row.locale);
  return {
    id: text(row.id),
    kind: text(row.kind) as Inquiry["kind"],
    name: text(row.name),
    email: text(row.email),
    groupSize: int(row.group_size),
    preferredDates: text(row.preferred_dates),
    message: text(row.message),
    locale: hasLocale(locale) ? locale : "es",
    status: row.status === "handled" ? "handled" : "new",
    createdAt: text(row.created_at),
  };
}
