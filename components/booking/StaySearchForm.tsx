"use client";

import { useState } from "react";
import { addDays, isDateString } from "@/lib/booking/dates";
import type { Dictionary } from "@/lib/i18n/dictionaries";

/** Check-in / check-out / guests. Plain GET form: the stay page reads the dates from the URL. */
export function StaySearchForm({
  action,
  copy,
  initial,
  minCheckIn,
  maxGuests = 20,
  className = "",
}: {
  /** Stay page URL, e.g. "/es/stay". */
  action: string;
  copy: Dictionary["stay"]["search"];
  initial?: { checkIn?: string; checkOut?: string; guests?: number };
  /** Earliest bookable check-in ("YYYY-MM-DD"). */
  minCheckIn?: string;
  maxGuests?: number;
  className?: string;
}) {
  const [checkIn, setCheckIn] = useState(initial?.checkIn ?? "");
  const [checkOut, setCheckOut] = useState(initial?.checkOut ?? "");
  const minCheckOut = isDateString(checkIn) ? addDays(checkIn, 1) : minCheckIn ? addDays(minCheckIn, 1) : undefined;

  function changeCheckIn(value: string) {
    setCheckIn(value);
    // Keep check-out after check-in.
    if (isDateString(value) && (!isDateString(checkOut) || checkOut <= value)) setCheckOut(addDays(value, 1));
  }

  return (
    <form action={action} className={`grid gap-4 sm:grid-cols-2 sm:items-end lg:grid-cols-[1fr_1fr_0.7fr_auto] ${className}`}>
      <label className="flex flex-col">
        <span className="label">{copy.checkIn}</span>
        <input type="date" name="in" required min={minCheckIn} value={checkIn} onChange={(e) => changeCheckIn(e.target.value)} className="field" />
      </label>
      <label className="flex flex-col">
        <span className="label">{copy.checkOut}</span>
        <input type="date" name="out" required min={minCheckOut} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className="field" />
      </label>
      <label className="flex flex-col">
        <span className="label">{copy.guests}</span>
        <input type="number" name="guests" min={1} max={maxGuests} defaultValue={initial?.guests ?? 2} required className="field" />
      </label>
      <button type="submit" className="btn btn-primary">
        {copy.submit}
      </button>
    </form>
  );
}
