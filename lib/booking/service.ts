import "server-only";
import { randomBytes } from "node:crypto";
import { toCabinDay } from "@/lib/catalog/mappers";
import { getCatalog, getSettings } from "@/lib/catalog/queries";
import type { Addon, Cabin, CabinDay, Catalog, Tour } from "@/lib/catalog/types";
import type { Locale } from "@/lib/i18n/config";
import type { Policies, Settings } from "@/lib/settings/types";
import { db, unwrap } from "@/lib/supabase/admin";
import {
  allocateCabins,
  describeAvailability,
  holdsInventory,
  isBookable,
  isCabinFree,
  isOpen,
  type DepartureAvailability,
  type OccupiedRange,
} from "./availability";
import { addDays, daysBetween, daysUntil, isDateString, monthRange, todayString } from "./dates";
import { toBooking, toDeparture, toInquiry, toPayment } from "./mappers";
import {
  minNightsFor,
  quoteStay,
  quoteTour,
  requoteTour,
  stayRates,
  withAdjustment,
  type Adjustment,
  type NightRate,
  type TaxRule,
} from "./pricing";
import { cancellationQuote, rescheduleEligibility } from "./rules";
import { amountPaid, availablePlans, buildSchedule, nextInstallment, scheduleProgress } from "./schedule";
import type {
  Booking,
  BookingBundle,
  BookingKind,
  BookingStatus,
  Departure,
  Inquiry,
  LeadGuest,
  Payment,
  PaymentMethod,
  PaymentPlan,
  PaymentProvider,
  PaymentPurpose,
  Quote,
  Traveler,
} from "./types";

type Row = Record<string, unknown>;

const BOOKING_SELECT = "*, booking_cabins(cabin_id), booking_events(at, type, data, actor), payments(*), departure:departures(*)";
const ACTIVE_STATUSES: BookingStatus[] = ["requested", "pending_payment", "confirmed"];
const PAGE_SIZE = 1000;

export const taxRule = (policies: Policies): TaxRule => ({ rate: policies.taxRate, included: policies.pricesIncludeTax });

function toBundle(row: Row, catalog: Catalog): BookingBundle {
  const booking = toBooking(row);
  const payments = (Array.isArray(row.payments) ? (row.payments as Row[]) : []).map(toPayment);
  return {
    booking,
    tour: catalog.tours.find((tour) => tour.id === booking.tourId) ?? null,
    departure: row.departure ? toDeparture(row.departure as Row) : null,
    cabins: booking.cabinIds.map((id) => catalog.cabins.find((cabin) => cabin.id === id)).filter((cabin): cabin is Cabin => !!cabin),
    payments: payments.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
}

export async function getBundleById(id: string): Promise<BookingBundle | null> {
  const row = unwrap(await db().from("bookings").select(BOOKING_SELECT).eq("id", id).maybeSingle(), "booking");
  return row ? toBundle(row as Row, await getCatalog()) : null;
}

async function getBundleByCode(code: string, token: string): Promise<BookingBundle | null> {
  if (!code || !token) return null;
  const row = unwrap(
    await db().from("bookings").select(BOOKING_SELECT).eq("code", code).eq("access_token", token).maybeSingle(),
    "booking by code",
  );
  return row ? toBundle(row as Row, await getCatalog()) : null;
}

function scheduleFor(booking: Booking, policies: Policies) {
  return buildSchedule({
    plan: booking.paymentPlan,
    total: booking.quote.total,
    bookedOn: todayString(new Date(booking.createdAt)),
    startDate: booking.startDate,
    policies,
  });
}

async function logEvent(bookingId: string, type: string, actor: string, data: Record<string, unknown> = {}): Promise<void> {
  unwrap(await db().from("booking_events").insert({ booking_id: bookingId, type, actor, data }), "log event");
}

// ─── Tours: departures & availability ───────────────────────────────────────

/** Travelers per departure on bookings that currently hold spots. */
async function bookedByDeparture(from: string, excludeBookingId?: string): Promise<Map<string, number>> {
  const rows = unwrap(
    await db()
      .from("bookings")
      .select("id, departure_id, guests, status, hold_expires_at")
      .eq("kind", "tour")
      .gte("start_date", from)
      .in("status", ACTIVE_STATUSES),
    "tour bookings",
  ) as Row[];
  const now = new Date();
  const booked = new Map<string, number>();
  for (const row of rows) {
    if (row.id === excludeBookingId) continue;
    if (!holdsInventory({ status: row.status as BookingStatus, holdExpiresAt: (row.hold_expires_at as string | null) ?? null }, now)) continue;
    const key = String(row.departure_id);
    booked.set(key, (booked.get(key) ?? 0) + Number(row.guests));
  }
  return booked;
}

export interface DepartureFilter {
  /** "YYYY-MM" */
  month?: string | null;
  tourId?: string | null;
  /** Back office: drafts, cancelled departures and past dates too. */
  includeAll?: boolean;
  from?: string;
  excludeBookingId?: string;
}

/** Departures with live availability. Public calls only see scheduled dates of published tours. */
export async function listDepartures(filter: DepartureFilter = {}): Promise<DepartureAvailability[]> {
  const now = new Date();
  const [settings, catalog] = await Promise.all([getSettings(), getCatalog()]);
  const from = filter.from ?? todayString(now);
  const visibleTours = new Set(catalog.tours.filter((tour) => filter.includeAll || tour.status === "published").map((tour) => tour.id));

  const departures: Departure[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = db().from("departures").select("*").gte("start_date", from).order("start_date").order("id").range(offset, offset + PAGE_SIZE - 1);
    if (filter.month) query = query.gte("start_date", monthRange(filter.month).start).lte("start_date", monthRange(filter.month).end);
    if (filter.tourId) query = query.eq("tour_id", filter.tourId);
    if (!filter.includeAll) query = query.eq("status", "scheduled");
    const page = unwrap(await query, "departures") as Row[];
    departures.push(...page.map(toDeparture));
    if (page.length < PAGE_SIZE) break;
  }

  const visible = departures.filter((departure) => visibleTours.has(departure.tourId));
  const [booked, lodging] = await Promise.all([bookedByDeparture(from, filter.excludeBookingId), loadLodging(visible, catalog)]);
  return visible.map((departure) =>
    describeAvailability(
      departure,
      booked.get(departure.id) ?? 0,
      now,
      settings.policies,
      lodgingBeds(departure, catalog, lodging, filter.excludeBookingId),
    ),
  );
}

/** Number of open departures per month ("YYYY-MM"), for month pickers. */
export async function openDeparturesByMonth(tourId?: string | null): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const item of await listDepartures({ tourId })) {
    const month = item.departure.startDate.slice(0, 7);
    counts[month] = (counts[month] ?? 0) + (isOpen(item) ? 1 : 0);
  }
  return counts;
}

