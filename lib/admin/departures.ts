import { addDays, weekday } from "@/lib/booking/dates";
import { applySeason, seasonFor } from "@/lib/booking/pricing";
import type { Season } from "@/lib/catalog/types";

export interface DepartureDraft {
  tour_id: string;
  start_date: string;
  end_date: string;
  capacity: number;
  price_per_person: number;
  is_peak: boolean;
}

export interface DeparturePlan {
  tourId: string;
  /** Length of the tour in days: a departure ends `days - 1` days after it starts. */
  days: number;
  capacity: number;
  /** MXN per person before season adjustments. */
  basePrice: number;
}

/** One departure of a tour on a date. Seasons that raise prices mark it as peak. */
export function draftDeparture(plan: DeparturePlan, date: string, seasons: readonly Season[]): DepartureDraft {
  const season = seasonFor(date, seasons, "tour");
  return {
    tour_id: plan.tourId,
    start_date: date,
    end_date: addDays(date, Math.max(0, plan.days - 1)),
    capacity: plan.capacity,
    price_per_person: applySeason(plan.basePrice, season),
    is_peak: (season?.adjustmentPct ?? 0) > 0,
  };
}

/**
 * A departure on every given weekday (0 = Sunday) between two dates, both
 * included. `months` (1-12) limits it to the tour's season.
 */
export function planDepartures(plan: DeparturePlan, repeat: { weekdays: readonly number[]; months?: readonly number[] }, from: string, to: string, seasons: readonly Season[]): DepartureDraft[] {
  const drafts: DepartureDraft[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    if (!repeat.weekdays.includes(weekday(date))) continue;
    if (repeat.months && !repeat.months.includes(Number(date.slice(5, 7)))) continue;
    drafts.push(draftDeparture(plan, date, seasons));
  }
  return drafts;
}
