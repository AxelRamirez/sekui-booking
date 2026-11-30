"use client";

import { useMemo, useState } from "react";
import type { FormState } from "@/app/actions/form-state";
import { buildSchedule } from "@/lib/booking/schedule";
import type { LeadGuest, PaymentMethod, PaymentPlan } from "@/lib/booking/types";
import { intlLocales, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill, formatDate, formatMoney } from "@/lib/i18n/format";
import type { Policies } from "@/lib/settings/types";

/* Pieces shared by the tour and stay booking forms. */

const COUNTRIES = ["MX", "US", "CA", "FR", "BE", "CH", "ES", "GB", "DE", "IT", "NL", "AR", "CO", "CL", "BR", "PE"];
/** Most likely country of residence for each site language. */
export const DEFAULT_COUNTRY: Record<Locale, string> = { en: "US", es: "MX", fr: "FR" };

export type BookingCopy = Dictionary["booking"];

/** How the guest pays, decided on the server from the settings and the configured providers. */
export interface PaymentOptions {
  /** "request": staff approve before any payment. "direct": the guest books and pays right away. */
  mode: "request" | "direct";
  cardAvailable: boolean;
  stripeEnabled: boolean;
  plans: PaymentPlan[];
  policies: Pick<
    Policies,
    "depositRate" | "depositMinDays" | "balanceDueDays" | "cardHoldMinutes" | "transferHoldHours" | "taxRate" | "pricesIncludeTax"
  >;
}

export function defaultMethod(options: PaymentOptions): PaymentMethod {
  return options.mode === "direct" && options.cardAvailable ? "card" : "transfer";
}

/** "VAT included" / "plus 16% VAT", or nothing when no tax applies. */
export function taxNote(options: PaymentOptions, common: Dictionary["common"]): string {
  const { taxRate, pricesIncludeTax } = options.policies;
  if (taxRate <= 0) return "";
  return pricesIncludeTax ? common.taxIncluded : fill(common.taxAdded, { percent: Math.round(taxRate * 100) });
}

// ─── Steps ──────────────────────────────────────────────────────────────────

/**
 * Multi-step form state with native validation of every step before moving
 * forward. Each step is a `<fieldset data-step={index}>` inside the form.
 */
