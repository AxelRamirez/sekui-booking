"use client";

import { startTransition, useActionState, useMemo, useRef, useState } from "react";
import { startBooking } from "@/app/actions/booking";
import { initialFormState } from "@/app/actions/form-state";
import { Photo } from "@/components/ui/Photo";
import { priceLineLabel } from "@/lib/booking/labels";
import { quoteTour, type QuoteAddon } from "@/lib/booking/pricing";
import type { LeadGuest, PaymentMethod, PaymentPlan, Traveler } from "@/lib/booking/types";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill, formatDate, formatDateRange, formatMoney, plural } from "@/lib/i18n/format";
import { tr } from "@/lib/i18n/localized";
import {
  DEFAULT_COUNTRY,
  defaultMethod,
  FieldError,
  FormAlert,
  LeadGuestFields,
  PaymentStep,
  StepNav,
  SummaryTotals,
  taxNote,
  useFormSteps,
  usePaymentSchedule,
  type PaymentOptions,
} from "./form-parts";

const STEPS = ["trip", "travelers", "payment"] as const;

export interface FormAddon extends QuoteAddon {
  description: string;
}

interface BookingFormProps {
  locale: Locale;
  copy: { booking: Dictionary["booking"]; common: Dictionary["common"]; installments: Dictionary["myTrip"]["installments"] };
  today: string;
  policiesUrl: string;
  payment: PaymentOptions;
  departure: { id: string; startDate: string; endDate: string; pricePerPerson: number; isPeak: boolean; spotsLeft: number };
  tour: { name: string; facts: string; image: string; nights: number };
  initialGuests: number;
  addons: FormAddon[];
}

