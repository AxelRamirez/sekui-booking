import type { Cabin, Tour } from "@/lib/catalog/types";
import type { Locale } from "@/lib/i18n/config";
import type { LocalizedText } from "@/lib/i18n/localized";

/** ISO calendar date, e.g. "2026-11-05". */
export type DateString = string;
/** ISO timestamp. */
export type Timestamp = string;

/** "tour": a seat on a fixed departure. "stay": cabins by the night. */
export type BookingKind = "tour" | "stay";
export type PaymentPlan = "full" | "deposit";
export type PaymentMethod = "card" | "transfer";
/**
 * requested → (staff approve) → pending_payment → (payment) → confirmed.
 * Without approval, web bookings start at pending_payment.
 */
export type BookingStatus = "requested" | "pending_payment" | "confirmed" | "cancelled" | "expired" | "declined";
export type AvailabilityStatus = "available" | "limited" | "sold_out" | "closed";

/** A scheduled date for a tour, managed in the back office. */
export interface Departure {
  id: string;
  tourId: string;
  startDate: DateString;
  endDate: DateString;
  /** Maximum travelers for this departure. */
  capacity: number;
  /** Spots sold through other channels. */
  blockedSpots: number;
  /** MXN per person, all inclusive. */
  pricePerPerson: number;
  isPeak: boolean;
  status: "scheduled" | "cancelled";
  notes: string;
}

export interface LeadGuest {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  country: string;
}

export interface Traveler {
  fullName: string;
  dietary: string;
}

export type PriceLineKind = "base" | "cabin" | "addon" | "reschedule_fee" | "adjustment" | "tax";

export interface PriceLine {
  kind: PriceLineKind;
  /** Add-on or cabin id. */
  refId?: string;
  /** Name snapshot (add-on, cabin, custom adjustment) so old quotes render after catalog edits. */
  label?: LocalizedText;
  quantity: number;
  unitAmount: number;
  amount: number;
}

export interface Quote {
  lines: PriceLine[];
  total: number;
}

export type BookingEventType =
  | "created"
  | "approved"
  | "declined"
  | "payment_succeeded"
  | "confirmed"
  | "rescheduled"
  | "cabins_changed"
  | "cancelled"
  | "refunded"
  | "expired"
  | "reopened"
  | "hold_extended"
  | "price_adjusted"
  | "checked_in"
  | "checked_out";

export interface BookingEvent {
  at: Timestamp;
  type: BookingEventType;
  data: Record<string, string | number | boolean>;
  /** "guest", "system" or the staff member's email. */
  actor: string;
}

export interface Booking {
  id: string;
  code: string;
  accessToken: string;
  kind: BookingKind;
  status: BookingStatus;
  locale: Locale;
  source: "web" | "admin";
  tourId: string | null;
  departureId: string | null;
  /** Tours: departure and return. Stays: check-in and check-out. */
  startDate: DateString;
  endDate: DateString;
  cabinIds: string[];
  guests: number;
  leadGuest: LeadGuest;
  travelers: Traveler[];
  notes: string;
  /** Staff-only notes. */
  internalNotes: string;
  paymentPlan: PaymentPlan;
  paymentMethod: PaymentMethod;
  quote: Quote;
  /** Fees that survive reschedules (e.g. date-change fees), MXN. */
  extraFees: number;
  holdExpiresAt: Timestamp | null;
  rescheduleCount: number;
  history: BookingEvent[];
  createdAt: Timestamp;
  confirmedAt: Timestamp | null;
  cancelledAt: Timestamp | null;
  checkedInAt: Timestamp | null;
  checkedOutAt: Timestamp | null;
}

export type PaymentPurpose = "initial" | "balance";
export type PaymentStatus = "pending" | "succeeded" | "expired" | "failed";
export type PaymentProvider = "stripe" | "simulated" | "transfer" | "cash" | "other";

export interface Payment {
  id: string;
  bookingId: string;
  purpose: PaymentPurpose;
  /** MXN */
  amount: number;
  refundedAmount: number;
  status: PaymentStatus;
  provider: PaymentProvider;
  checkoutSessionId: string | null;
  paymentIntentId: string | null;
  /** Transfer reference or receipt number entered by staff. */
  reference: string;
  createdAt: Timestamp;
  paidAt: Timestamp | null;
}

/** A booking with the catalog records it points to and its payments. */
export interface BookingBundle {
  booking: Booking;
  tour: Tour | null;
  departure: Departure | null;
  cabins: Cabin[];
  payments: Payment[];
}

export interface Installment {
  key: "full" | "deposit" | "balance";
  dueDate: DateString;
  amount: number;
}

export interface EmailMessage {
  id: string;
  to: string;
  subject: string;
  html: string;
  kind: string;
  bookingId: string | null;
  /** "sent": delivered to the provider. "logged": no provider configured. */
  status: "sent" | "logged" | "failed";
  error: string | null;
  createdAt: Timestamp;
}

export type InquiryKind = "general" | "private_group" | "custom_dates";

export interface Inquiry {
  id: string;
  kind: InquiryKind;
  name: string;
  email: string;
  groupSize: number;
  preferredDates: string;
  message: string;
  locale: Locale;
  status: "new" | "handled";
  createdAt: Timestamp;
}
