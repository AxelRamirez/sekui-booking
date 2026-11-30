"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { draftDeparture, planDepartures } from "@/lib/admin/departures";
import { bool, date, int, intList, str, strList } from "@/lib/admin/forms";
import { addDays, daysBetween, eachNight } from "@/lib/booking/dates";
import { CATALOG_TAG, getCatalog } from "@/lib/catalog/queries";
import { db, unwrap } from "@/lib/supabase/admin";
import { adminPath } from "@/lib/admin/paths";

const MAX_RANGE_DAYS = 366;

/** Blocks or reopens cabin nights, or sets a special price, for a date range (both dates included). */
export async function setCabinDays(formData: FormData): Promise<void> {
  await requireAdmin();
  const from = date(formData, "from");
  const to = date(formData, "to") ?? from;
  const start = date(formData, "start");
  const backTo = adminPath(start ? `/calendario?d=${start}` : "/calendario");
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

/** Back to the departures of a tour, keeping the month the calendar was showing. */
function departuresPage(tourId: string, formData: FormData, result: string): string {
  const month = str(formData, "sm");
  const query = [/^\d{4}-\d{2}$/.test(month) ? `sm=${month}` : "", result].filter(Boolean).join("&");
  return adminPath(`/tours/${tourId}?${query}#salidas`);
}

/** Schedules one departure. Without lugares/precio it uses the tour's own, adjusted by the season of that date. */
export async function addDeparture(formData: FormData): Promise<void> {
  await requireAdmin();
  const tourId = str(formData, "tourId");
  const start = date(formData, "date");
  const { tours, seasons } = await getCatalog();
  const tour = tours.find((item) => item.id === tourId);
  if (!tour || !start) redirect(departuresPage(tourId, formData, "error=invalid"));

  const draft = draftDeparture({ tourId: tour.id, days: tour.days, capacity: tour.maxGuests, basePrice: tour.basePrice }, start, seasons);
  const result = await db().from("departures").insert(draft);
  // The only expected failure is a second departure of the same tour on the same day.
  redirect(departuresPage(tourId, formData, result.error ? `error=invalid&detail=${encodeURIComponent("Ya existe una salida ese día.")}` : "ok=created"));
}

export async function saveDeparture(formData: FormData): Promise<void> {
  await requireAdmin();
  const tourId = str(formData, "tourId");
  const id = str(formData, "id");

  if (str(formData, "intent") === "delete") {
    // Departures with bookings are protected by a foreign key: cancel them instead.
    const result = await db().from("departures").delete().eq("id", id);
    redirect(departuresPage(tourId, formData, result.error ? "error=in_use" : "ok=deleted"));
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
  redirect(departuresPage(tourId, formData, "ok=saved"));
}

/** Schedules a departure on the chosen weekdays between two dates, skipping dates that already have one. */
export async function generateDepartures(formData: FormData): Promise<void> {
  await requireAdmin();
  const tourId = str(formData, "tourId");
  const from = date(formData, "from");
  const to = date(formData, "to");
  const weekdays = intList(formData, "weekdays").filter((day) => day >= 0 && day <= 6);
  const { tours, seasons } = await getCatalog();
  const tour = tours.find((item) => item.id === tourId);
  if (!tour || !from || !to || to < from || daysBetween(from, to) > 2 * MAX_RANGE_DAYS || weekdays.length === 0) {
    redirect(departuresPage(tourId, formData, `error=invalid&detail=${encodeURIComponent("Elige al menos un día de la semana y un rango de fechas.")}`));
  }

  const plan = {
    tourId: tour.id,
    days: tour.days,
    capacity: Math.max(1, int(formData, "capacity", tour.maxGuests)),
    basePrice: Math.max(0, int(formData, "price", tour.basePrice)),
  };
  const drafts = planDepartures(plan, { weekdays }, from, to, seasons);
  const existing = unwrap<{ start_date: string }[]>(
    await db().from("departures").select("start_date").eq("tour_id", tour.id).gte("start_date", from).lte("start_date", to),
    "existing departures",
  );
  const taken = new Set(existing.map((row) => row.start_date));
  const fresh = drafts.filter((draft) => !taken.has(draft.start_date));
  if (fresh.length > 0) unwrap(await db().from("departures").insert(fresh), "schedule departures");

  // Remember the weekdays so the form starts with them next time.
  unwrap(await db().from("tours").update({ departure_weekdays: weekdays }).eq("id", tour.id), "remember weekdays");
  updateTag(CATALOG_TAG);
  const skipped = drafts.length - fresh.length;
  const detail = `${fresh.length} salida(s) nuevas${skipped > 0 ? `; ${skipped} fecha(s) ya tenían salida` : ""}.`;
  redirect(departuresPage(tourId, formData, `ok=generated&detail=${encodeURIComponent(detail)}`));
}

/** Removes the departures of a tour between two dates that nobody has booked. */
export async function clearDepartures(formData: FormData): Promise<void> {
  await requireAdmin();
  const tourId = str(formData, "tourId");
  const from = date(formData, "from");
  const to = date(formData, "to");
  if (!from || !to || to < from) redirect(departuresPage(tourId, formData, "error=invalid"));

  const inRange = unwrap<{ id: string }[]>(
    await db().from("departures").select("id").eq("tour_id", tourId).gte("start_date", from).lte("start_date", to),
    "departures in range",
  ).map((row) => row.id);
  let removed = 0;
  // In batches: the ids travel in the URL of the request.
  for (let i = 0; i < inRange.length; i += 100) {
    const batch = inRange.slice(i, i + 100);
    const booked = unwrap<{ departure_id: string }[]>(await db().from("bookings").select("departure_id").in("departure_id", batch), "booked departures");
    const free = batch.filter((id) => !booked.some((row) => row.departure_id === id));
    if (free.length > 0) unwrap(await db().from("departures").delete().in("id", free), "clear departures");
    removed += free.length;
  }
  const kept = inRange.length - removed;
  const detail = `${removed} salida(s) eliminadas${kept > 0 ? `; ${kept} con reservas se conservaron` : ""}.`;
  redirect(departuresPage(tourId, formData, `ok=deleted&detail=${encodeURIComponent(detail)}`));
}
