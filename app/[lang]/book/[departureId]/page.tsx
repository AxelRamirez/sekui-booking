import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BookingForm } from "@/components/booking/BookingForm";
import { paymentOptionsFor } from "@/components/booking/payment-options";
import { tourFacts } from "@/components/tours/TourCard";
import { isOpen } from "@/lib/booking/availability";
import { todayString } from "@/lib/booking/dates";
import { parseTripSearch } from "@/lib/booking/search-params";
import { getDepartureAvailability } from "@/lib/booking/service";
import { getActiveAddons, getPublishedTours, getSettings } from "@/lib/catalog/queries";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { tr } from "@/lib/i18n/localized";
import { localePath, routes } from "@/lib/i18n/paths";
import { getDictionary, getI18n } from "@/lib/i18n/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.booking.title, robots: { index: false } };
}

export default async function BookPage({ params, searchParams }: PageProps<"/[lang]/book/[departureId]">) {
  const { locale, t } = await getI18n();

  return (
    <div className="container-page py-10 pb-24">
      <h1 className="heading mb-8 text-4xl sm:text-5xl text-center">{t.booking.title}</h1>
      <Suspense fallback={<div className="card h-[36rem] animate-pulse" />}>
        <BookingLoader params={params} searchParams={searchParams} locale={locale} t={t} />
      </Suspense>
    </div>
  );
}

async function BookingLoader({
  params,
  searchParams,
  locale,
  t,
}: {
  params: Promise<{ departureId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  locale: Locale;
  t: Dictionary;
}) {
  await connection();
  const now = new Date();
  const { departureId } = await params;
  if (!UUID.test(departureId)) notFound();

  const search = parseTripSearch(await searchParams, now);
  const [availability, tours, addons, settings] = await Promise.all([
    getDepartureAvailability(departureId),
    getPublishedTours(),
    getActiveAddons("tour"),
    getSettings(),
  ]);
  const tour = availability && tours.find((item) => item.id === availability.departure.tourId);
  if (!availability || !tour) notFound();

  const { departure, spotsLeft } = availability;

  if (!isOpen(availability)) {
    return (
      <div className="card mx-auto max-w-xl p-8 text-center">
        <p className="text-lg">{t.booking.failures.unavailable}</p>
        <Link href={localePath(locale, routes.tour(tour.slug))} className="btn btn-primary mt-6">
          {t.common.viewTour}
        </Link>
      </div>
    );
  }

  return (
    <BookingForm
      locale={locale}
      copy={{ booking: t.booking, common: t.common, installments: t.myTrip.installments }}
      today={todayString(now)}
      policiesUrl={localePath(locale, routes.policies)}
      payment={paymentOptionsFor(settings, departure.startDate, now)}
      departure={{
        id: departure.id,
        startDate: departure.startDate,
        endDate: departure.endDate,
        pricePerPerson: departure.pricePerPerson,
        isPeak: departure.isPeak,
        spotsLeft,
      }}
      tour={{ name: tr(tour.name, locale), facts: tourFacts(tour, t), image: tour.image, nights: tour.nights }}
      initialGuests={search.guests}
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