export async function getDepartureAvailability(id: string, excludeBookingId?: string): Promise<DepartureAvailability | null> {
  const row = unwrap(await db().from("departures").select("*").eq("id", id).maybeSingle(), "departure");
  if (!row) return null;
  const departure = toDeparture(row as Row);
  const catalog = await getCatalog();
  const [settings, booked, lodging] = await Promise.all([
    getSettings(),
    bookedByDeparture(departure.startDate, excludeBookingId),
    loadLodging([departure], catalog),
  ]);
  return describeAvailability(departure, booked.get(departure.id) ?? 0, new Date(), settings.policies, lodgingBeds(departure, catalog, lodging, excludeBookingId));
}

// ─── Tours: lodging ─────────────────────────────────────────────────────────
// Tour packages sleep in the Sekui cabins of the tour's location, so a tour
// booking takes cabins for its nights and competes with stays for them.

interface Lodging {
  occupied: CabinOccupancy[];
  cabinDays: CabinDay[];
}

/** Cabins a tour sleeps in. Empty for day trips and for locations without cabins. */
function lodgingCabins(tour: Tour | undefined, departure: Pick<Departure, "startDate" | "endDate">, catalog: Catalog): Cabin[] {
  if (!tour || departure.endDate <= departure.startDate) return [];
  return catalog.cabins.filter((cabin) => cabin.isActive && cabin.location === tour.location);
}

/** Cabin occupancy and blocked days over the nights of these departures. */
async function loadLodging(departures: Departure[], catalog: Catalog): Promise<Lodging> {
  const lodged = departures.filter((departure) => lodgingCabins(catalog.tours.find((tour) => tour.id === departure.tourId), departure, catalog).length > 0);
  if (lodged.length === 0) return { occupied: [], cabinDays: [] };
  const from = lodged.reduce((min, departure) => (departure.startDate < min ? departure.startDate : min), lodged[0].startDate);
  const to = lodged.reduce((max, departure) => (departure.endDate > max ? departure.endDate : max), lodged[0].endDate);
  const [occupied, cabinDays] = await Promise.all([listOccupancy(from, to), listCabinDays(from, to)]);
  return { occupied, cabinDays };
}

/** Cabins free for every night of a departure, or null when the tour does not use cabins. */
function freeLodging(departure: Departure, catalog: Catalog, lodging: Lodging, excludeBookingId?: string): Cabin[] | null {
  const cabins = lodgingCabins(catalog.tours.find((tour) => tour.id === departure.tourId), departure, catalog);
  if (cabins.length === 0) return null;
  return cabins.filter((cabin) => isCabinFree(cabin.id, departure.startDate, departure.endDate, lodging.occupied, lodging.cabinDays, excludeBookingId));
}

function lodgingBeds(departure: Departure, catalog: Catalog, lodging: Lodging, excludeBookingId?: string): number | null {
  const free = freeLodging(departure, catalog, lodging, excludeBookingId);
  return free ? free.reduce((sum, cabin) => sum + cabin.capacity, 0) : null;
}

/**
 * Cabins to assign to a tour booking of `guests` on a departure: `[]` when the
 * tour has no lodging, null when the free cabins cannot sleep the group.
 */
async function assignLodging(departure: Departure, guests: number, catalog: Catalog, excludeBookingId?: string): Promise<Cabin[] | null> {
  const free = freeLodging(departure, catalog, await loadLodging([departure], catalog), excludeBookingId);
  return free ? allocateCabins(free, guests) : [];
}

// ─── Stays: cabins & availability ───────────────────────────────────────────

export interface CabinOccupancy extends OccupiedRange {
  kind: BookingKind;
  code: string;
  status: BookingStatus;
  guestName: string;
  guests: number;
}

/** Cabin nights taken by bookings (stays and tours with lodging) overlapping [from, to). */
export async function listOccupancy(from: string, to: string): Promise<CabinOccupancy[]> {
  const rows = unwrap(
    await db()
      .from("bookings")
      .select("id, kind, code, status, hold_expires_at, start_date, end_date, first_name, last_name, guests, booking_cabins(cabin_id)")
      .lt("start_date", to)
      .gt("end_date", from)
      .in("status", ACTIVE_STATUSES),
    "occupancy",
  ) as Row[];
  const now = new Date();
  return rows
    .filter((row) => holdsInventory({ status: row.status as BookingStatus, holdExpiresAt: (row.hold_expires_at as string | null) ?? null }, now))
    .flatMap((row) =>
      (row.booking_cabins as Row[]).map((cabin) => ({
        cabinId: String(cabin.cabin_id),
        bookingId: String(row.id),
        startDate: String(row.start_date),
        endDate: String(row.end_date),
        kind: row.kind === "tour" ? ("tour" as const) : ("stay" as const),
        code: String(row.code),
        status: row.status as BookingStatus,
        guestName: `${row.first_name} ${row.last_name}`.trim(),
        guests: Number(row.guests),
      })),
    );
}

