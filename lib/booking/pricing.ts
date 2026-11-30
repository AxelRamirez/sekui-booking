import type { Addon, AddonUnit, Cabin, CabinDay, Season } from "@/lib/catalog/types";
import type { LocalizedText } from "@/lib/i18n/localized";
import { eachNight, weekday } from "./dates";
import type { BookingKind, DateString, PriceLine, Quote } from "./types";

/* Pure price calculation, shared by the booking forms (live preview) and the server. */

export interface TaxRule {
  /** 0.16 = 16% */
  rate: number;
  /** True when list prices already include tax. */
  included: boolean;
}

export type QuoteAddon = Pick<Addon, "id" | "name" | "price" | "unit">;

export interface Adjustment {
  label: string;
  /** MXN, negative for discounts. */
  amount: number;
}

export function addonQuantity(unit: AddonUnit, guests: number, nights: number): number {
  switch (unit) {
    case "person":
      return guests;
    case "night":
      return Math.max(1, nights);
    case "person_night":
      return guests * Math.max(1, nights);
    default:
      return 1;
  }
}

function addonLines(addons: readonly QuoteAddon[], guests: number, nights: number): PriceLine[] {
  return addons.map((addon) => {
    const quantity = addonQuantity(addon.unit, guests, nights);
    return { kind: "addon", refId: addon.id, label: addon.name, quantity, unitAmount: addon.price, amount: quantity * addon.price };
  });
}

/** Adds fees, staff adjustments and tax, and totals the quote. */
function finalize(lines: PriceLine[], extra: { extraFees?: number; adjustments?: PriceLine[]; tax: TaxRule }): Quote {
  const all = [...lines];
  if (extra.extraFees && extra.extraFees > 0) {
    all.push({ kind: "reschedule_fee", quantity: 1, unitAmount: extra.extraFees, amount: extra.extraFees });
  }
  all.push(...(extra.adjustments ?? []));

  const subtotal = Math.max(0, all.reduce((sum, line) => sum + line.amount, 0));
  if (!extra.tax.included && extra.tax.rate > 0) {
    const tax = Math.round(subtotal * extra.tax.rate);
    all.push({ kind: "tax", quantity: 1, unitAmount: tax, amount: tax });
    return { lines: all, total: subtotal + tax };
  }
  return { lines: all, total: subtotal };
}

export function adjustmentLine(adjustment: Adjustment): PriceLine {
  const label: LocalizedText = { es: adjustment.label, en: adjustment.label, fr: adjustment.label };
  return { kind: "adjustment", label, quantity: 1, unitAmount: adjustment.amount, amount: adjustment.amount };
}

// ─── Tours ──────────────────────────────────────────────────────────────────

export interface TourQuoteInput {
  pricePerPerson: number;
  guests: number;
  nights: number;
  addons: readonly QuoteAddon[];
  extraFees?: number;
  adjustment?: Adjustment | null;
  tax: TaxRule;
}

export function quoteTour({ pricePerPerson, guests, nights, addons, extraFees, adjustment, tax }: TourQuoteInput): Quote {
  const lines: PriceLine[] = [
    { kind: "base", quantity: guests, unitAmount: pricePerPerson, amount: guests * pricePerPerson },
    ...addonLines(addons, guests, nights),
  ];
  return finalize(lines, { extraFees, adjustments: adjustment ? [adjustmentLine(adjustment)] : [], tax });
}

/** Re-prices a tour booking for another departure, keeping its add-ons and adjustments. */
export function requoteTour(current: Quote, pricePerPerson: number, guests: number, extraFees: number, tax: TaxRule): Quote {
  const lines: PriceLine[] = [
    { kind: "base", quantity: guests, unitAmount: pricePerPerson, amount: guests * pricePerPerson },
    ...current.lines.filter((line) => line.kind === "addon"),
  ];
  return finalize(lines, { extraFees, adjustments: current.lines.filter((line) => line.kind === "adjustment"), tax });
}

// ─── Stays ──────────────────────────────────────────────────────────────────

/** The active season covering a date; when several overlap, the one that started last wins. */
export function seasonFor(date: DateString, seasons: readonly Season[], kind: BookingKind): Season | null {
  const matches = seasons.filter(
    (season) =>
      season.isActive &&
      (season.appliesTo === "both" || season.appliesTo === kind) &&
      season.startDate <= date &&
      season.endDate >= date,
  );
  return matches.sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null;
}

