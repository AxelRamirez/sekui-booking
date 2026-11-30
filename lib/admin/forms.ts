import { isDateString } from "@/lib/booking/dates";
import type { Localized } from "@/lib/i18n/config";

/* Reading values out of back-office forms. */

export function str(formData: FormData, name: string, max = 5000): string {
  return String(formData.get(name) ?? "").trim().slice(0, max);
}

export function int(formData: FormData, name: string, fallback = 0): number {
  const raw = String(formData.get(name) ?? "").replace(/[$,\s]/g, "");
  const value = Math.round(Number(raw));
  return raw !== "" && Number.isFinite(value) ? value : fallback;
}

export function decimal(formData: FormData, name: string, fallback = 0): number {
  const raw = String(formData.get(name) ?? "").replace(/[$,%\s]/g, "");
  const value = Number(raw);
  return raw !== "" && Number.isFinite(value) ? value : fallback;
}

export function bool(formData: FormData, name: string): boolean {
  const value = formData.get(name);
  return value === "on" || value === "true" || value === "1";
}

export function date(formData: FormData, name: string): string | null {
  const value = String(formData.get(name) ?? "");
  return isDateString(value) ? value : null;
}

export function intList(formData: FormData, name: string): number[] {
  return formData.getAll(name).map(Number).filter(Number.isInteger);
}

export function strList(formData: FormData, name: string): string[] {
  return formData.getAll(name).map(String).map((value) => value.trim()).filter(Boolean);
}

export const lines = (value: string): string[] => value.split("\n").map((line) => line.trim()).filter(Boolean);

/** Fields named `name.es`, `name.en`, `name.fr`. */
export function localized(formData: FormData, name: string): Localized<string> {
  return { es: str(formData, `${name}.es`), en: str(formData, `${name}.en`), fr: str(formData, `${name}.fr`) };
}

/** Like `localized`, with one item per line. */
export function localizedList(formData: FormData, name: string): Localized<string[]> {
  return { es: lines(str(formData, `${name}.es`)), en: lines(str(formData, `${name}.en`)), fr: lines(str(formData, `${name}.fr`)) };
}

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