/** Day overrides (blocked days and special prices) from `from` to `to`, both included. */
export async function listCabinDays(from: string, to: string): Promise<CabinDay[]> {
  const rows = unwrap(await db().from("cabin_days").select("*").gte("date", from).lte("date", to), "cabin days") as Row[];
  return rows.map(toCabinDay);
}

export interface StayOption {
  cabin: Cabin;
  available: boolean;
  rates: NightRate[];
  total: number;
}

export interface StaySearch {
  options: StayOption[];
  nights: number;
  /** Longest minimum stay among the seasons these dates touch. */
  minNights: number;
}

/** Every active cabin with its price and availability for the given dates. */
export async function searchStay(checkIn: string, checkOut: string, excludeBookingId?: string): Promise<StaySearch> {
  const { cabins, seasons } = await getCatalog();
  const [occupied, cabinDays] = await Promise.all([listOccupancy(checkIn, checkOut), listCabinDays(checkIn, addDays(checkOut, -1))]);
  const options = cabins
    .filter((cabin) => cabin.isActive)
    .map((cabin) => {
      const rates = stayRates(cabin, checkIn, checkOut, seasons, cabinDays);
      return {
        cabin,
        rates,
        total: rates.reduce((sum, night) => sum + night.rate, 0),
        available: isCabinFree(cabin.id, checkIn, checkOut, occupied, cabinDays, excludeBookingId),
      };
    });
  return { options, nights: daysBetween(checkIn, checkOut), minNights: minNightsFor(checkIn, checkOut, seasons) };
}

/** Why a date range cannot be booked as a stay, or null when it can. */
export function stayDatesProblem(checkIn: string, checkOut: string, now: Date, policies: Policies, staff = false): "invalid_dates" | null {
  if (!isDateString(checkIn) || !isDateString(checkOut) || checkOut <= checkIn) return "invalid_dates";
  if (daysBetween(checkIn, checkOut) > policies.maxStayNights) return "invalid_dates";
  if (!staff && daysUntil(checkIn, now) < policies.stayCutoffDays) return "invalid_dates";
  return null;
}

// ─── Booking creation ───────────────────────────────────────────────────────

interface NewBookingBase {
  guests: number;
  addonIds: string[];
  leadGuest: LeadGuest;
  travelers: Traveler[];
  notes: string;
  paymentPlan: PaymentPlan;
  paymentMethod: PaymentMethod;
  locale: Locale;
  /** Staff-created bookings skip cutoffs and may start confirmed or awaiting payment. */
  staff?: {
    actor: string;
    status: "pending_payment" | "confirmed";
    adjustment: Adjustment | null;
    internalNotes: string;
  };
}

export interface NewTourBooking extends NewBookingBase {
  departureId: string;
}

export interface NewStayBooking extends NewBookingBase {
  checkIn: string;
  checkOut: string;
  cabinIds: string[];
}

export type BookingFailure =
  | "unavailable"
  | "not_enough_spots"
  | "no_lodging"
  | "plan_unavailable"
  | "min_nights"
  | "too_many_guests"
  | "invalid_dates";

export type CreateBookingResult =
  | { ok: true; bundle: BookingBundle; payment: Payment | null }
  | { ok: false; reason: BookingFailure; spotsLeft?: number; minNights?: number };

function selectAddons(catalog: Catalog, ids: string[], kind: "tour" | "stay"): Addon[] {
  return catalog.addons.filter((addon) => ids.includes(addon.id) && addon.isActive && (addon.appliesTo === "both" || addon.appliesTo === kind));
}

/** First status, hold and (for card payments) the payment to open, for a new booking. */
function openingState(input: NewBookingBase, quote: Quote, startDate: string, settings: Settings, cardAvailable: boolean) {
  const now = new Date();
  const { policies } = settings;
  const transferHold = new Date(now.getTime() + policies.transferHoldHours * 60 * 60 * 1000).toISOString();

  if (input.staff) {
    return { status: input.staff.status, hold: input.staff.status === "pending_payment" ? transferHold : null, payment: null, method: input.paymentMethod };
  }
  if (policies.requireApproval) {
    // A request holds its dates while staff answer; after that it stops blocking the calendar.
    return { status: "requested" as const, hold: transferHold, payment: null, method: input.paymentMethod };
  }
  if (input.paymentMethod === "card" && cardAvailable) {
    const [first] = buildSchedule({ plan: input.paymentPlan, total: quote.total, bookedOn: todayString(now), startDate, policies });
    return {
      status: "pending_payment" as const,
      hold: new Date(now.getTime() + policies.cardHoldMinutes * 60 * 1000).toISOString(),
      payment: first.amount > 0 ? { purpose: "initial", amount: first.amount, provider: "simulated" } : null,
      method: "card" as const,
    };
  }
  return { status: "pending_payment" as const, hold: transferHold, payment: null, method: "transfer" as const };
}

async function insertBooking(
  kind: "tour" | "stay",
  input: NewBookingBase,
  quote: Quote,
  startDate: string,
  target: Record<string, unknown>,
  settings: Settings,
  cardAvailable: boolean,
): Promise<CreateBookingResult> {
  const opening = openingState(input, quote, startDate, settings, cardAvailable);
  const result = unwrap(
    await db().rpc("create_booking", {
      p: {
        kind,
        ...target,
        status: opening.status,
        hold_expires_at: opening.hold,
        payment: opening.payment,
        access_token: randomBytes(18).toString("base64url"),
        locale: input.locale,
        source: input.staff ? "admin" : "web",
        actor: input.staff?.actor ?? "guest",
        guests: input.guests,
        first_name: input.leadGuest.firstName,
        last_name: input.leadGuest.lastName,
        email: input.leadGuest.email,
        phone: input.leadGuest.phone,
        country: input.leadGuest.country,
        travelers: input.travelers,
        notes: input.notes,
        internal_notes: input.staff?.internalNotes ?? "",
        payment_plan: input.paymentPlan,
        payment_method: opening.method,
        quote,
        total: quote.total,
      },
    }),
    "create booking",
  ) as { ok: boolean; id?: string; reason?: BookingFailure; spots_left?: number };

  if (!result.ok || !result.id) return { ok: false, reason: result.reason ?? "unavailable", spotsLeft: result.spots_left };
  const bundle = await getBundleById(result.id);
  if (!bundle) throw new Error("Booking was created but could not be loaded");
  return { ok: true, bundle, payment: bundle.payments.find((payment) => payment.status === "pending") ?? null };
}

