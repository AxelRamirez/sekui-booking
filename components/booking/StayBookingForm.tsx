"use client";

import { startTransition, useActionState, useMemo, useRef, useState } from "react";
import { startStayBooking } from "@/app/actions/booking";
import { initialFormState } from "@/app/actions/form-state";
import { Photo } from "@/components/ui/Photo";
import { priceLineLabel } from "@/lib/booking/labels";
import { quoteStay } from "@/lib/booking/pricing";
import type { LeadGuest, PaymentMethod, PaymentPlan } from "@/lib/booking/types";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill, formatDateRange, formatMoney, plural } from "@/lib/i18n/format";
import { tr, type LocalizedText } from "@/lib/i18n/localized";
import type { FormAddon } from "./BookingForm";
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

const STEPS = ["stay", "guest", "payment"] as const;

export interface StayCabinOption {
  id: string;
  name: LocalizedText;
  description: string;
  image: string;
  capacity: number;
  hasBathroom: boolean;
  /** Free for every night of the stay. */
  available: boolean;
  /** Price of each night, in order. */
  rates: number[];
  total: number;
}

interface StayBookingFormProps {
  locale: Locale;
  copy: {
    stay: Dictionary["stay"];
    booking: Dictionary["booking"];
    common: Dictionary["common"];
    installments: Dictionary["myTrip"]["installments"];
    bathroom: string;
    noBathroom: string;
  };
  today: string;
  policiesUrl: string;
  payment: PaymentOptions;
  checkIn: string;
  checkOut: string;
  /** Longest minimum stay among the seasons these dates touch. */
  minNights: number;
  cabins: StayCabinOption[];
  initialGuests: number;
  addons: FormAddon[];
}

/** A sensible first selection: the tightest-fitting free cabins (with bathroom, then cheapest) until everyone fits. */
function suggestCabins(cabins: StayCabinOption[], guests: number): string[] {
  const free = cabins.filter((cabin) => cabin.available);
  const picked: string[] = [];
  let remaining = guests;
  while (remaining > 0 && picked.length < free.length) {
    const candidates = free.filter((cabin) => !picked.includes(cabin.id));
    const fitting = candidates.filter((cabin) => cabin.capacity >= remaining);
    const pool = fitting.length > 0 ? fitting : candidates;
    const [best] = pool.sort(
      (a, b) =>
        (fitting.length > 0 ? a.capacity - b.capacity : b.capacity - a.capacity) ||
        Number(b.hasBathroom) - Number(a.hasBathroom) ||
        a.total - b.total,
    );
    picked.push(best.id);
    remaining -= best.capacity;
  }
  return picked;
}