export function applySeason(amount: number, season: Season | null): number {
  if (!season || season.adjustmentPct === 0) return amount;
  // Round to the nearest 10 pesos so adjusted prices stay tidy.
  return Math.max(0, Math.round((amount * (1 + season.adjustmentPct / 100)) / 10) * 10);
}

type RatedCabin = Pick<Cabin, "id" | "rates">;

/** Price of one night: a day override wins, otherwise that weekday's rate adjusted by the season. */
export function nightlyRate(cabin: RatedCabin, date: DateString, seasons: readonly Season[], cabinDays: readonly CabinDay[]): number {
  const override = cabinDays.find((day) => day.cabinId === cabin.id && day.date === date);
  if (override && override.price !== null) return override.price;
  const base = cabin.rates[weekday(date)] ?? 0;
  return applySeason(base, seasonFor(date, seasons, "stay"));
}

export interface NightRate {
  date: DateString;
  rate: number;
}

export function stayRates(cabin: RatedCabin, checkIn: DateString, checkOut: DateString, seasons: readonly Season[], cabinDays: readonly CabinDay[]): NightRate[] {
  return eachNight(checkIn, checkOut).map((date) => ({ date, rate: nightlyRate(cabin, date, seasons, cabinDays) }));
}

/** Longest minimum stay among the seasons touched by these nights. */
export function minNightsFor(checkIn: DateString, checkOut: DateString, seasons: readonly Season[]): number {
  return eachNight(checkIn, checkOut).reduce((min, date) => Math.max(min, seasonFor(date, seasons, "stay")?.minNights ?? 1), 1);
}

export interface StayQuoteCabin {
  id: string;
  name: LocalizedText;
  /** Rate of each night, in order. */
  rates: number[];
}

export interface StayQuoteInput {
  cabins: readonly StayQuoteCabin[];
  guests: number;
  addons: readonly QuoteAddon[];
  adjustment?: Adjustment | null;
  /** Kept from the current quote when dates or cabins change. */
  keepLines?: PriceLine[];
  tax: TaxRule;
}

export function quoteStay({ cabins, guests, addons, adjustment, keepLines = [], tax }: StayQuoteInput): Quote {
  const nights = cabins[0]?.rates.length ?? 0;
  const lines: PriceLine[] = [
    ...cabins.map((cabin): PriceLine => {
      const amount = cabin.rates.reduce((sum, rate) => sum + rate, 0);
      return {
        kind: "cabin",
        refId: cabin.id,
        label: cabin.name,
        quantity: cabin.rates.length,
        unitAmount: cabin.rates.length > 0 ? Math.round(amount / cabin.rates.length) : 0,
        amount,
      };
    }),
    ...addonLines(addons, guests, nights),
    ...keepLines.filter((line) => line.kind === "addon"),
  ];
  const adjustments = [...keepLines.filter((line) => line.kind === "adjustment"), ...(adjustment ? [adjustmentLine(adjustment)] : [])];
  return finalize(lines, { adjustments, tax });
}

/** Replaces the staff adjustment of a quote (null removes it) and re-totals. */
export function withAdjustment(quote: Quote, adjustment: Adjustment | null, tax: TaxRule): Quote {
  const lines = quote.lines.filter((line) => line.kind !== "adjustment" && line.kind !== "tax" && line.kind !== "reschedule_fee");
  const fees = quote.lines.filter((line) => line.kind === "reschedule_fee").reduce((sum, line) => sum + line.amount, 0);
  return finalize(lines, { extraFees: fees, adjustments: adjustment && adjustment.amount !== 0 ? [adjustmentLine(adjustment)] : [], tax });
}

export interface RateGroup {
  /** First and last weekday of the run (0 = Sunday). Equal for a single day. */
  from: number;
  to: number;
  rate: number;
}

/** A cabin's week as runs of consecutive days with the same rate: Sun–Thu 1,800 · Fri–Sat 2,800. */
export function rateGroups(rates: readonly number[]): RateGroup[] {
  const groups: RateGroup[] = [];
  rates.slice(0, 7).forEach((rate, day) => {
    const last = groups.at(-1);
    if (last && last.rate === rate) last.to = day;
    else groups.push({ from: day, to: day, rate });
  });
  return groups;
}