export async function createTourBooking(input: NewTourBooking, cardAvailable: boolean): Promise<CreateBookingResult> {
  const now = new Date();
  const [settings, catalog, availability] = await Promise.all([getSettings(), getCatalog(), getDepartureAvailability(input.departureId)]);
  if (!availability) return { ok: false, reason: "unavailable" };
  const { departure } = availability;
  const tour = catalog.tours.find((item) => item.id === departure.tourId);
  if (!tour) return { ok: false, reason: "unavailable" };

  if (!input.staff) {
    if (tour.status !== "published" || !isBookable(departure, now, settings.policies)) return { ok: false, reason: "unavailable" };
    if (!availablePlans(daysUntil(departure.startDate, now), settings.policies).includes(input.paymentPlan)) {
      return { ok: false, reason: "plan_unavailable" };
    }
  }

  const quote = quoteTour({
    pricePerPerson: departure.pricePerPerson,
    guests: input.guests,
    nights: tour.nights,
    addons: selectAddons(catalog, input.addonIds, "tour"),
    adjustment: input.staff?.adjustment,
    tax: taxRule(settings.policies),
  });
  const spots = Math.max(0, departure.capacity - departure.blockedSpots - availability.booked);
  if (input.guests > spots) return { ok: false, reason: spots === 0 ? "unavailable" : "not_enough_spots", spotsLeft: spots };
  const cabins = await assignLodging(departure, input.guests, catalog);
  if (!cabins) return { ok: false, reason: "no_lodging" };
  return insertBooking(
    "tour",
    input,
    quote,
    departure.startDate,
    { departure_id: departure.id, cabin_ids: cabins.map((cabin) => cabin.id) },
    settings,
    cardAvailable,
  );
}

export async function createStayBooking(input: NewStayBooking, cardAvailable: boolean): Promise<CreateBookingResult> {
  const now = new Date();
  const [settings, catalog] = await Promise.all([getSettings(), getCatalog()]);
  const { policies } = settings;
  const staff = Boolean(input.staff);

  if (stayDatesProblem(input.checkIn, input.checkOut, now, policies, staff)) return { ok: false, reason: "invalid_dates" };
  const cabins = [...new Set(input.cabinIds)]
    .map((id) => catalog.cabins.find((cabin) => cabin.id === id && cabin.isActive))
    .filter((cabin): cabin is Cabin => !!cabin);
  if (cabins.length === 0 || cabins.length !== new Set(input.cabinIds).size) return { ok: false, reason: "unavailable" };

  if (!staff) {
    const minNights = minNightsFor(input.checkIn, input.checkOut, catalog.seasons);
    if (daysBetween(input.checkIn, input.checkOut) < minNights) return { ok: false, reason: "min_nights", minNights };
    if (input.guests > cabins.reduce((sum, cabin) => sum + cabin.capacity, 0)) return { ok: false, reason: "too_many_guests" };
    if (!availablePlans(daysUntil(input.checkIn, now), policies).includes(input.paymentPlan)) return { ok: false, reason: "plan_unavailable" };
  }

  const cabinDays = await listCabinDays(input.checkIn, addDays(input.checkOut, -1));
  const quote = quoteStay({
    cabins: cabins.map((cabin) => ({
      id: cabin.id,
      name: cabin.name,
      rates: stayRates(cabin, input.checkIn, input.checkOut, catalog.seasons, cabinDays).map((night) => night.rate),
    })),
    guests: input.guests,
    addons: selectAddons(catalog, input.addonIds, "stay"),
    adjustment: input.staff?.adjustment,
    tax: taxRule(policies),
  });
  return insertBooking(
    "stay",
    input,
    quote,
    input.checkIn,
    { start_date: input.checkIn, end_date: input.checkOut, cabin_ids: cabins.map((cabin) => cabin.id) },
    settings,
    cardAvailable,
  );
}

// ─── Payments ───────────────────────────────────────────────────────────────

export async function attachCheckoutSession(paymentId: string, provider: PaymentProvider, sessionId: string | null): Promise<void> {
  unwrap(await db().from("payments").update({ provider, checkout_session_id: sessionId }).eq("id", paymentId), "attach checkout session");
}

export interface PaymentOutcome {
  bundle: BookingBundle;
  payment: Payment;
  newlyConfirmed: boolean;
  alreadyProcessed: boolean;
  /** The hold had expired and the inventory was resold before the payment arrived. */
  conflict: boolean;
}

interface SettleResult {
  found: boolean;
  already_processed?: boolean;
  newly_confirmed?: boolean;
  conflict?: boolean;
  booking_id?: string;
  payment_id?: string;
}

async function toOutcome(result: SettleResult, paymentId: string): Promise<PaymentOutcome | null> {
  if (!result.found || !result.booking_id) return null;
  const bundle = await getBundleById(result.booking_id);
  const payment = bundle?.payments.find((item) => item.id === paymentId);
  if (!bundle || !payment) return null;
  return {
    bundle,
    payment,
    newlyConfirmed: Boolean(result.newly_confirmed),
    alreadyProcessed: Boolean(result.already_processed),
    conflict: Boolean(result.conflict),
  };
}

