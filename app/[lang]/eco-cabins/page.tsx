import type { Metadata } from "next";
import Link from "next/link";
import { StaySearchForm } from "@/components/booking/StaySearchForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Photo } from "@/components/ui/Photo";
import { getActiveCabins, getPublishedTours, getSettings } from "@/lib/catalog/queries";
import { locations } from "@/lib/content/locations";
import { intlLocales } from "@/lib/i18n/config";
import { fill, formatMoney } from "@/lib/i18n/format";
import { tr, trList } from "@/lib/i18n/localized";
import { localePath, routes } from "@/lib/i18n/paths";
import { getDictionary, getI18n } from "@/lib/i18n/server";
import { formatClock } from "@/lib/settings/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.ecoCabins.title, description: t.ecoCabins.subtitle };
}

export default async function CabinsPage() {
  const { locale, t } = await getI18n();
  const [settings, cabins, tours] = await Promise.all([getSettings(), getActiveCabins(), getPublishedTours()]);
  const c = t.ecoCabins;
  const { images, stay, policies } = settings;
  const money = (amount: number) => formatMoney(amount, locale);
  const clock = (time: string) => formatClock(time, intlLocales[locale]);
  const stayHref = localePath(locale, routes.stay);
  const contactHref = localePath(locale, routes.contact);
  const canBook = locations.some((location) => location.bookable && cabins.some((cabin) => cabin.location === location.slug));

  const amenities = trList(stay.amenities, locale);
  const rules = trList(stay.rules, locale);
  const taxNote =
    policies.taxRate <= 0 ? "" : policies.pricesIncludeTax ? t.common.taxIncluded : fill(t.common.taxAdded, { percent: Math.round(policies.taxRate * 100) });
  const goodToKnow = [
    fill(c.checkInOut, { checkIn: clock(stay.checkInTime), checkOut: clock(stay.checkOutTime) }),
    policies.depositRate > 0 && policies.depositRate < 1 ? fill(c.depositNote, { percent: Math.round(policies.depositRate * 100) }) : "",
    stay.securityDeposit > 0 ? fill(c.securityNote, { amount: money(stay.securityDeposit) }) : "",
    c.bathNote,
  ].filter(Boolean);

  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />

      {canBook && (
        <section className="container-page mb-12">
          <div className="card p-5 sm:p-6">
            <p className="heading mb-4 text-2xl">{c.reserve}</p>
            <StaySearchForm action={stayHref} copy={t.stay.search} />
          </div>
        </section>
      )}

      <nav className="container-page mb-16 grid gap-4 sm:grid-cols-2">
        {locations.map((location) => (
          <a key={location.slug} href={`#${location.slug}`} className="group relative block aspect-[16/10] overflow-hidden rounded-card">
            <Photo src={images[location.image]} alt={location.name} preload sizes="(min-width: 640px) 50vw, 100vw" className="transition duration-700 group-hover:scale-105" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/5" />
            <div className="absolute inset-x-0 bottom-0 p-6 text-white sm:p-8">
              <p className="text-xs tracking-[0.2em] uppercase opacity-80">{location.region[locale]}</p>
              <p className="heading text-4xl sm:text-5xl">{location.name}</p>
              <p className="mt-1 text-sm opacity-90">{location.tagline[locale]}</p>
            </div>
          </a>
        ))}
      </nav>

      {locations.map((location) => {
        const here = cabins.filter((cabin) => cabin.location === location.slug);
        const bookable = location.bookable && here.length > 0;
        const hasTours = tours.some((tour) => tour.location === location.slug);
        return (
          <section key={location.slug} id={location.slug} className="container-page scroll-mt-24 pb-20">
            <div className="mb-10 grid gap-8 border-t border-line pt-10 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <div>
                <p className="eyebrow mb-3">
                  {location.region[locale]}
                  {here.length > 0 && ` · ${fill(c.cabins[here.length === 1 ? "one" : "other"], { count: here.length })}`}
                </p>
                <h2 className="heading text-4xl sm:text-6xl">{location.name}</h2>
              </div>
              <div className="flex flex-col gap-4 text-muted">
                <p className="text-lg">{location.description[locale]}</p>
                <p className="text-sm">
                  <span className="font-semibold text-fg">{c.gettingThere}:</span> {location.gettingThere[locale]}
                </p>
                <div className="flex flex-wrap gap-3">
                  {bookable && (
                    <Link href={stayHref} className="btn btn-primary btn-sm w-fit">
                      {c.reserve} ↗
                    </Link>
                  )}
                  {hasTours && (
                    <Link href={localePath(locale, routes.tours)} className="btn btn-outline btn-sm w-fit border-line text-fg">
                      {c.toursCta} ↗
                    </Link>
                  )}
                  {!bookable && (
                    <Link href={contactHref} className="btn btn-outline btn-sm w-fit border-line text-fg">
                      {c.contactCta} ↗
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {here.length > 0 && (
              <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
                {here.map((cabin) => (
                  <article key={cabin.id} id={cabin.slug} className="card flex scroll-mt-24 flex-col overflow-hidden">
                    <div className="relative aspect-[4/3]">
                      <Photo src={cabin.image} alt={tr(cabin.name, locale)} sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" />
                    </div>
                    <div className="flex flex-1 flex-col gap-3 p-6">
                      <h3 className="heading text-3xl">{tr(cabin.name, locale)}</h3>
                      <p className="text-sm text-muted">
                        {fill(c.sleeps, { count: cabin.capacity })} · {cabin.hasBathroom ? c.bathroom : c.noBathroom}
                      </p>
                      <p className="text-muted">{tr(cabin.description, locale)}</p>
                      <ul className="flex flex-wrap gap-2">
                        {trList(cabin.features, locale).map((feature) => (
                          <li key={feature} className="rounded-control border border-line px-3 py-1 text-xs">
                            {feature}
                          </li>
                        ))}
                      </ul>
                      {location.bookable && (cabin.rateWeekday > 0 || cabin.rateWeekend > 0) && (
                        <div className="mt-auto border-t border-line pt-4 text-sm">
                          <dl className="grid grid-cols-2 gap-3">
                            <div>
                              <dt className="text-xs text-muted">{c.weekday}</dt>
                              <dd className="font-semibold">{money(cabin.rateWeekday)}</dd>
                            </div>
                            <div>
                              <dt className="text-xs text-muted">{c.weekend}</dt>
                              <dd className="font-semibold">{money(cabin.rateWeekend)}</dd>
                            </div>
                          </dl>
                          <p className="mt-2 text-xs text-muted">
                            {c.ratesNote} {taxNote}
                          </p>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}

            {bookable && (
              <div className="mt-12 grid gap-6 lg:grid-cols-2">
                {amenities.length > 0 && (
                  <div className="rounded-card bg-sunken p-8">
                    <h3 className="heading mb-5 text-2xl">{c.amenities}</h3>
                    <ul className="grid gap-3 text-sm sm:grid-cols-2">
                      {amenities.map((amenity) => (
                        <li key={amenity} className="flex gap-3">
                          <span className="text-success" aria-hidden>
                            ✓
                          </span>
                          {amenity}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="rounded-card border border-line p-8">
                  <h3 className="heading mb-2 text-2xl">{c.activities.title}</h3>
                  <p className="mb-5 text-sm text-muted">{c.activities.body}</p>
                  <ul className="flex flex-wrap gap-2">
                    {c.activities.items.map((activity) => (
                      <li key={activity} className="rounded-control bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg">
                        {activity}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-card border border-line p-8">
                  <h3 className="heading mb-5 text-2xl">{c.goodToKnow}</h3>
                  <ul className="grid gap-3 text-sm">
                    {goodToKnow.map((item) => (
                      <li key={item} className="flex gap-3">
                        <span className="text-highlight" aria-hidden>
                          ✦
                        </span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
                {rules.length > 0 && (
                  <div className="rounded-card border border-line p-8">
                    <h3 className="heading mb-5 text-2xl">{c.rules}</h3>
                    <ul className="grid gap-3 text-sm">
                      {rules.map((rule) => (
                        <li key={rule} className="flex gap-3">
                          <span className="text-muted" aria-hidden>
                            —
                          </span>
                          {rule}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex flex-col items-start gap-4 rounded-card bg-fg p-8 text-bg lg:col-span-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="max-w-2xl">{c.groupNote}</p>
                  <Link href={contactHref} className="btn shrink-0 bg-bg text-fg">
                    {c.groupCta} ↗
                  </Link>
                </div>
              </div>
            )}
          </section>
        );
      })}

      <section className="container-page grid gap-10 pb-24 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="prose-body text-lg">
          {c.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {(["cabinsGalleryA", "cabinsGalleryB", "cabinsGalleryC", "cabinsGalleryD"] as const).map((image) => (
            <div key={image} className="relative aspect-[4/3] overflow-hidden rounded-card">
              <Photo src={images[image]} alt="" sizes="(min-width: 1024px) 25vw, 50vw" />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