export function useFormSteps(formRef: React.RefObject<HTMLFormElement | null>, count: number) {
  const [step, setStep] = useState(0);

  function firstInvalid(index: number) {
    const fieldset = formRef.current?.querySelector(`fieldset[data-step="${index}"]`);
    if (!fieldset) return null;
    return Array.from(fieldset.querySelectorAll<HTMLInputElement>("input, select, textarea")).find((el) => !el.checkValidity()) ?? null;
  }

  /** Validates every step before `index`; jumps to the first one with errors. */
  function validateUpTo(index: number): boolean {
    for (let i = 0; i < index; i++) {
      const invalid = firstInvalid(i);
      if (invalid) {
        setStep(i);
        requestAnimationFrame(() => invalid.reportValidity());
        return false;
      }
    }
    return true;
  }

  function goTo(index: number) {
    if (!validateUpTo(index)) return;
    setStep(index);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return { step, setStep, goTo, validateAll: () => validateUpTo(count) };
}

export function StepNav({ labels, step, onSelect }: { labels: string[]; step: number; onSelect: (index: number) => void }) {
  return (
    <ol className="grid grid-cols-3 gap-2">
      {labels.map((label, index) => (
        <li key={label}>
          <button
            type="button"
            onClick={() => onSelect(index)}
            className={`flex w-full flex-col gap-2 text-left text-sm ${index <= step ? "text-fg" : "text-muted"}`}
            aria-current={index === step ? "step" : undefined}
          >
            <span className={`h-1 w-full rounded-full ${index <= step ? "bg-accent" : "bg-line"}`} />
            <span className="font-semibold">
              {index + 1}. {label}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

export function FormAlert({ state }: { state: FormState }) {
  if (state.status !== "error" || !state.message) return null;
  return (
    <div role="alert" className="rounded-card border border-danger/40 bg-danger/10 p-4 text-danger">
      {state.message}
      {state.fieldErrors && (
        <ul className="mt-2 list-disc pl-5 text-sm">
          {Object.entries(state.fieldErrors).map(([field, message]) => (
            <li key={field}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function FieldError({ state, field }: { state: FormState; field: string }) {
  return state.fieldErrors?.[field] ? <p className="mt-1 text-sm text-danger">{state.fieldErrors[field]}</p> : null;
}

// ─── Lead guest ─────────────────────────────────────────────────────────────

export function LeadGuestFields({
  locale,
  copy,
  lead,
  onChange,
  state,
}: {
  locale: Locale;
  copy: BookingCopy;
  lead: LeadGuest;
  onChange: (lead: LeadGuest) => void;
  state: FormState;
}) {
  const countryNames = useMemo(() => new Intl.DisplayNames([intlLocales[locale]], { type: "region" }), [locale]);
  const set = (field: keyof LeadGuest) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    onChange({ ...lead, [field]: event.target.value });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label>
        <span className="label">{copy.firstName}</span>
        <input name="firstName" required autoComplete="given-name" className="field" value={lead.firstName} onChange={set("firstName")} />
        <FieldError state={state} field="firstName" />
      </label>
      <label>
        <span className="label">{copy.lastName}</span>
        <input name="lastName" required autoComplete="family-name" className="field" value={lead.lastName} onChange={set("lastName")} />
        <FieldError state={state} field="lastName" />
      </label>
      <label>
        <span className="label">{copy.email}</span>
        <input name="email" type="email" required autoComplete="email" className="field" value={lead.email} onChange={set("email")} />
        <FieldError state={state} field="email" />
      </label>
      <label>
        <span className="label">{copy.phone}</span>
        <input name="phone" type="tel" required autoComplete="tel" className="field" value={lead.phone} onChange={set("phone")} />
        <FieldError state={state} field="phone" />
      </label>
      <label className="sm:col-span-2">
        <span className="label">{copy.country}</span>
        <select name="country" required className="field" value={lead.country} onChange={set("country")}>
          {COUNTRIES.map((code) => (
            <option key={code} value={code}>
              {countryNames.of(code)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

// ─── Payment ────────────────────────────────────────────────────────────────

/** What is due first and whether it is charged now (card) or after the booking is placed. */
export function usePaymentSchedule(options: PaymentOptions, plan: PaymentPlan, total: number, today: string, startDate: string) {
  return useMemo(
    () => buildSchedule({ plan, total, bookedOn: today, startDate, policies: options.policies }),
    [options.policies, plan, total, today, startDate],
  );
}

export function PaymentStep({
  locale,
  copy,
  common,
  installments,
  options,
  schedule,
  plan,
  onPlan,
  method,
  onMethod,
  terms,
  onTerms,
  policiesUrl,
  pending,
  state,
  onBack,
}: {
  locale: Locale;
  copy: BookingCopy;
  common: Dictionary["common"];
  installments: Dictionary["myTrip"]["installments"];
  options: PaymentOptions;
  schedule: ReturnType<typeof buildSchedule>;
  plan: PaymentPlan;
  onPlan: (plan: PaymentPlan) => void;
  method: PaymentMethod;
  onMethod: (method: PaymentMethod) => void;
  terms: boolean;
  onTerms: (accepted: boolean) => void;
  policiesUrl: string;
  pending: boolean;
  state: FormState;
  onBack: () => void;
}) {
  const money = (amount: number) => formatMoney(amount, locale);
  const { policies } = options;
  const payingNow = options.mode === "direct" && method === "card";
  const percent = Math.round(policies.depositRate * 100);
  const when = policies.balanceDueDays > 0 ? fill(copy.balanceWhen.before, { days: policies.balanceDueDays }) : copy.balanceWhen.arrival;
  const planCopy = {
    full: copy.plans.full,
    deposit: { title: fill(copy.plans.deposit.title, { percent }), body: fill(copy.plans.deposit.body, { percent, when }) },
  };
  const methods: PaymentMethod[] = options.cardAvailable ? ["card", "transfer"] : ["transfer"];
  const submitLabel =
    options.mode === "request" ? copy.submitRequest : payingNow ? fill(copy.pay, { amount: money(schedule[0].amount) }) : copy.submitTransfer;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["full", "deposit"] as const).map((option) => (
          <label key={option} className="choice">
            <input
              type="radio"
              name="paymentPlan"
              value={option}
              checked={plan === option}
              disabled={!options.plans.includes(option)}
              onChange={() => onPlan(option)}
              className="sr-only"
            />
            <span className="block font-semibold">{planCopy[option].title}</span>
            <span className="mt-1 block text-sm text-muted">{planCopy[option].body}</span>
          </label>
        ))}
      </div>
      {!options.plans.includes("deposit") && policies.depositRate > 0 && policies.depositRate < 1 && (
        <p className="-mt-4 text-sm text-muted">{fill(copy.plansUnavailable, { days: policies.depositMinDays })}</p>
      )}

      <div className="card p-5">
        <p className="label">{copy.schedule}</p>
        <ul className="divide-y divide-line">
          {schedule.map((item, i) => (
            <li key={item.key} className="flex justify-between py-2 text-sm">
              <span>
                {installments[item.key]}
                {(i > 0 || payingNow) && <span className="text-muted"> · {i === 0 ? copy.dueToday : formatDate(item.dueDate, locale)}</span>}
              </span>
              <span className="font-semibold">{money(item.amount)}</span>
            </li>
          ))}
        </ul>
      </div>

      {options.mode === "direct" ? (
        <div>
          <p className="label">{copy.method.title}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {methods.map((option) => (
              <label key={option} className="choice">
                <input type="radio" name="paymentMethod" value={option} checked={method === option} onChange={() => onMethod(option)} className="sr-only" />
                <span className="block font-semibold">{copy.method[option].title}</span>
                <span className="mt-1 block text-sm text-muted">{fill(copy.method[option].body, { hours: policies.transferHoldHours })}</span>
              </label>
            ))}
          </div>
        </div>
      ) : (
        <input type="hidden" name="paymentMethod" value="transfer" />
      )}

      <div>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="terms" required checked={terms} onChange={(e) => onTerms(e.target.checked)} className="mt-1 size-4 accent-[var(--accent)]" />
          <span className="text-sm">
            {copy.acceptTerms}{" "}
            <a href={policiesUrl} target="_blank" className="underline underline-offset-2">
              {copy.viewPolicies}
            </a>
          </span>
        </label>
        <FieldError state={state} field="terms" />
      </div>

      <div className="flex flex-col gap-2 text-sm text-muted">
        {options.mode === "request" ? (
          <p>{copy.requestNotice}</p>
        ) : payingNow ? (
          <>
            <p>{fill(copy.holdNotice, { minutes: policies.cardHoldMinutes })}</p>
            <p>{options.stripeEnabled ? copy.redirectNotice : copy.simulatedNotice}</p>
          </>
        ) : (
          <p>{fill(copy.transferNotice, { hours: policies.transferHoldHours })}</p>
        )}
      </div>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <button type="button" onClick={onBack} className="btn btn-ghost">
          ← {common.back}
        </button>
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? common.loading : submitLabel}
        </button>
      </div>
    </>
  );
}

/** Total, tax note and what is due first, for the summary card of both forms. */
export function SummaryTotals({
  locale,
  common,
  dueLabel,
  total,
  due,
  note,
}: {
  locale: Locale;
  common: Dictionary["common"];
  dueLabel: string;
  total: number;
  due: number;
  note: string;
}) {
  return (
    <>
      <div className="border-t border-line pt-3">
        <div className="flex items-end justify-between">
          <span className="font-semibold">{common.total}</span>
          <span className="heading text-3xl">{formatMoney(total, locale)}</span>
        </div>
        {note && <p className="mt-1 text-right text-xs text-muted">{note}</p>}
      </div>
      <div className="flex justify-between rounded-control bg-sunken px-4 py-2 text-sm">
        <span>{dueLabel}</span>
        <span className="font-semibold">{formatMoney(due, locale)}</span>
      </div>
    </>
  );
}
