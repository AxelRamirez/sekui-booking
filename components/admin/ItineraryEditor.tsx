"use client";

import { useState } from "react";
import type { ItineraryDay } from "@/lib/catalog/types";

const LOCALES = [
  { key: "es", label: "Español" },
  { key: "en", label: "English" },
  { key: "fr", label: "Français" },
] as const;

/**
 * Activity days of a tour (the arrival and departure days are shared by every
 * tour and added automatically). Submitted as JSON in the `itinerary` field.
 */
export function ItineraryEditor({ defaultValue }: { defaultValue: ItineraryDay[] }) {
  const [days, setDays] = useState<ItineraryDay[]>(defaultValue);

  const update = (index: number, field: "title" | "description", locale: string, value: string) =>
    setDays((current) => current.map((day, i) => (i === index ? { ...day, [field]: { ...day[field], [locale]: value } } : day)));

  return (
    <div className="flex flex-col gap-4">
      <input type="hidden" name="itinerary" value={JSON.stringify(days)} />
      {days.length === 0 && <p className="text-sm text-muted">Sin días de actividad todavía.</p>}
      {days.map((day, index) => (
        <div key={index} className="rounded-xl border border-line p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold">Día {index + 2}</span>
            <button type="button" onClick={() => setDays((current) => current.filter((_, i) => i !== index))} className="text-xs text-danger">
              Quitar día
            </button>
          </div>
          <div className="grid gap-3">
            {LOCALES.map(({ key, label }, localeIndex) => {
              const fields = (
                <div className="grid gap-2">
                  <input
                    value={day.title[key] ?? ""}
                    onChange={(event) => update(index, "title", key, event.target.value)}
                    placeholder={`Título · ${label}`}
                    className="field"
                  />
                  <textarea
                    value={day.description[key] ?? ""}
                    onChange={(event) => update(index, "description", key, event.target.value)}
                    placeholder={`Descripción · ${label}`}
                    rows={2}
                    className="field"
                  />
                </div>
              );
              return localeIndex === 0 ? (
                <div key={key}>{fields}</div>
              ) : (
                <details key={key}>
                  <summary className="cursor-pointer text-xs text-muted select-none">{label}</summary>
                  <div className="mt-2">{fields}</div>
                </details>
              );
            })}
          </div>
        </div>
      ))}
      <div>
        <button
          type="button"
          onClick={() => setDays((current) => [...current, { title: { es: "", en: "", fr: "" }, description: { es: "", en: "", fr: "" } }])}
          className="btn btn-outline btn-sm border-line"
        >
          + Agregar día
        </button>
      </div>
    </div>
  );
}
