import "server-only";
import { daysUntil } from "@/lib/booking/dates";
import { availablePlans } from "@/lib/booking/schedule";
import { isCardPaymentAvailable, isStripeEnabled } from "@/lib/payments/provider";
import type { Settings } from "@/lib/settings/types";
import type { PaymentOptions } from "./form-parts";

/** How a guest can pay for a trip starting on `startDate`, for the booking forms. */
export function paymentOptionsFor(settings: Settings, startDate: string, now: Date): PaymentOptions {
  const { policies } = settings;
  return {
    mode: policies.requireApproval ? "request" : "direct",
    cardAvailable: isCardPaymentAvailable(),
    stripeEnabled: isStripeEnabled(),
    plans: availablePlans(daysUntil(startDate, now), policies),
    policies: {
      depositRate: policies.depositRate,
      depositMinDays: policies.depositMinDays,
      balanceDueDays: policies.balanceDueDays,
      cardHoldMinutes: policies.cardHoldMinutes,
      transferHoldHours: policies.transferHoldHours,
      taxRate: policies.taxRate,
      pricesIncludeTax: policies.pricesIncludeTax,
    },
  };
}
