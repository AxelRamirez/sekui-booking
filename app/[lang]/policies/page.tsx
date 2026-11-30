import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { getSettings } from "@/lib/catalog/queries";
import { intlLocales } from "@/lib/i18n/config";
import { fill, formatMoney } from "@/lib/i18n/format";
import { trList } from "@/lib/i18n/localized";
import { getDictionary, getI18n } from "@/lib/i18n/server";
import { formatClock } from "@/lib/settings/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.policies.title };
}

export default async function PoliciesPage() {
  const { locale, t } = await getI18n();
  const { policies, stay } = await getSettings();
  const p = t.policies;
  const clock = (time: string) => formatClock(time, intlLocales[locale]);
  const when = policies.balanceDueDays > 0 ? fill(t.booking.balanceWhen.before, { days: policies.balanceDueDays }) : t.booking.balanceWhen.arrival;
  const hasDeposit = policies.depositRate > 0 && policies.depositRate < 1;
  const tiers = [...policies.cancellationTiers].sort((a, b) => b.minDays - a.minDays);
  const rules = trList(stay.rules, locale);

  const sections = [
    { title: p.booking, body: fill(p.bookingBody, { cutoff: policies.tourCutoffDays, stayCutoff: policies.stayCutoffDays }) },
    {
      title: p.payments,
      body: hasDeposit ? fill(p.paymentsBody, { percent: Math.round(policies.depositRate * 100), when }) : t.booking.plans.full.body,
    },
    {
      title: p.stay,
      body: fill(p.stayBody, {
        checkIn: clock(stay.checkInTime),
        checkOut: clock(stay.checkOutTime),
        deposit: formatMoney(stay.securityDeposit, locale),
      }),
    },
    {
      title: p.reschedule,
      body: fill(p.rescheduleBody, {
        freeDays: policies.reschedule.freeDaysBefore,
        minDays: policies.reschedule.minDaysBefore,
        fee: formatMoney(policies.reschedule.fee, locale),
        max: policies.reschedule.maxCount,
      }),
    },
    { title: p.weather, body: t.weather.body },
  ];

  return (
    <>
      <PageHeader title={p.title} />
      <div className="container-page flex max-w-3xl flex-col gap-10 pb-24">
        {sections.map((section) => (
          <section key={section.title} className="border-t border-line pt-6">
            <h2 className="heading mb-3 text-2xl">{section.title}</h2>
            <p className="leading-relaxed text-muted">{section.body}</p>
          </section>
        ))}
        <section className="border-t border-line pt-6">
          <h2 className="heading mb-3 text-2xl">{p.cancellation}</h2>
          <ul className="list-disc pl-5 text-muted">
            {tiers.map((tier) => (
              <li key={tier.minDays}>{fill(p.cancellationTier, { days: tier.minDays, rate: Math.round(tier.refundRate * 100) })}</li>
            ))}
          </ul>
        </section>
        {rules.length > 0 && (
          <section className="border-t border-line pt-6">
            <h2 className="heading mb-3 text-2xl">{p.rules}</h2>
            <ul className="list-disc pl-5 text-muted">
              {rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
