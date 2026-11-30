import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { payOutstanding } from "@/app/actions/booking";
import { TripSummary } from "@/components/booking/TripSummary";
import { bookingStatusTone, StatusPill } from "@/components/ui/AvailabilityBadge";
import { getGuestBooking } from "@/lib/booking/service";
import type { BookingEvent } from "@/lib/booking/types";
import { getSettings } from "@/lib/catalog/queries";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill, formatDate, formatMoney } from "@/lib/i18n/format";
import { localePath, routes } from "@/lib/i18n/paths";
import { getDictionary, getI18n } from "@/lib/i18n/server";
import { isCardPaymentAvailable } from "@/lib/payments/provider";
import { whatsappUrl, type Settings } from "@/lib/settings/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.myTrip.title, robots: { index: false } };
}

export default async function ManageTripPage({ params, searchParams }: PageProps<"/[lang]/my-trip/[code]">) {
  const { locale, t } = await getI18n();
  return (
    <div className="container-page max-w-6xl py-12 pb-24">
      <Suspense fallback={<p className="text-muted">{t.common.loading}</p>}>
        <ManageTrip params={params} searchParams={searchParams} locale={locale} t={t} />
      </Suspense>
    </div>
  );
}

function eventLabel(event: BookingEvent, t: Dictionary, locale: Locale): string {
  const data = event.data ?? {};
  const template: string | undefined = t.myTrip.events[event.type];
  if (!template) return event.type;
  return fill(template, {
    amount: typeof data.amount === "number" ? formatMoney(data.amount, locale) : "",
    from: typeof data.from === "string" ? formatDate(data.from, locale) : "",
    to: typeof data.to === "string" ? formatDate(data.to, locale) : "",
  });
}

/** Bank details for guests who pay by transfer, with a WhatsApp shortcut to send the receipt. */
function TransferBox({ settings, code, amount, t, locale }: { settings: Settings; code: string; amount?: number; t: Dictionary; locale: Locale }) {
  const { bank, brand } = settings;
  if (!bank.clabe && !bank.account) return null;
  const copy = t.myTrip.transfer;
  const rows = [
    [copy.bank, bank.bank],
    [copy.clabe, bank.clabe],
    [copy.account, bank.account],
    [copy.holder, bank.holder],
    [copy.reference, code],
  ].filter(([, value]) => value);

  return (
    <div className="rounded-card bg-sunken p-5 text-sm">
      <p className="font-semibold">{copy.title}</p>
      <p className="mt-1 text-muted">{copy.body}</p>
      {amount !== undefined && <p className="mt-3 font-semibold">{fill(t.myTrip.amountDue, { amount: formatMoney(amount, locale) })}</p>}
      <dl className="mt-3 grid gap-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right font-mono font-semibold break-all">{value}</dd>
          </div>
        ))}
      </dl>
      {brand.whatsapp && (
        <a
          href={`${whatsappUrl(brand.whatsapp)}?text=${encodeURIComponent(fill(copy.proofMessage, { code }))}`}
          target="_blank"
          rel="noreferrer"
          className="btn btn-outline btn-sm mt-4"
        >
          {copy.sendProof}
        </a>
      )}
    </div>
  );
}

