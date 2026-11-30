import { Photo } from "@/components/ui/Photo";
import { daysBetween } from "@/lib/booking/dates";
import { priceLineLabel } from "@/lib/booking/labels";
import type { BookingBundle } from "@/lib/booking/types";
import { getLocation } from "@/lib/content/locations";
import { intlLocales, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill, formatDate, formatMoney, plural } from "@/lib/i18n/format";
import { tr } from "@/lib/i18n/localized";
import { formatClock, type Settings } from "@/lib/settings/types";

/** Read-only trip details shared by confirmation, checkout and "My trip" pages. */
export function TripSummary({
  bundle,
  stay,
  locale,
  t,
  showLines = true,
}: {
  bundle: Pick<BookingBundle, "booking" | "tour" | "cabins">;
  /** Check-in / check-out times, shown for cabin stays. */
  stay: Settings["stay"];
  locale: Locale;
  t: Dictionary;
  showLines?: boolean;
}) {
  const { booking, tour, cabins } = bundle;
  const isStay = booking.kind === "stay";
  const longDate = (date: string) => formatDate(date, locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const clock = (time: string) => formatClock(time, intlLocales[locale]);
  const place = getLocation((isStay ? cabins[0]?.location : tour?.location) ?? "");
  const where = place ? `${place.name}, ${place.region[locale]}` : "";
  const addons = booking.quote.lines.filter((line) => line.kind === "addon").map((line) => tr(line.label, locale));

  const title = isStay ? t.stay.summaryTitle : tr(tour?.name, locale);
  const image = isStay ? cabins[0]?.image : tour?.image;
  const length = isStay
    ? plural(t.common.nights, daysBetween(booking.startDate, booking.endDate), locale)
    : tour
      ? fill(t.common.daysNights, { days: tour.days, nights: tour.nights })
      : "";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <span className="relative size-16 shrink-0 overflow-hidden rounded-xl">
          <Photo src={image ?? ""} alt="" sizes="64px" />
        </span>
        <div>
          <p className="heading text-2xl">{title}</p>
          <p className="text-sm text-muted">{[length, where].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="label">{isStay ? t.myTrip.checkIn : t.booking.departure}</dt>
          <dd className="font-semibold first-letter:uppercase">{longDate(booking.startDate)}</dd>
          {isStay && <dd className="text-sm text-muted">{clock(stay.checkInTime)}</dd>}
        </div>
        <div>
          <dt className="label">{isStay ? t.myTrip.checkOut : t.booking.return}</dt>
          <dd className="font-semibold first-letter:uppercase">{longDate(booking.endDate)}</dd>
          {isStay && <dd className="text-sm text-muted">{clock(stay.checkOutTime)}</dd>}
        </div>
        <div>
          <dt className="label">{isStay ? t.myTrip.guests : t.myTrip.travelers}</dt>
          <dd className="font-semibold">{plural(isStay ? t.common.guests : t.common.travelers, booking.guests, locale)}</dd>
        </div>
        {cabins.length > 0 && (
          <div>
            <dt className="label">{t.myTrip.cabins}</dt>
            <dd className="text-sm">{cabins.map((cabin) => tr(cabin.name, locale)).join(", ")}</dd>
          </div>
        )}
        {addons.length > 0 && (
          <div>
            <dt className="label">{t.booking.addons}</dt>
            <dd className="text-sm">{addons.join(", ")}</dd>
          </div>
        )}
      </dl>
      {showLines && (
        <div className="border-t border-line pt-4">
          <ul className="flex flex-col gap-1.5 text-sm">
            {booking.quote.lines.map((line, i) => (
              <li key={i} className="flex justify-between gap-4">
                <span className="text-muted">{priceLineLabel(line, t.booking.priceLines, locale)}</span>
                <span>{formatMoney(line.amount, locale)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-end justify-between border-t border-line pt-3">
            <span className="font-semibold">{t.common.total}</span>
            <span className="heading text-2xl">{formatMoney(booking.quote.total, locale)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