export function StayBookingForm({
  locale,
  copy,
  today,
  policiesUrl,
  payment,
  checkIn,
  checkOut,
  minNights,
  cabins,
  initialGuests,
  addons,
}: StayBookingFormProps) {
  const b = copy.booking;
  const s = copy.stay;
  const money = (amount: number) => formatMoney(amount, locale);
  const [state, dispatch, pending] = useActionState(startStayBooking, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  const steps = useFormSteps(formRef, STEPS.length);
  const { step, setStep, goTo } = steps;

  const nights = cabins[0]?.rates.length ?? 0;
  const maxGuests = Math.max(1, cabins.filter((cabin) => cabin.available).reduce((sum, cabin) => sum + cabin.capacity, 0));
  const [guests, setGuests] = useState(Math.max(1, Math.min(initialGuests, maxGuests)));
  const [cabinIds, setCabinIds] = useState<string[]>(() => suggestCabins(cabins, Math.max(1, Math.min(initialGuests, maxGuests))));
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [lead, setLead] = useState<LeadGuest>({ firstName: "", lastName: "", email: "", phone: "", country: DEFAULT_COUNTRY[locale] });
  const [notes, setNotes] = useState("");
  const [plan, setPlan] = useState<PaymentPlan>(payment.plans.includes("deposit") ? "deposit" : "full");
  const [method, setMethod] = useState<PaymentMethod>(defaultMethod(payment));
  const [terms, setTerms] = useState(false);

  const selected = cabins.filter((cabin) => cabinIds.includes(cabin.id));
  const capacity = selected.reduce((sum, cabin) => sum + cabin.capacity, 0);
  const problem =
    nights < minNights
      ? fill(s.minNights, { count: minNights })
      : selected.length === 0
        ? s.selectCabin
        : guests > capacity
          ? fill(s.capacityWarning, { count: capacity })
          : null;

  const stayQuote = useMemo(
    () =>
      quoteStay({
        cabins: cabins.filter((cabin) => cabinIds.includes(cabin.id)).map((cabin) => ({ id: cabin.id, name: cabin.name, rates: cabin.rates })),
        guests,
        addons: addons.filter((addon) => addonIds.includes(addon.id)),
        tax: { rate: payment.policies.taxRate, included: payment.policies.pricesIncludeTax },
      }),
    [cabins, cabinIds, guests, addons, addonIds, payment.policies.taxRate, payment.policies.pricesIncludeTax],
  );
  const schedule = usePaymentSchedule(payment, plan, stayQuote.total, today, checkIn);
  const payingNow = payment.mode === "direct" && method === "card";

  function advance(index: number) {
    if (problem) setStep(0);
    else goTo(index);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (problem) return setStep(0);
    if (!steps.validateAll()) return;
    const formData = new FormData(event.currentTarget);
    // Dispatch manually so React doesn't reset the (controlled) form on error.
    startTransition(() => dispatch(formData));
  }

  const cover = selected[0] ?? cabins[0];

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="grid scroll-mt-28 grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="checkIn" value={checkIn} />
      <input type="hidden" name="checkOut" value={checkOut} />
      <input type="hidden" name="guests" value={guests} />

      <div className="flex flex-col gap-8">
        <StepNav labels={STEPS.map((key) => s.steps[key])} step={step} onSelect={(index) => (index < step ? setStep(index) : advance(index))} />
        <FormAlert state={state} />

        {/* Step 1 — cabins, guests and extras */}
        <fieldset data-step={0} hidden={step !== 0} className="flex flex-col gap-8">
          <legend className="heading mb-4 text-2xl">{s.chooseCabins}</legend>
          <div className="grid gap-3">
            {cabins.map((cabin) => (
              <label key={cabin.id} className={`choice flex items-center gap-4 !p-3 ${cabin.available ? "" : "opacity-60"}`}>
                <input
                  type="checkbox"
                  name="cabins"
                  value={cabin.id}
                  checked={cabinIds.includes(cabin.id)}
                  disabled={!cabin.available}
                  onChange={(e) => setCabinIds((current) => (e.target.checked ? [...current, cabin.id] : current.filter((id) => id !== cabin.id)))}
                  className="size-4 shrink-0 accent-[var(--accent)]"
                />
                <span className="relative hidden size-20 shrink-0 overflow-hidden rounded-xl sm:block">
                  <Photo src={cabin.image} alt="" sizes="80px" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{tr(cabin.name, locale)}</span>
                  <span className="block text-sm text-muted">
                    {fill(s.sleeps, { count: cabin.capacity })} · {cabin.hasBathroom ? copy.bathroom : copy.noBathroom}
                  </span>
                  {cabin.description && <span className="mt-1 hidden text-sm text-muted md:line-clamp-1">{cabin.description}</span>}
                </span>
                <span className="shrink-0 text-right">
                  {cabin.available ? (
                    <>
                      <span className="block font-semibold">{money(cabin.total)}</span>
                      <span className="block text-xs text-muted">
                        {money(nights > 0 ? Math.round(cabin.total / nights) : 0)} {copy.common.perNight}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm font-semibold text-danger">{s.unavailable}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
          <FieldError state={state} field="cabinIds" />

          <div>
            <p className="label">{s.guestsLabel}</p>
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => setGuests(Math.max(1, guests - 1))} disabled={guests <= 1} className="btn btn-outline size-11 !p-0 text-xl" aria-label="−">
                −
              </button>
              <output className="heading w-10 text-center text-3xl">{guests}</output>
              <button
                type="button"
                onClick={() => setGuests(Math.min(maxGuests, guests + 1))}
                disabled={guests >= maxGuests}
                className="btn btn-outline size-11 !p-0 text-xl"
                aria-label="+"
              >
                +
              </button>
              {capacity > 0 && <span className="text-sm text-muted">{fill(s.sleeps, { count: capacity })}</span>}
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

          {problem && (
            <p role="status" className="rounded-card border border-warning/40 bg-warning/10 p-4 text-sm text-warning">
              {problem}
            </p>
          )}

          <div className="flex justify-end">
            <button type="button" onClick={() => advance(1)} disabled={!!problem} className="btn btn-primary">
              {copy.common.continue}
            </button>
          </div>
        </fieldset>

        {/* Step 2 — who is booking */}
        <fieldset data-step={1} hidden={step !== 1} className="flex flex-col gap-8">
          <legend className="heading mb-4 text-2xl">{s.steps.guest}</legend>
          <LeadGuestFields locale={locale} copy={b} lead={lead} onChange={setLead} state={state} />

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
            <button type="button" onClick={() => advance(2)} className="btn btn-primary">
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
            <Photo src={cover?.image ?? ""} alt="" sizes="24rem" />
          </div>
          <div className="flex flex-col gap-4 p-5">
            <div>
              <p className="heading text-2xl">{s.summaryTitle}</p>
              <p className="mt-2 text-sm">{formatDateRange(checkIn, checkOut, locale)}</p>
              <p className="text-xs tracking-wide text-muted uppercase">
                {plural(copy.common.nights, nights, locale)} · {plural(copy.common.guests, guests, locale)}
              </p>
            </div>
            <div>
              <p className="label">{b.summary}</p>
              {stayQuote.lines.length === 0 ? (
                <p className="text-sm text-muted">{s.selectCabin}</p>
              ) : (
                <ul className="flex flex-col gap-1.5 text-sm">
                  {stayQuote.lines.map((line, i) => (
                    <li key={i} className="flex justify-between gap-4">
                      <span className="text-muted">{priceLineLabel(line, b.priceLines, locale)}</span>
                      <span>{money(line.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <SummaryTotals
              locale={locale}
              common={copy.common}
              dueLabel={payingNow ? b.dueToday : copy.installments[schedule[0].key]}
              total={stayQuote.total}
              due={schedule[0].amount}
              note={taxNote(payment, copy.common)}
            />
          </div>
        </div>
      </aside>
    </form>
  );
}
