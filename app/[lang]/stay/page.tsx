import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { paymentOptionsFor } from "@/components/booking/payment-options";
import { StayBookingForm } from "@/components/booking/StayBookingForm";
import { StaySearchForm } from "@/components/booking/StaySearchForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { addDays, isDateString, todayString } from "@/lib/booking/dates";
import { searchStay, stayDatesProblem } from "@/lib/booking/service";
import { getActiveAddons, getSettings } from "@/lib/catalog/queries";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/format";
import { tr } from "@/lib/i18n/localized";
import { localePath, routes } from "@/lib/i18n/paths";
import { getDictionary, getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.stay.title, description: t.stay.subtitle };
}

export default async function StayPage({ searchParams }: PageProps<"/[lang]/stay">) {
  const { locale, t } = await getI18n();

  return (
    <>
      <PageHeader title={t.stay.title} subtitle={t.stay.subtitle} />
      <div className="container-page pb-24">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-card bg-sunken" />}>
          <StaySearch searchParams={searchParams} locale={locale} t={t} />
        </Suspense>
      </div>
    </>
  );
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function StaySearch({
  searchParams,
  locale,
  t,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  locale: Locale;
  t: Dictionary;
}) {
  await connection();
  const now = new Date();
  const query = await searchParams;
  const settings = await getSettings();
  const { policies } = settings;

  const checkIn = first(query.in) ?? "";
  const checkOut = first(query.out) ?? "";
  const guestsParam = Number(first(query.guests));
  const guests = Number.isInteger(guestsParam) && guestsParam > 0 ? Math.min(guestsParam, 40) : 2;
  const hasDates = Boolean(checkIn || checkOut);
  const valid = hasDates && !stayDatesProblem(checkIn, checkOut, now, policies);

  return (
    <div className="flex flex-col gap-10">
      <div className="card p-5">
        <StaySearchForm
          action={localePath(locale, routes.stay)}
          copy={t.stay.search}
          minCheckIn={addDays(todayString(now), policies.stayCutoffDays)}
          initial={{ checkIn: isDateString(checkIn) ? checkIn : undefined, checkOut: isDateString(checkOut) ? checkOut : undefined, guests }}
        />
      </div>

      {!hasDates && <p className="card p-8 text-center text-muted">{t.stay.pickDates}</p>}
      {hasDates && !valid && (
        <p role="alert" className="rounded-card border border-warning/40 bg-warning/10 p-6 text-center text-warning">
          {fill(t.stay.invalidDates, { days: policies.stayCutoffDays, max: policies.maxStayNights })}
        </p>
      )}
      {valid && <StayResults checkIn={checkIn} checkOut={checkOut} guests={guests} now={now} locale={locale} t={t} />}
    </div>
  );
}

async function StayResults({
  checkIn,
  checkOut,
  guests,
  now,
  locale,
  t,
}: {
  checkIn: string;
  checkOut: string;
  guests: number;
  now: Date;
  locale: Locale;
  t: Dictionary;
}) {
  const [search, addons, settings] = await Promise.all([searchStay(checkIn, checkOut), getActiveAddons("stay"), getSettings()]);

  if (!search.options.some((option) => option.available)) {
    return <p className="card p-8 text-center text-muted">{t.stay.noneAvailable}</p>;
  }

  return (
    <StayBookingForm
      // New dates are a new search: start the form over.
      key={`${checkIn}_${checkOut}_${guests}`}
      locale={locale}
      copy={{
        stay: t.stay,
        booking: t.booking,
        common: t.common,
        installments: t.myTrip.installments,
        bathroom: t.ecoCabins.bathroom,
        noBathroom: t.ecoCabins.noBathroom,
      }}
      today={todayString(now)}
      policiesUrl={localePath(locale, routes.policies)}
      payment={paymentOptionsFor(settings, checkIn, now)}
      checkIn={checkIn}
      checkOut={checkOut}
      minNights={search.minNights}
      cabins={search.options.map(({ cabin, available, rates, total }) => ({
        id: cabin.id,
        name: cabin.name,
        description: tr(cabin.description, locale),
        image: cabin.image,
        capacity: cabin.capacity,
        hasBathroom: cabin.hasBathroom,
        available,
        rates: rates.map((night) => night.rate),
        total,
      }))}
      initialGuests={guests}
      addons={addons.map((addon) => ({
        id: addon.id,
        name: addon.name,
        description: tr(addon.description, locale),
        price: addon.price,
        unit: addon.unit,
      }))}
    />
  );
}
