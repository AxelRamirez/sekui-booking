"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { planDepartures } from "@/lib/admin/departures";
import { bool, date, int, str, strList } from "@/lib/admin/forms";
import { addDays, daysBetween, eachNight } from "@/lib/booking/dates";
import { getCatalog } from "@/lib/catalog/queries";
import { db, unwrap } from "@/lib/supabase/admin";
import { adminPath } from "@/lib/admin/paths";

const MAX_RANGE_DAYS = 366;

/** Blocks or reopens cabin nights, or sets a special price, for a date range (both dates included). */
export async function setCabinDays(formData: FormData): Promise<void> {
  await requireAdmin();
  const from = date(formData, "from");
  const to = date(formData, "to") ?? from;
  const month = str(formData, "month");
  const backTo = adminPath(month ? `/calendario?m=${month}` : "/calendario");
  const withParam = (key: string, value: string) => `${backTo}${backTo.includes("?") ? "&" : "?"}${key}=${value}`;
  const mode = str(formData, "mode");
  const { cabins } = await getCatalog();
  const selected = strList(formData, "cabins");
  const cabinIds = (selected.length > 0 ? selected : cabins.filter((cabin) => cabin.isActive).map((cabin) => cabin.id)).filter((id) =>
    cabins.some((cabin) => cabin.id === id),
  );

  if (!from || !to || to < from || daysBetween(from, to) > MAX_RANGE_DAYS || cabinIds.length === 0) redirect(withParam("error", "invalid"));
  const dates = eachNight(from, addDays(to, 1));
  const cells = cabinIds.flatMap((cabin_id) => dates.map((day) => ({ cabin_id, date: day })));
  const table = () => db().from("cabin_days");

  if (mode === "block") {
    const note = str(formData, "note", 200);
    unwrap(await table().upsert(cells.map((cell) => ({ ...cell, is_blocked: true, note })), { onConflict: "cabin_id,date" }), "block days");
  } else if (mode === "price") {
    const price = int(formData, "price", -1);
    if (price < 0) redirect(withParam("error", "invalid"));
    unwrap(await table().upsert(cells.map((cell) => ({ ...cell, price })), { onConflict: "cabin_id,date" }), "set prices");
  } else {
    const change = mode === "clear_price" ? { price: null } : { is_blocked: false, note: "" };
    unwrap(await table().update(change).in("cabin_id", cabinIds).gte("date", from).lte("date", to), "update days");
    // Rows without a block or a price mean nothing: remove them.
    unwrap(await table().delete().eq("is_blocked", false).is("price", null), "clean days");
  }
  redirect(withParam("ok", "saved"));
}

// ─── Tour departures ────────────────────────────────────────────────────────

const tourPage = (tourId: string) => adminPath(`/tours/${tourId}`);

export async function addDeparture(formData: FormData): Promise<void> {
  await requireAdmin();
  const tourId = str(formData, "tourId");
  const start = date(formData, "date");
  const tour = (await getCatalog()).tours.find((item) => item.id === tourId);
  if (!tour || !start) redirect(`${tourPage(tourId)}?error=invalid#salidas`);

  const result = await db()
    .from("departures")
    .insert({
      tour_id: tour.id,
      start_date: start,
      end_date: addDays(start, Math.max(0, tour.days - 1)),
      capacity: int(formData, "capacity", tour.maxGuests),
      price_per_person: int(formData, "price", tour.basePrice),
      is_peak: bool(formData, "isPeak"),
    });
  // The only expected failure is a second departure of the same tour on the same day.
  redirect(result.error ? `${tourPage(tourId)}?error=invalid&detail=${encodeURIComponent("Ya existe una salida ese día.")}#salidas` : `${tourPage(tourId)}?ok=created#salidas`);
}

export async function saveDeparture(formData: FormData): Promise<void> {
  await requireAdmin();
  const tourId = str(formData, "tourId");
  const id = str(formData, "id");

  if (str(formData, "intent") === "delete") {
    // Departures with bookings are protected by a foreign key: cancel them instead.
    const result = await db().from("departures").delete().eq("id", id);
    redirect(result.error ? `${tourPage(tourId)}?error=in_use#salidas` : `${tourPage(tourId)}?ok=deleted#salidas`);
  }

  unwrap(
    await db()
      .from("departures")
      .update({
        capacity: Math.max(0, int(formData, "capacity")),
        blocked_spots: Math.max(0, int(formData, "blocked")),
        price_per_person: Math.max(0, int(formData, "price")),
        is_peak: bool(formData, "isPeak"),
        status: str(formData, "status") === "cancelled" ? "cancelled" : "scheduled",
      })
      .eq("id", id),
    "save departure",
  );
  redirect(`${tourPage(tourId)}?ok=saved#salidas`);
}

/** Creates the missing departures of a tour between two dates, from its weekdays and season months. */
export async function generateDepartures(formData: FormData): Promise<void> {
  await requireAdmin();
  const tourId = str(formData, "tourId");
  const from = date(formData, "from");
  const to = date(formData, "to");
  const { tours, seasons } = await getCatalog();
  const tour = tours.find((item) => item.id === tourId);
  if (!tour || !from || !to || to < from || daysBetween(from, to) > 2 * MAX_RANGE_DAYS) redirect(`${tourPage(tourId)}?error=invalid#salidas`);

  const drafts = planDepartures(tour, from, to, seasons);
  if (drafts.length > 0) {
    unwrap(await db().from("departures").upsert(drafts, { onConflict: "tour_id,start_date", ignoreDuplicates: true }), "generate departures");
  }
  redirect(`${tourPage(tourId)}?ok=generated&detail=${encodeURIComponent(`${drafts.length} fecha(s) según el calendario del tour.`)}#salidas`);
}