/** Idempotent: safe to call from both the webhook and the success page. */
export async function markPaymentSucceeded(paymentId: string, paymentIntentId: string | null): Promise<PaymentOutcome | null> {
  const result = unwrap(await db().rpc("settle_payment", { p_payment: paymentId, p_intent: paymentIntentId }), "settle payment") as SettleResult;
  return toOutcome(result, paymentId);
}

export async function markPaymentClosed(paymentId: string, status: "failed" | "expired"): Promise<void> {
  unwrap(await db().from("payments").update({ status }).eq("id", paymentId).eq("status", "pending"), "close payment");
}

/** Payment with its booking, for checkout and confirmation pages. */
export async function getPaymentContext(paymentId: string): Promise<{ payment: Payment; bundle: BookingBundle } | null> {
  const row = unwrap(await db().from("payments").select("booking_id").eq("id", paymentId).maybeSingle(), "payment");
  if (!row) return null;
  const bundle = await getBundleById(String((row as Row).booking_id));
  const payment = bundle?.payments.find((item) => item.id === paymentId);
  return bundle && payment ? { payment, bundle } : null;
}

export type FollowUpPaymentResult =
  | { ok: true; bundle: BookingBundle; payment: Payment }
  | { ok: false; reason: "not_found" | "nothing_due" | "unavailable" };

/**
 * Opens a card payment for a booking: the first installment for unpaid bookings
 * (re-holding the inventory), or the balance for confirmed ones.
 */
export async function createFollowUpPayment(code: string, token: string): Promise<FollowUpPaymentResult> {
  const bundle = await getBundleByCode(code, token);
  if (!bundle) return { ok: false, reason: "not_found" };
  const { booking } = bundle;
  const { policies } = await getSettings();
  const now = new Date();

  let purpose: PaymentPurpose = "balance";
  if (booking.status === "pending_payment" || booking.status === "expired") {
    const hold = new Date(now.getTime() + policies.cardHoldMinutes * 60 * 1000).toISOString();
    const reopened = unwrap(await db().rpc("reopen_booking", { p_booking: booking.id, p_hold: hold }), "reopen booking") as { ok: boolean };
    if (!reopened.ok) return { ok: false, reason: "unavailable" };
    purpose = "initial";
  } else if (booking.status !== "confirmed") {
    return { ok: false, reason: "nothing_due" };
  }

  const next = nextInstallment(scheduleFor(booking, policies), amountPaid(bundle.payments));
  if (!next) return { ok: false, reason: "nothing_due" };

  // Only one open checkout per booking.
  unwrap(await db().from("payments").update({ status: "expired" }).eq("booking_id", booking.id).eq("status", "pending"), "close stale payments");
  const row = unwrap(
    await db().from("payments").insert({ booking_id: booking.id, purpose, amount: next.outstanding, provider: "simulated" }).select("*").single(),
    "create payment",
  );
  const fresh = await getBundleById(booking.id);
  return fresh ? { ok: true, bundle: fresh, payment: toPayment(row as Row) } : { ok: false, reason: "not_found" };
}

export interface RefundInstruction {
  paymentId: string;
  provider: PaymentProvider;
  paymentIntentId: string | null;
  amount: number;
}

/** Spreads a refund across succeeded payments, newest first. */
function allocateRefund(payments: Payment[], amount: number): RefundInstruction[] {
  const instructions: RefundInstruction[] = [];
  let remaining = amount;
  const refundable = payments
    .filter((p) => p.status === "succeeded")
    .sort((a, b) => (b.paidAt ?? "").localeCompare(a.paidAt ?? ""));
  for (const payment of refundable) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, payment.amount - payment.refundedAmount);
    if (take <= 0) continue;
    remaining -= take;
    instructions.push({ paymentId: payment.id, provider: payment.provider, paymentIntentId: payment.paymentIntentId, amount: take });
  }
  return instructions;
}

/** Records a refund in our ledger and returns what must be sent back through each provider. */
async function recordRefund(bundle: BookingBundle, amount: number, actor: string): Promise<RefundInstruction[]> {
  if (amount <= 0) return [];
  const refunds = allocateRefund(bundle.payments, amount);
  for (const refund of refunds) {
    const payment = bundle.payments.find((item) => item.id === refund.paymentId)!;
    unwrap(
      await db().from("payments").update({ refunded_amount: payment.refundedAmount + refund.amount }).eq("id", payment.id),
      "record refund",
    );
  }
  const refunded = refunds.reduce((sum, refund) => sum + refund.amount, 0);
  // Card refunds go through Stripe; transfers and cash are returned by staff.
  const manual = refunds.filter((refund) => refund.provider !== "stripe").reduce((sum, refund) => sum + refund.amount, 0);
  if (refunded > 0) await logEvent(bundle.booking.id, "refunded", actor, { amount: refunded, manual });
  return refunds;
}

// ─── Guest self-service ─────────────────────────────────────────────────────

export async function lookupBooking(code: string, email: string): Promise<{ code: string; token: string } | null> {
  const row = unwrap(
    await db()
      .from("bookings")
      .select("code, access_token")
      .eq("code", code.trim().toUpperCase())
      .eq("email", email.trim().toLowerCase())
      .maybeSingle(),
    "lookup booking",
  ) as Row | null;
  return row ? { code: String(row.code), token: String(row.access_token) } : null;
}

