import { addDays, weekday } from "@/lib/booking/dates";
import { applySeason, seasonFor } from "@/lib/booking/pricing";
import type { Season, Tour } from "@/lib/catalog/types";

export interface DepartureDraft {
  tour_id: string;
  start_date: string;
  end_date: string;
  capacity: number;
  price_per_person: number;
  is_peak: boolean;
}

/**
 * Departures a tour should have between two dates, from its schedule
 * (season months + departure weekdays). Seasons that raise prices mark the
 * departure as peak.
 */
export function planDepartures(tour: Pick<Tour, "id" | "days" | "basePrice" | "maxGuests" | "seasonMonths" | "departureWeekdays">, from: string, to: string, seasons: readonly Season[]): DepartureDraft[] {
  const drafts: DepartureDraft[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const month = Number(date.slice(5, 7));
    if (!tour.seasonMonths.includes(month) || !tour.departureWeekdays.includes(weekday(date))) continue;
    const season = seasonFor(date, seasons, "tour");
    drafts.push({
      tour_id: tour.id,
      start_date: date,
      end_date: addDays(date, Math.max(0, tour.days - 1)),
      capacity: tour.maxGuests,
      price_per_person: applySeason(tour.basePrice, season),
      is_peak: (season?.adjustmentPct ?? 0) > 0,
    });
  }
  return drafts;
}
