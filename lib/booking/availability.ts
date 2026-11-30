import type { CabinDay } from "@/lib/catalog/types";
import type { Policies } from "@/lib/settings/types";
import { daysUntil } from "./dates";
import type { AvailabilityStatus, Booking, DateString, Departure } from "./types";

/** A booking takes inventory while it is confirmed, or a request / unpaid booking inside its hold window. */
export function holdsInventory(booking: Pick<Booking, "status" | "holdExpiresAt">, now: Date): boolean {
  if (booking.status === "confirmed") return true;
  return (
    (booking.status === "requested" || booking.status === "pending_payment") &&
    (!booking.holdExpiresAt || new Date(booking.holdExpiresAt).getTime() > now.getTime())
  );
}

// ─── Tours ──────────────────────────────────────────────────────────────────

export function isBookable(departure: Departure, now: Date, policies: Pick<Policies, "tourCutoffDays">): boolean {
  return departure.status === "scheduled" && daysUntil(departure.startDate, now) >= policies.tourCutoffDays;
}

export function availabilityStatus(
  departure: Departure,
  left: number,
  now: Date,
  policies: Pick<Policies, "tourCutoffDays" | "limitedThreshold">,
): AvailabilityStatus {
  if (!isBookable(departure, now, policies)) return "closed";
  if (left <= 0) return "sold_out";
  if (left <= policies.limitedThreshold) return "limited";
  return "available";
}

export interface DepartureAvailability {
  departure: Departure;
  /** Travelers that can still book: free spots, capped by the free cabin beds when the tour includes lodging. */
  spotsLeft: number;
  /** Travelers on bookings that currently hold spots. */
  booked: number;
  status: AvailabilityStatus;
}

/**
 * `booked`: travelers on bookings that currently hold spots on this departure.
 * `lodgingBeds`: beds in cabins that are free for its nights, or null when the
 * tour does not use Sekui cabins.
 */
export function describeAvailability(
  departure: Departure,
  booked: number,
  now: Date,
  policies: Pick<Policies, "tourCutoffDays" | "limitedThreshold">,
  lodgingBeds: number | null = null,
): DepartureAvailability {
  const spots = Math.max(0, departure.capacity - departure.blockedSpots - booked);
  const left = lodgingBeds === null ? spots : Math.min(spots, lodgingBeds);
  return { departure, spotsLeft: left, booked, status: availabilityStatus(departure, left, now, policies) };
}

export const isOpen = (item: DepartureAvailability) => item.status === "available" || item.status === "limited";

// ─── Stays ──────────────────────────────────────────────────────────────────

/** Nights a cabin is taken by a booking: [startDate, endDate). */
export interface OccupiedRange {
  cabinId: string;
  bookingId: string;
  startDate: DateString;
  endDate: DateString;
}

export function isCabinFree(
  cabinId: string,
  checkIn: DateString,
  checkOut: DateString,
  occupied: readonly OccupiedRange[],
  cabinDays: readonly CabinDay[],
  excludeBookingId?: string,
): boolean {
  const booked = occupied.some(
    (range) => range.cabinId === cabinId && range.bookingId !== excludeBookingId && range.startDate < checkOut && range.endDate > checkIn,
  );
  if (booked) return false;
  return !cabinDays.some((day) => day.cabinId === cabinId && day.isBlocked && day.date >= checkIn && day.date < checkOut);
}

/**
 * Cabins to lodge a group: the free cabins that sleep `guests` with the fewest
 * spare beds, then the fewest cabins, then listing order. Null when they don't fit.
 */
export function allocateCabins<T extends { id: string; capacity: number }>(free: readonly T[], guests: number): T[] | null {
  if (guests <= 0) return [];
  // Listing order doubles as preference; more than a dozen cabins would make the search too wide.
  const pool = free.slice(0, 12);
  let best: { cabins: T[]; capacity: number } | null = null;
  for (let mask = 1; mask < 1 << pool.length; mask++) {
    const cabins = pool.filter((_, index) => mask & (1 << index));
    const capacity = cabins.reduce((sum, cabin) => sum + cabin.capacity, 0);
    if (capacity < guests) continue;
    if (!best || capacity < best.capacity || (capacity === best.capacity && cabins.length < best.cabins.length)) best = { cabins, capacity };
  }
  return best?.cabins ?? null;
}