export function BookingForm({ locale, copy, today, policiesUrl, payment, departure, tour, initialGuests, addons }: BookingFormProps) {
  const b = copy.booking;
  const money = (amount: number) => formatMoney(amount, locale);
  const [state, dispatch, pending] = useActionState(startBooking, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  const steps = useFormSteps(formRef, STEPS.length);
  const { step, setStep, goTo } = steps;

  const maxGuests = departure.spotsLeft;
  const [guests, setGuests] = useState(Math.max(1, Math.min(initialGuests, maxGuests)));
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [lead, setLead] = useState<LeadGuest>({ firstName: "", lastName: "", email: "", phone: "", country: DEFAULT_COUNTRY[locale] });
  const [travelers, setTravelers] = useState<Traveler[]>(() =>
    Array.from({ length: Math.max(1, Math.min(initialGuests, maxGuests)) }, () => ({ fullName: "", dietary: "" })),
  );
  const [notes, setNotes] = useState("");
  const [plan, setPlan] = useState<PaymentPlan>(payment.plans.includes("deposit") ? "deposit" : "full");
  const [method, setMethod] = useState<PaymentMethod>(defaultMethod(payment));
  const [terms, setTerms] = useState(false);

  const bookingQuote = useMemo(
    () =>
      quoteTour({
        pricePerPerson: departure.pricePerPerson,
        guests,
        nights: tour.nights,
        addons: addons.filter((addon) => addonIds.includes(addon.id)),
        tax: { rate: payment.policies.taxRate, included: payment.policies.pricesIncludeTax },
      }),
    [departure.pricePerPerson, guests, tour.nights, addons, addonIds, payment.policies.taxRate, payment.policies.pricesIncludeTax],
  );
  const schedule = usePaymentSchedule(payment, plan, bookingQuote.total, today, departure.startDate);
  const payingNow = payment.mode === "direct" && method === "card";

  function changeGuests(next: number) {
    const value = Math.max(1, Math.min(maxGuests, next));
    setGuests(value);
    setTravelers((current) => Array.from({ length: value }, (_, i) => current[i] ?? { fullName: "", dietary: "" }));
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!steps.validateAll()) return;
    const formData = new FormData(event.currentTarget);
    // Dispatch manually so React doesn't reset the (controlled) form on error.
    startTransition(() => dispatch(formData));
  }

  const longDate = (date: string) => formatDate(date, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="grid scroll-mt-28 grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="departureId" value={departure.id} />

      <div className="flex flex-col gap-8">
        <StepNav labels={STEPS.map((key) => b.steps[key])} step={step} onSelect={(index) => (index < step ? setStep(index) : goTo(index))} />
        <FormAlert state={state} />

        {/* Step 1 — trip */}
        <fieldset data-step={0} hidden={step !== 0} className="flex flex-col gap-8">
          <legend className="sr-only">{b.steps.trip}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="card p-4">
              <p className="label">{b.departure}</p>
              <p className="text-lg font-semibold first-letter:uppercase">{longDate(departure.startDate)}</p>
            </div>
            <div className="card p-4">
              <p className="label">{b.return}</p>
              <p className="text-lg font-semibold first-letter:uppercase">{longDate(departure.endDate)}</p>
            </div>
          </div>

          <div>
            <p className="label">{b.guests}</p>
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => changeGuests(guests - 1)} disabled={guests <= 1} className="btn btn-outline size-11 !p-0 text-xl" aria-label="−">
                −
              </button>
              <output className="heading w-10 text-center text-3xl">{guests}</output>
              <input type="hidden" name="guests" value={guests} />
              <button type="button" onClick={() => changeGuests(guests + 1)} disabled={guests >= maxGuests} className="btn btn-outline size-11 !p-0 text-xl" aria-label="+">
                +
              </button>
              <span className="text-sm text-muted">{plural(copy.common.spotsLeft, departure.spotsLeft, locale)}</span>
            </div>
          </div>

          {addons.length > 0 && (
            <div>
              <p className="label">{b.addons}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {addons.map((addon) => (
                  <label key={addon.id} className="choice flex gap-3">
                    <input
                      type="checkbox"
                      name="addons"
                      value={addon.id}
                      checked={addonIds.includes(addon.id)}
                      onChange={(e) => setAddonIds((current) => (e.target.checked ? [...current, addon.id] : current.filter((id) => id !== addon.id)))}
                      className="mt-1 size-4 accent-[var(--accent)]"
                    />
                    <span>
                      <span className="block font-semibold">{tr(addon.name, locale)}</span>
                      <span className="block text-sm text-muted">{addon.description}</span>
                      <span className="mt-1 block text-sm">
                        {money(addon.price)} <span className="text-muted">{b.addonUnit[addon.unit]}</span>
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button type="button" onClick={() => goTo(1)} className="btn btn-primary">
              {copy.common.continue}
            </button>
          </div>
        </fieldset>

        {/* Step 2 — travelers */}
        <fieldset data-step={1} hidden={step !== 1} className="flex flex-col gap-8">
          <legend className="heading mb-4 text-2xl">{b.leadGuest}</legend>
          <LeadGuestFields locale={locale} copy={b} lead={lead} onChange={setLead} state={state} />

          <div>
            <h3 className="heading mb-4 text-2xl">{b.travelers}</h3>
            <FieldError state={state} field="travelers" />
            <div className="flex flex-col gap-4">
              {travelers.map((traveler, i) => (
                <div key={i} className="grid gap-3 sm:grid-cols-2">
                  <label>
                    <span className="label">{fill(b.travelerName, { number: i + 1 })}</span>
                    <input
                      name={`traveler_${i}`}
                      required
                      className="field"
                      value={traveler.fullName}
                      placeholder={i === 0 ? `${lead.firstName} ${lead.lastName}`.trim() : undefined}
                      onFocus={() => {
                        if (i === 0 && !traveler.fullName && lead.firstName) {
                          setTravelers((current) => current.map((t, j) => (j === 0 ? { ...t, fullName: `${lead.firstName} ${lead.lastName}`.trim() } : t)));
                        }
                      }}
                      onChange={(e) => setTravelers((current) => current.map((t, j) => (j === i ? { ...t, fullName: e.target.value } : t)))}
                    />
                  </label>
                  <label>
                    <span className="label">
                      {b.dietary} <span className="font-normal">({copy.common.optional})</span>
                    </span>
                    <input
                      name={`dietary_${i}`}
                      className="field"
                      placeholder={b.dietaryPlaceholder}
                      value={traveler.dietary}
                      onChange={(e) => setTravelers((current) => current.map((t, j) => (j === i ? { ...t, dietary: e.target.value } : t)))}
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>

          <label>
            <span className="label">
              {b.notes} <span className="font-normal">({copy.common.optional})</span>
            </span>
            <textarea name="notes" rows={3} className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>

          <div className="flex justify-between">
            <button type="button" onClick={() => setStep(0)} className="btn btn-ghost">
              ← {copy.common.back}
            </button>
            <button type="button" onClick={() => goTo(2)} className="btn btn-primary">
              {copy.common.continue}
            </button>
          </div>
        </fieldset>

        {/* Step 3 — payment */}
        <fieldset data-step={2} hidden={step !== 2} className="flex flex-col gap-8">
          <legend className="heading mb-4 text-2xl">{b.paymentPlan}</legend>
          <PaymentStep
            locale={locale}
            copy={b}
            common={copy.common}
            installments={copy.installments}
            options={payment}
            schedule={schedule}
            plan={plan}
            onPlan={setPlan}
            method={method}
            onMethod={setMethod}
            terms={terms}
            onTerms={setTerms}
            policiesUrl={policiesUrl}
            pending={pending}
            state={state}
            onBack={() => setStep(1)}
          />
        </fieldset>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="card overflow-hidden">
          <div className="relative aspect-[16/10]">
            <Photo src={tour.image} alt="" sizes="24rem" />
          </div>
          <div className="flex flex-col gap-4 p-5">
            <div>
              <p className="heading text-2xl">{tour.name}</p>
              <p className="text-xs tracking-wide text-muted uppercase">{tour.facts}</p>
              <p className="mt-2 text-sm">
                {formatDateRange(departure.startDate, departure.endDate, locale)}
                {departure.isPeak && <span className="ml-2 text-highlight">· {copy.common.peak}</span>}
              </p>
            </div>
            <div>
              <p className="label">{b.summary}</p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {bookingQuote.lines.map((line, i) => (
                  <li key={i} className="flex justify-between gap-4">
                    <span className="text-muted">{priceLineLabel(line, b.priceLines, locale)}</span>
                    <span>{money(line.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <SummaryTotals
              locale={locale}
              common={copy.common}
              dueLabel={payingNow ? b.dueToday : copy.installments[schedule[0].key]}
              total={bookingQuote.total}
              due={schedule[0].amount}
              note={taxNote(payment, copy.common)}
            />
          </div>
        </div>
      </aside>
    </form>
  );
}