function describeBundle(bundle: BookingBundle, settings: Settings, now: Date) {
  const { policies } = settings;
  const stored = bundle.booking;
  const holdExpired =
    stored.status === "pending_payment" && !!stored.holdExpiresAt && new Date(stored.holdExpiresAt).getTime() <= now.getTime();
  const booking: Booking = { ...stored, status: holdExpired ? "expired" : stored.status };
  const paid = amountPaid(bundle.payments);
  const schedule = scheduleFor(booking, policies);
  const unpaid = booking.status === "pending_payment" || booking.status === "requested" || booking.status === "expired";

  return {
    ...bundle,
    booking,
    payments: bundle.payments.filter((payment) => payment.status === "succeeded"),
    paid,
    balance: Math.max(0, booking.quote.total - paid),
    schedule: scheduleProgress(schedule, paid),
    /** What the guest owes next: the deposit before confirmation, the balance after. */
    next: booking.status === "confirmed" || unpaid ? nextInstallment(schedule, paid) : null,
    reschedule: rescheduleEligibility(booking, now, policies),
    cancellation: cancellationQuote(booking, paid, now, policies),
  };
}

export type BookingView = ReturnType<typeof describeBundle>;

export async function getGuestBooking(code: string, token: string): Promise<BookingView | null> {
  const [bundle, settings] = await Promise.all([getBundleByCode(code, token), getSettings()]);
  return bundle ? describeBundle(bundle, settings, new Date()) : null;
}

/** Other departures of the same tour with enough room for the booking. */
export async function listRescheduleOptions(view: BookingView): Promise<DepartureAvailability[]> {
  const { booking } = view;
  if (booking.kind !== "tour" || !booking.tourId) return [];
  const [settings, options] = await Promise.all([getSettings(), listDepartures({ tourId: booking.tourId, excludeBookingId: booking.id })]);
  const now = new Date();
  return options.filter(
    (option) =>
      option.departure.id !== booking.departureId &&
      isBookable(option.departure, now, settings.policies) &&
      daysUntil(option.departure.startDate, now) >= settings.policies.reschedule.minDaysBefore &&
      option.spotsLeft >= booking.guests,
  );
}

export type ChangeResult =
  | { ok: true; bundle: BookingBundle; refunds: RefundInstruction[]; refundTotal: number }
  | { ok: false; reason: "not_found" | "not_allowed" | "unavailable" };

/** Guest moves a confirmed tour booking to another departure of the same tour. */
export async function rescheduleBooking(code: string, token: string, newDepartureId: string): Promise<ChangeResult> {
  const [bundle, settings] = await Promise.all([getBundleByCode(code, token), getSettings()]);
  if (!bundle) return { ok: false, reason: "not_found" };
  const { booking } = bundle;
  const { policies } = settings;
  const now = new Date();

  const eligibility = rescheduleEligibility(booking, now, policies);
  const target = await getDepartureAvailability(newDepartureId, booking.id);
  if (!eligibility.allowed || !target || target.departure.tourId !== booking.tourId || target.departure.id === booking.departureId) {
    return { ok: false, reason: "not_allowed" };
  }
  if (
    !isBookable(target.departure, now, policies) ||
    daysUntil(target.departure.startDate, now) < policies.reschedule.minDaysBefore ||
    target.spotsLeft < booking.guests
  ) {
    return { ok: false, reason: "unavailable" };
  }

  // The group moves into cabins that are free on the new dates.
  const cabins = await assignLodging(target.departure, booking.guests, await getCatalog(), booking.id);
  if (!cabins) return { ok: false, reason: "unavailable" };

  const extraFees = booking.extraFees + eligibility.fee;
  const quote = requoteTour(booking.quote, target.departure.pricePerPerson, booking.guests, extraFees, taxRule(policies));
  const changed = unwrap(
    await db().rpc("change_booking", {
      p_booking: booking.id,
      p: {
        departure_id: target.departure.id,
        cabin_ids: cabins.map((cabin) => cabin.id),
        quote,
        total: quote.total,
        extra_fees: extraFees,
        count_reschedule: 1,
        actor: "guest",
      },
    }),
    "reschedule booking",
  ) as { ok: boolean };
  if (!changed.ok) return { ok: false, reason: "unavailable" };

  const overpaid = Math.max(0, amountPaid(bundle.payments) - quote.total);
  const refunds = await recordRefund(bundle, overpaid, "guest");
  const fresh = await getBundleById(booking.id);
  return fresh ? { ok: true, bundle: fresh, refunds, refundTotal: overpaid } : { ok: false, reason: "not_found" };
}

/** Cancels a booking and records the refund. `expected` guards against double submits. */
async function cancel(bundle: BookingBundle, expected: BookingStatus[], refundAmount: number, actor: string): Promise<ChangeResult> {
  const updated = unwrap(
    await db()
      .from("bookings")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), hold_expires_at: null })
      .eq("id", bundle.booking.id)
      .in("status", expected)
      .select("id"),
    "cancel booking",
  ) as Row[];
  if (updated.length === 0) return { ok: false, reason: "not_allowed" };

  unwrap(await db().from("payments").update({ status: "expired" }).eq("booking_id", bundle.booking.id).eq("status", "pending"), "close payments");
  await logEvent(bundle.booking.id, "cancelled", actor);
  const refunds = await recordRefund(bundle, refundAmount, actor);
  const fresh = await getBundleById(bundle.booking.id);
  return fresh ? { ok: true, bundle: fresh, refunds, refundTotal: refunds.reduce((sum, r) => sum + r.amount, 0) } : { ok: false, reason: "not_found" };
}

/** Guest cancellation, refunded according to the published policy. */
export async function cancelBooking(code: string, token: string): Promise<ChangeResult> {
  const [bundle, settings] = await Promise.all([getBundleByCode(code, token), getSettings()]);
  if (!bundle) return { ok: false, reason: "not_found" };
  const terms = cancellationQuote(bundle.booking, amountPaid(bundle.payments), new Date(), settings.policies);
  if (!terms.allowed) return { ok: false, reason: "not_allowed" };
  return cancel(bundle, ["confirmed"], terms.refundAmount, "guest");
}

// ─── Back office ────────────────────────────────────────────────────────────

export interface BookingFilter {
  status?: BookingStatus | "active" | null;
  kind?: "tour" | "stay" | null;
  /** Matches code, guest name, email or phone. */
  search?: string | null;
  /** Trips starting on or after / before this date. */
  from?: string | null;
  to?: string | null;
  limit?: number;
}

