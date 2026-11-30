import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/format";
import { tr } from "@/lib/i18n/localized";
import type { PriceLine } from "./types";

export function priceLineLabel(line: PriceLine, templates: Dictionary["booking"]["priceLines"], locale: Locale): string {
  return fill(templates[line.kind], { quantity: line.quantity, name: tr(line.label, locale) });
}
