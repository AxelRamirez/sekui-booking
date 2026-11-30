import type { Policies } from "@/lib/settings/types";
import { daysUntil } from "./dates";
import type { Booking } from "./types";

export function refundRateFor(daysBefore: number, policies: Pick<Policies, "cancellationTiers">): number {
  const tiers = [...policies.cancellationTiers].sort((a, b) => b.minDays - a.minDays);
  return tiers.find((tier) => daysBefore >= tier.minDays)?.refundRate ?? 0;
}

export function rescheduleFeeFor(daysBefore: number, policies: Pick<Policies, "reschedule">): number {
  return daysBefore >= policies.reschedule.freeDaysBefore ? 0 : policies.reschedule.fee;
}

export interface RescheduleEligibility {
  allowed: boolean;
  fee: number;
  daysBefore: number;
}

/** Guests can move a confirmed tour booking themselves; stays are changed by staff. */
export function rescheduleEligibility(booking: Booking, now: Date, policies: Pick<Policies, "reschedule">): RescheduleEligibility {
  const daysBefore = daysUntil(booking.startDate, now);
  const allowed =
    booking.kind === "tour" &&
    booking.status === "confirmed" &&
    booking.rescheduleCount < policies.reschedule.maxCount &&
    daysBefore >= policies.reschedule.minDaysBefore;
  return { allowed, fee: allowed ? rescheduleFeeFor(daysBefore, policies) : 0, daysBefore };
}

export interface CancellationQuote {
  allowed: boolean;
  refundRate: number;
  refundAmount: number;
  daysBefore: number;
}

export function cancellationQuote(booking: Booking, paid: number, now: Date, policies: Pick<Policies, "cancellationTiers">): CancellationQuote {
  const daysBefore = daysUntil(booking.startDate, now);
  const allowed = booking.status === "confirmed" && daysBefore >= 0;
  const refundRate = allowed ? refundRateFor(daysBefore, policies) : 0;
  return { allowed, refundRate, refundAmount: Math.round(paid * refundRate), daysBefore };
}