export interface BookingRow extends BookingBundle {
  paid: number;
  /** A pending booking whose payment window is still open. */
  holdActive: boolean;
}

export async function listBookings(filter: BookingFilter = {}): Promise<BookingRow[]> {
  let query = db().from("bookings").select(BOOKING_SELECT).order("created_at", { ascending: false }).limit(filter.limit ?? 200);
  if (filter.status === "active") query = query.in("status", ACTIVE_STATUSES);
  else if (filter.status) query = query.eq("status", filter.status);
  if (filter.kind) query = query.eq("kind", filter.kind);
  if (filter.from) query = query.gte("start_date", filter.from);
  if (filter.to) query = query.lte("start_date", filter.to);
  const term = filter.search?.trim().replace(/[,()%*\\"]/g, " ").trim();
  if (term) {
    const like = `"%${term}%"`;
    query = query.or(`code.ilike.${like},first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`);
  }

  const [rows, catalog] = await Promise.all([query, getCatalog()]);
  const now = new Date();
  return (unwrap(rows, "bookings") as Row[]).map((row) => {
    const bundle = toBundle(row, catalog);
    return {
      ...bundle,
      paid: amountPaid(bundle.payments),
      holdActive: bundle.booking.status === "pending_payment" && holdsInventory(bundle.booking, now),
    };
  });
}

export async function getAdminBooking(id: string): Promise<BookingView | null> {
  const [bundle, settings] = await Promise.all([getBundleById(id), getSettings()]);
  if (!bundle) return null;
  const view = describeBundle(bundle, settings, new Date());
  // Staff see the stored status and every payment attempt.
  return { ...view, booking: bundle.booking, payments: bundle.payments };
}

export type StaffResult = { ok: true; bundle: BookingBundle } | { ok: false; reason: "not_found" | "not_allowed" | "unavailable" };

async function reload(id: string): Promise<StaffResult> {
  const bundle = await getBundleById(id);
  return bundle ? { ok: true, bundle } : { ok: false, reason: "not_found" };
}

/** Request → awaiting payment. The guest then has the transfer window to pay. */
export async function approveBooking(id: string, actor: string): Promise<StaffResult> {
  const { policies } = await getSettings();
  const hold = new Date(Date.now() + policies.transferHoldHours * 60 * 60 * 1000).toISOString();
  const approved = unwrap<{ ok: boolean; reason?: "not_found" | "not_allowed" | "unavailable" }>(
    await db().rpc("approve_booking", { p_booking: id, p_hold: hold, p_actor: actor }),
    "approve booking",
  );
  return approved.ok ? reload(id) : { ok: false, reason: approved.reason ?? "not_allowed" };
}

export async function declineBooking(id: string, actor: string, reason: string): Promise<StaffResult> {
  const updated = unwrap(
    await db().from("bookings").update({ status: "declined", hold_expires_at: null }).eq("id", id).eq("status", "requested").select("id"),
    "decline booking",
  ) as Row[];
  if (updated.length === 0) return { ok: false, reason: "not_allowed" };
  await logEvent(id, "declined", actor, reason ? { reason } : {});
  return reload(id);
}

/** Confirms without recording a payment (courtesy stays, payment on arrival…). */
export async function confirmBooking(id: string, actor: string): Promise<StaffResult> {
  const bundle = await getBundleById(id);
  if (!bundle) return { ok: false, reason: "not_found" };
  // A request whose hold ran out must win its dates back first.
  if (bundle.booking.status === "requested" && !holdsInventory(bundle.booking, new Date())) {
    const approved = await approveBooking(id, actor);
    if (!approved.ok) return approved;
  }
  if (bundle.booking.status === "expired") {
    const reopened = unwrap(
      await db().rpc("reopen_booking", { p_booking: id, p_hold: new Date(Date.now() + 60 * 60 * 1000).toISOString(), p_actor: actor }),
      "reopen booking",
    ) as { ok: boolean };
    if (!reopened.ok) return { ok: false, reason: "unavailable" };
  }
  const updated = unwrap(
    await db()
      .from("bookings")
      .update({ status: "confirmed", confirmed_at: new Date().toISOString(), hold_expires_at: null })
      .eq("id", id)
      .in("status", ["requested", "pending_payment"])
      .select("id"),
    "confirm booking",
  ) as Row[];
  if (updated.length === 0) return { ok: false, reason: "not_allowed" };
  await logEvent(id, "confirmed", actor, { manual: true });
  return reload(id);
}

/** A payment received outside the site: bank transfer, cash at reception… */
export async function recordPayment(
  id: string,
  input: { amount: number; provider: "transfer" | "cash" | "other"; reference: string },
  actor: string,
): Promise<PaymentOutcome | null> {
  const bundle = await getBundleById(id);
  if (!bundle || input.amount <= 0 || ["cancelled", "declined"].includes(bundle.booking.status)) return null;
  const purpose: PaymentPurpose = bundle.booking.status === "confirmed" ? "balance" : "initial";
  const result = unwrap(
    await db().rpc("record_payment", {
      p_booking: id,
      p_amount: Math.round(input.amount),
      p_provider: input.provider,
      p_purpose: purpose,
      p_reference: input.reference,
      p_actor: actor,
    }),
    "record payment",
  ) as SettleResult;
  return result.payment_id ? toOutcome(result, result.payment_id) : null;
}

/** Staff cancellation with a refund amount they choose (0 to what was paid). */
export async function cancelBookingAsStaff(id: string, refundAmount: number, actor: string): Promise<ChangeResult> {
  const bundle = await getBundleById(id);
  if (!bundle) return { ok: false, reason: "not_found" };
  const refund = Math.max(0, Math.min(Math.round(refundAmount), amountPaid(bundle.payments)));
  return cancel(bundle, ["requested", "pending_payment", "confirmed", "expired"], refund, actor);
}

export async function extendHold(id: string, hours: number, actor: string): Promise<StaffResult> {
  const hold = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  const reopened = unwrap(await db().rpc("reopen_booking", { p_booking: id, p_hold: hold, p_actor: actor }), "extend hold") as {
    ok: boolean;
    reason?: "not_found" | "not_allowed" | "unavailable";
  };
  if (!reopened.ok) return { ok: false, reason: reopened.reason ?? "not_allowed" };
  await logEvent(id, "hold_extended", actor, { hours });
  return reload(id);
}

export async function markStayProgress(id: string, step: "in" | "out", actor: string): Promise<StaffResult> {
  const column = step === "in" ? "checked_in_at" : "checked_out_at";
  const updated = unwrap(
    await db().from("bookings").update({ [column]: new Date().toISOString() }).eq("id", id).eq("status", "confirmed").select("id"),
    "check in/out",
  ) as Row[];
  if (updated.length === 0) return { ok: false, reason: "not_allowed" };
  await logEvent(id, step === "in" ? "checked_in" : "checked_out", actor);
  return reload(id);
}

export async function updateInternalNotes(id: string, notes: string): Promise<void> {
  unwrap(await db().from("bookings").update({ internal_notes: notes }).eq("id", id), "update notes");
}

/** Sets (or clears, with null) a discount or surcharge on a booking and re-totals it. */
export async function adjustBookingPrice(id: string, adjustment: Adjustment | null, actor: string): Promise<StaffResult> {
  const [bundle, settings] = await Promise.all([getBundleById(id), getSettings()]);
  if (!bundle) return { ok: false, reason: "not_found" };
  const quote = withAdjustment(bundle.booking.quote, adjustment, taxRule(settings.policies));
  unwrap(await db().from("bookings").update({ quote, total: quote.total }).eq("id", id), "adjust price");
  await logEvent(id, "price_adjusted", actor, { total: quote.total });
  return reload(id);
}

/** Staff move a stay to other dates and/or cabins. Cabin lines are re-priced; add-ons and adjustments are kept. */
export async function changeStay(
  id: string,
  change: { checkIn: string; checkOut: string; cabinIds: string[]; guests: number },
  actor: string,
): Promise<StaffResult> {
  const [bundle, settings, catalog] = await Promise.all([getBundleById(id), getSettings(), getCatalog()]);
  if (!bundle || bundle.booking.kind !== "stay") return { ok: false, reason: "not_found" };
  if (stayDatesProblem(change.checkIn, change.checkOut, new Date(), settings.policies, true)) return { ok: false, reason: "not_allowed" };
  const cabins = change.cabinIds.map((cabinId) => catalog.cabins.find((cabin) => cabin.id === cabinId)).filter((cabin): cabin is Cabin => !!cabin);
  if (cabins.length === 0) return { ok: false, reason: "not_allowed" };

  const cabinDays = await listCabinDays(change.checkIn, addDays(change.checkOut, -1));
  const quote = quoteStay({
    cabins: cabins.map((cabin) => ({
      id: cabin.id,
      name: cabin.name,
      rates: stayRates(cabin, change.checkIn, change.checkOut, catalog.seasons, cabinDays).map((night) => night.rate),
    })),
    guests: change.guests,
    addons: [],
    keepLines: bundle.booking.quote.lines,
    tax: taxRule(settings.policies),
  });
  const changed = unwrap(
    await db().rpc("change_booking", {
      p_booking: id,
      p: {
        start_date: change.checkIn,
        end_date: change.checkOut,
        cabin_ids: cabins.map((cabin) => cabin.id),
        guests: change.guests,
        quote,
        total: quote.total,
        actor,
      },
    }),
    "change stay",
  ) as { ok: boolean };
  return changed.ok ? reload(id) : { ok: false, reason: "unavailable" };
}

/** Staff choose which cabins lodge a tour booking (or none, when the group sleeps elsewhere). */
export async function changeTourCabins(id: string, cabinIds: string[], actor: string): Promise<StaffResult> {
  const [bundle, catalog] = await Promise.all([getBundleById(id), getCatalog()]);
  if (!bundle || bundle.booking.kind !== "tour") return { ok: false, reason: "not_found" };
  const cabins = [...new Set(cabinIds)].filter((cabinId) => catalog.cabins.some((cabin) => cabin.id === cabinId));
  const changed = unwrap<{ ok: boolean }>(await db().rpc("change_booking", { p_booking: id, p: { cabin_ids: cabins, actor } }), "change tour cabins");
  return changed.ok ? reload(id) : { ok: false, reason: "unavailable" };
}

/** Releases inventory held by bookings whose payment window has passed. */
export async function expireStaleHolds(): Promise<number> {
  return Number(unwrap(await db().rpc("expire_stale_holds"), "expire holds")) || 0;
}

// ─── Leads ──────────────────────────────────────────────────────────────────

export async function addInquiry(input: Omit<Inquiry, "id" | "createdAt" | "status">): Promise<void> {
  unwrap(
    await db().from("inquiries").insert({
      kind: input.kind,
      name: input.name,
      email: input.email,
      group_size: input.groupSize,
      preferred_dates: input.preferredDates,
      message: input.message,
      locale: input.locale,
    }),
    "add inquiry",
  );
}

export async function addSubscriber(email: string, locale: Locale): Promise<void> {
  unwrap(
    await db().from("subscribers").upsert({ email: email.trim().toLowerCase(), locale }, { onConflict: "email", ignoreDuplicates: true }),
    "add subscriber",
  );
}

export async function listInquiries(): Promise<Inquiry[]> {
  const rows = unwrap(await db().from("inquiries").select("*").order("created_at", { ascending: false }).limit(200), "inquiries") as Row[];
  return rows.map(toInquiry);
}
