import { locales, type Locale, type Localized } from "./config";

/** Admin-managed text: Spanish is the source language, other locales are optional. */
export type LocalizedText = Partial<Localized<string>>;
export type LocalizedList = Partial<Localized<string[]>>;

const FALLBACK_ORDER: Locale[] = ["es", "en", "fr"];

/** Text in the requested locale, falling back to Spanish, then any filled locale. */
export function tr(value: LocalizedText | null | undefined, locale: Locale): string {
  if (!value) return "";
  for (const key of [locale, ...FALLBACK_ORDER]) {
    const text = value[key];
    if (typeof text === "string" && text.trim()) return text;
  }
  return "";
}

export function trList(value: LocalizedList | null | undefined, locale: Locale): string[] {
  if (!value) return [];
  for (const key of [locale, ...FALLBACK_ORDER]) {
    const list = value[key];
    if (Array.isArray(list) && list.length > 0) return list;
  }
  return [];
}

export function emptyLocalized(): Localized<string> {
  return Object.fromEntries(locales.map((locale) => [locale, ""])) as Localized<string>;
}
