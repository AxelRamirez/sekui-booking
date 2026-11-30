import { addDays } from "@/lib/booking/dates";
import { getGuestBooking } from "@/lib/booking/service";
import { getSettings } from "@/lib/catalog/queries";
import { dictionaryFor } from "@/lib/i18n/dictionaries";
import { tr } from "@/lib/i18n/localized";

const escapeIcs = (value: string) => value.replace(/[\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
const icsDate = (date: string) => date.replaceAll("-", "");

/** Downloadable all-day .ics event for a confirmed booking. */
export async function GET(request: Request, { params }: RouteContext<"/api/bookings/[code]/calendar">) {
  const { code } = await params;
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const view = await getGuestBooking(code, token);
  if (!view || view.booking.status !== "confirmed") return new Response("Not found", { status: 404 });

  const { booking, tour } = view;
  const { brand } = await getSettings();
  const title = booking.kind === "stay" ? dictionaryFor(booking.locale).stay.summaryTitle : tr(tour?.name, booking.locale);
  // Stays end on check-out day (exclusive); tours include their last day.
  const end = booking.kind === "stay" ? booking.endDate : addDays(booking.endDate, 1);
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${brand.name}//Booking//EN`,
    "BEGIN:VEVENT",
    `UID:${booking.code}@booking`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${icsDate(booking.startDate)}`,
    `DTEND;VALUE=DATE:${icsDate(end)}`,
    `SUMMARY:${escapeIcs(`${brand.name} · ${title} (${booking.code})`)}`,
    `LOCATION:${escapeIcs(brand.address)}`,
    `DESCRIPTION:${escapeIcs(`${brand.fullName} — ${booking.code}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${booking.code}.ics"`,
    },
  });
}
