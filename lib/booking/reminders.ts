import "server-only";
import { getSettings } from "@/lib/catalog/queries";
import { bookingsWithEmail, sendBookingEmail } from "@/lib/email/send";
import { addDays, todayString } from "./dates";
import { expireStaleHolds, listBookings } from "./service";

export interface DailyJobsResult {
  /** Unpaid bookings whose payment window ended and were released. */
  expired: number;
  /** Arrival reminders sent to guests. */
  reminders: number;
}

/**
 * Housekeeping that runs once a day (cron) or on demand from the back office:
 * releases expired holds and emails each confirmed guest a reminder N days
 * before arrival, once per configured day.
 */
export async function runDailyJobs(origin?: string): Promise<DailyJobsResult> {
  const expired = await expireStaleHolds();
  const settings = await getSettings();
  const today = todayString(new Date());
  let reminders = 0;

  for (const days of settings.notifications.reminderDays) {
    const arrival = addDays(today, days);
    const tag = `reminder-${days}`;
    const due = (await listBookings({ status: "confirmed", from: arrival, to: arrival, limit: 500 })).filter((row) => row.booking.leadGuest.email);
    const alreadySent = await bookingsWithEmail(tag, due.map((row) => row.booking.id));
    for (const row of due) {
      if (alreadySent.has(row.booking.id)) continue;
      await sendBookingEmail("reminder", row, { origin, tag });
      reminders += 1;
    }
  }
  return { expired, reminders };
}