async function ManageTrip({
  params,
  searchParams,
  locale,
  t,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  locale: Locale;
  t: Dictionary;
}) {
  await connection();
  const { code } = await params;
  const query = await searchParams;
  const token = typeof query.t === "string" ? query.t : "";
  const [view, settings] = await Promise.all([getGuestBooking(decodeURIComponent(code), token), getSettings()]);
  const m = t.myTrip;

  if (!view) {
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <p>{m.lookup.notFound}</p>
        <Link href={localePath(locale, routes.myTrip)} className="btn btn-primary mt-6">
          {m.lookup.submit}
        </Link>
      </div>
    );
  }

  const { booking, payments, paid, balance, schedule, next, reschedule, cancellation } = view;
  const { policies, brand } = settings;
  const isStay = booking.kind === "stay";
  const cardAvailable = isCardPaymentAvailable();
  const money = (amount: number) => formatMoney(amount, locale);
  const notices: Record<string, string> = {
    requested: m.requestSent,
    held: m.bookingHeld,
    rescheduled: m.rescheduleDone,
    cancelled: m.cancelDone,
  };
  const notice = typeof query.notice === "string" ? notices[query.notice] : query.canceled ? t.booking.canceledNotice : null;
  const error =
    query.error === "unavailable"
      ? isStay
        ? t.booking.stayUnavailable
        : t.booking.failures.unavailable
      : typeof query.error === "string"
        ? t.common.genericError
        : null;
  const awaitingPayment = booking.status === "pending_payment" || booking.status === "expired";
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="code" value={booking.code} />
      <input type="hidden" name="token" value={booking.accessToken} />
    </>
  );
  const manageLink = (path: string) => `${localePath(locale, `/my-trip/${booking.code}/${path}`)}?t=${encodeURIComponent(booking.accessToken)}`;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">{m.title}</p>
          <h1 className="heading font-mono text-4xl tracking-wider">{booking.code}</h1>
        </div>
        <StatusPill tone={bookingStatusTone[booking.status]}>{m.status[booking.status]}</StatusPill>
      </div>

      {notice && <div className="rounded-card border border-success/40 bg-success/10 p-4 text-success">{notice}</div>}
      {error && <div className="rounded-card border border-danger/40 bg-danger/10 p-4 text-danger">{error}</div>}

      {booking.status === "requested" && <div className="card border-warning/50 p-5">{m.requestedNotice}</div>}
      {booking.status === "declined" && <div className="card border-danger/40 p-5">{m.declinedNotice}</div>}

      {awaitingPayment && (
        <div className="card flex flex-col gap-4 border-warning/50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p>{m.pendingNotice}</p>
              {next && <p className="mt-1 font-semibold">{fill(m.amountDue, { amount: money(next.outstanding) })}</p>}
              {booking.status === "pending_payment" && booking.holdExpiresAt && (
                <p className="mt-1 text-sm text-muted">
                  {fill(m.holdUntil, {
                    date: formatDate(booking.holdExpiresAt, locale, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }),
                  })}
                </p>
              )}
            </div>
            {cardAvailable && next && (
              <form action={payOutstanding}>
                {hidden}
                <button type="submit" className="btn btn-primary">
                  {fill(m.payByCard, { amount: money(next.outstanding) })}
                </button>
              </form>
            )}
          </div>
          {booking.status === "pending_payment" && next && <TransferBox settings={settings} code={booking.code} t={t} locale={locale} />}
        </div>
      )}

      <div className="grid gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <section className="card p-6">
            <h2 className="heading mb-5 text-2xl">{m.tripDetails}</h2>
            <TripSummary bundle={view} stay={settings.stay} locale={locale} t={t} />
          </section>

          <section className="card p-6">
            <h2 className="heading mb-4 text-2xl">{isStay ? m.guests : m.travelers}</h2>
            {booking.travelers.length > 0 ? (
              <ul className="divide-y divide-line">
                {booking.travelers.map((traveler, i) => (
                  <li key={i} className="flex justify-between gap-4 py-2 text-sm">
                    <span className="font-medium">{traveler.fullName}</span>
                    <span className="text-muted">{traveler.dietary}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm font-medium">
                {booking.leadGuest.firstName} {booking.leadGuest.lastName}
              </p>
            )}
            <p className="mt-4 text-sm text-muted">{[booking.leadGuest.email, booking.leadGuest.phone].filter(Boolean).join(" · ")}</p>
            {booking.notes && <p className="mt-2 text-sm text-muted">“{booking.notes}”</p>}
          </section>

          <section className="card p-6">
            <h2 className="heading mb-4 text-2xl">{m.history}</h2>
            <ol className="flex flex-col gap-3 border-l border-line pl-5 text-sm">
              {[...booking.history].reverse().map((event, i) => (
                <li key={i} className="relative">
                  <span className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full bg-accent" />
                  <span className="font-medium">{eventLabel(event, t, locale)}</span>
                  <span className="block text-xs text-muted">
                    {formatDate(event.at, locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="flex flex-col gap-6">
          <section className="card p-6">
            <h2 className="heading mb-4 text-2xl">{m.schedule}</h2>
            <ul className="flex flex-col gap-3">
              {schedule.map((item) => (
                <li key={item.key} className="flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium">{m.installments[item.key]}</p>
                    <p className="text-xs text-muted">{fill(m.due, { date: formatDate(item.dueDate, locale) })}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">{money(item.amount)}</p>
                    {item.outstanding === 0 ? (
                      <StatusPill tone="success">{m.paid}</StatusPill>
                    ) : (
                      <span className="text-xs text-muted">
                        {m.outstanding}: {money(item.outstanding)}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <dl className="mt-5 grid gap-1 border-t border-line pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">{m.totalPaid}</dt>
                <dd className="font-semibold">{money(paid)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">{m.balance}</dt>
                <dd className="font-semibold">{balance === 0 ? m.paidInFull : money(balance)}</dd>
              </div>
            </dl>
            {booking.status === "confirmed" && next && (
              <div className="mt-5 flex flex-col gap-4">
                {cardAvailable && (
                  <form action={payOutstanding}>
                    {hidden}
                    <button type="submit" className="btn btn-primary w-full">
                      {fill(m.payNext, { amount: money(next.outstanding) })}
                    </button>
                  </form>
                )}
                <TransferBox settings={settings} code={booking.code} amount={next.outstanding} t={t} locale={locale} />
              </div>
            )}
          </section>

          {payments.length > 0 && (
            <section className="card p-6">
              <h2 className="heading mb-4 text-2xl">{m.payments}</h2>
              <ul className="flex flex-col gap-2 text-sm">
                {payments.map((payment) => (
                  <li key={payment.id} className="flex justify-between gap-3">
                    <span className="text-muted">{formatDate(payment.paidAt ?? payment.createdAt, locale)}</span>
                    <span>
                      {money(payment.amount)}
                      {payment.refundedAmount > 0 && <span className="ml-2 text-xs text-danger">−{money(payment.refundedAmount)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {booking.status === "confirmed" && (
            <section className="card flex flex-col gap-3 p-6">
              <h2 className="heading mb-1 text-2xl">{m.actions}</h2>
              {isStay ? (
                <p className="text-sm text-muted">{m.stayChange}</p>
              ) : reschedule.allowed ? (
                <Link href={manageLink("reschedule")} className="btn btn-outline">
                  {m.reschedule}
                </Link>
              ) : (
                <p className="text-sm text-muted">
                  {fill(m.rescheduleNotAllowed, { days: policies.reschedule.minDaysBefore, max: policies.reschedule.maxCount })}
                </p>
              )}
              {cancellation.allowed && (
                <Link href={manageLink("cancel")} className="btn btn-ghost text-danger">
                  {m.cancel}
                </Link>
              )}
              <a href={`/api/bookings/${booking.code}/calendar?t=${encodeURIComponent(booking.accessToken)}`} className="text-center text-sm underline underline-offset-4">
                {t.confirmation.addToCalendar}
              </a>
            </section>
          )}

          {brand.whatsapp && (
            <a href={whatsappUrl(brand.whatsapp)} target="_blank" rel="noreferrer" className="text-center text-sm underline underline-offset-4">
              {t.common.whatsapp}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
