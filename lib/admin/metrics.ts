import "server-only";
import { holdsInventory } from "@/lib/booking/availability";
import { addDays, addMonths, eachNight, monthRange, todayString } from "@/lib/booking/dates";
import { listBookings, type BookingRow } from "@/lib/booking/service";
import { getCatalog } from "@/lib/catalog/queries";

export interface MonthValue {
  /** "YYYY-MM" */
  month: string;
  value: number;
}

export interface Dashboard {
  today: string;
  requests: BookingRow[];
  awaitingPayment: BookingRow[];
  arrivals: BookingRow[];
  inHouse: BookingRow[];
  /** Payments received this month, net of refunds (MXN). */
  collectedThisMonth: number;
  /** Outstanding balance of confirmed trips that have not ended (MXN). */
  receivable: number;
  /** Confirmed bookings created this month. */
  confirmedThisMonth: number;
  /** Share of cabin nights sold this month (0–100). */
  occupancyThisMonth: number;
  /** Net payments received per month, last six months. */
  revenueByMonth: MonthValue[];
  /** Cabin occupancy (0–100) per month, this month and the next five. */
  occupancyByMonth: MonthValue[];
  /** Confirmed sales by product for trips starting this year (MXN). */
  salesByKind: { stay: number; tour: number };
  activeCabins: number;
}

const ARRIVALS_WINDOW_DAYS = 14;

/** Numbers for the back-office home, computed from the bookings themselves. */
export async function getDashboard(): Promise<Dashboard> {
  const now = new Date();
  const today = todayString(now);
  const month = today.slice(0, 7);
  const [rows, { cabins }] = await Promise.all([listBookings({ limit: 2000 }), getCatalog()]);
  const activeCabins = cabins.filter((cabin) => cabin.isActive);
  const confirmed = rows.filter((row) => row.booking.status === "confirmed");

  // Payments are attributed to the month they were received in (business time zone).
  const revenue = new Map<string, number>();
  for (const row of rows) {
    for (const payment of row.payments) {
      if (payment.status !== "succeeded" || !payment.paidAt) continue;
      const key = todayString(new Date(payment.paidAt)).slice(0, 7);
      revenue.set(key, (revenue.get(key) ?? 0) + payment.amount - payment.refundedAmount);
    }
  }

  const holding = rows.filter((row) => row.booking.cabinIds.length > 0 && holdsInventory(row.booking, now));
  const occupancyFor = (key: string): number => {
    const { start, end } = monthRange(key);
    const nights = eachNight(start, addDays(end, 1));
    if (activeCabins.length === 0) return 0;
    const sold = holding.reduce(
      (sum, row) => sum + row.booking.cabinIds.length * nights.filter((night) => row.booking.startDate <= night && row.booking.endDate > night).length,
      0,
    );
    return Math.min(100, Math.round((sold / (activeCabins.length * nights.length)) * 100));
  };

  const year = today.slice(0, 4);
  const thisYear = confirmed.filter((row) => row.booking.startDate.startsWith(year));

  return {
    today,
    requests: rows.filter((row) => row.booking.status === "requested").reverse(),
    awaitingPayment: rows.filter((row) => row.holdActive),
    arrivals: confirmed
      .filter((row) => row.booking.startDate >= today && row.booking.startDate <= addDays(today, ARRIVALS_WINDOW_DAYS))
      .sort((a, b) => a.booking.startDate.localeCompare(b.booking.startDate)),
    inHouse: confirmed.filter((row) => row.booking.cabinIds.length > 0 && row.booking.startDate <= today && row.booking.endDate > today),
    collectedThisMonth: revenue.get(month) ?? 0,
    receivable: confirmed.filter((row) => row.booking.endDate >= today).reduce((sum, row) => sum + Math.max(0, row.booking.quote.total - row.paid), 0),
    confirmedThisMonth: confirmed.filter((row) => (row.booking.confirmedAt ?? row.booking.createdAt).startsWith(month)).length,
    occupancyThisMonth: occupancyFor(month),
    revenueByMonth: Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)).map((key) => ({ month: key, value: revenue.get(key) ?? 0 })),
    occupancyByMonth: Array.from({ length: 6 }, (_, i) => addMonths(month, i)).map((key) => ({ month: key, value: occupancyFor(key) })),
    salesByKind: {
      stay: thisYear.filter((row) => row.booking.kind === "stay").reduce((sum, row) => sum + row.booking.quote.total, 0),
      tour: thisYear.filter((row) => row.booking.kind === "tour").reduce((sum, row) => sum + row.booking.quote.total, 0),
    },
    activeCabins: activeCabins.length,
  };
}
