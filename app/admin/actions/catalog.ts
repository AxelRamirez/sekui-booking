"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { bool, date, decimal, int, intList, localized, localizedList, slugify, str, strList } from "@/lib/admin/forms";
import { CATALOG_TAG } from "@/lib/catalog/queries";
import { TOUR_CATEGORIES, TOUR_DIFFICULTIES, type ItineraryDay } from "@/lib/catalog/types";
import { db } from "@/lib/supabase/admin";
import { adminPath } from "@/lib/admin/paths";

const oneOf = <T extends string>(value: string, options: readonly T[], fallback: T): T => (options.includes(value as T) ? (value as T) : fallback);

/** Saves a row (insert without id, update with it) and returns its id, or null when the slug is taken. */
async function save(table: string, id: string, values: Record<string, unknown>): Promise<string | null> {
  const query = id ? db().from(table).update(values).eq("id", id).select("id").single() : db().from(table).insert(values).select("id").single();
  const { data, error } = await query;
  if (error) {
    if (error.code === "23505") return null;
    throw new Error(`[db] save ${table}: ${error.message}`);
  }
  return (data as { id: string }).id;
}

/** Deletes a row; rows referenced by bookings are protected by foreign keys. */
async function remove(table: string, id: string): Promise<boolean> {
  const { error } = await db().from(table).delete().eq("id", id);
  if (error && error.code !== "23503") throw new Error(`[db] delete ${table}: ${error.message}`);
  return !error;
}

function parseItinerary(raw: string): ItineraryDay[] {
  try {
    const days = JSON.parse(raw) as ItineraryDay[];
    if (!Array.isArray(days)) return [];
    const clean = (value: unknown) => {
      const text = (value ?? {}) as Record<string, unknown>;
      return { es: String(text.es ?? "").trim(), en: String(text.en ?? "").trim(), fr: String(text.fr ?? "").trim() };
    };
    return days.map((day) => ({ title: clean(day?.title), description: clean(day?.description) })).filter((day) => day.title.es || day.title.en);
  } catch {
    return [];
  }
}

// ─── Tours ──────────────────────────────────────────────────────────────────

export async function saveTour(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  const name = localized(formData, "name");
  const slug = slugify(str(formData, "slug") || name.es);
  const formUrl = id ? adminPath(`/tours/${id}`) : adminPath("/tours/nuevo");
  if (!name.es || !slug) redirect(`${formUrl}?error=invalid`);

  const days = Math.max(1, int(formData, "days", 1));
  const saved = await save("tours", id, {
    slug,
    status: oneOf(str(formData, "status"), ["draft", "published", "archived"] as const, "draft"),
    location: str(formData, "location") || "agua-verde",
    name,
    summary: localized(formData, "summary"),
    description: localizedList(formData, "description"),
    highlights: localizedList(formData, "highlights"),
    itinerary: parseItinerary(str(formData, "itinerary", 100_000)),
    category: oneOf(str(formData, "category"), TOUR_CATEGORIES, "sea"),
    difficulty: oneOf(str(formData, "difficulty"), TOUR_DIFFICULTIES, "easy"),
    days,
    nights: Math.max(0, int(formData, "nights", days - 1)),
    base_price: Math.max(0, int(formData, "basePrice")),
    max_guests: Math.max(1, int(formData, "maxGuests", 10)),
    season_months: intList(formData, "seasonMonths").filter((month) => month >= 1 && month <= 12),
    departure_weekdays: intList(formData, "departureWeekdays").filter((day) => day >= 0 && day <= 6),
    min_age: Math.max(0, int(formData, "minAge")),
    image: str(formData, "image"),
    gallery: strList(formData, "gallery"),
    sort_order: int(formData, "sortOrder"),
    updated_at: new Date().toISOString(),
  });
  if (!saved) redirect(`${formUrl}?error=invalid&detail=${encodeURIComponent("Ya existe un tour con esa dirección (slug).")}`);

  updateTag(CATALOG_TAG);
  redirect(adminPath(`/tours/${saved}?ok=${id ? "saved" : "created"}`));
}

export async function deleteTour(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  const removed = await remove("tours", id);
  updateTag(CATALOG_TAG);
  redirect(removed ? adminPath("/tours?ok=deleted") : adminPath(`/tours/${id}?error=in_use&detail=${encodeURIComponent("Archívalo para ocultarlo del sitio.")}`));
}

// ─── Cabins ─────────────────────────────────────────────────────────────────

export async function saveCabin(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  const name = localized(formData, "name");
  const slug = slugify(str(formData, "slug") || name.es);
  const formUrl = id ? adminPath(`/cabanas/${id}`) : adminPath("/cabanas/nueva");
  if (!name.es || !slug) redirect(`${formUrl}?error=invalid`);

  const saved = await save("cabins", id, {
    slug,
    location: str(formData, "location") || "agua-verde",
    name,
    description: localized(formData, "description"),
    features: localizedList(formData, "features"),
    bed_type: str(formData, "bedType", 40) || "queen",
    capacity: Math.max(1, int(formData, "capacity", 2)),
    has_bathroom: bool(formData, "hasBathroom"),
    rate_weekday: Math.max(0, int(formData, "rateWeekday")),
    rate_weekend: Math.max(0, int(formData, "rateWeekend")),
    image: str(formData, "image"),
    gallery: strList(formData, "gallery"),
    is_active: bool(formData, "isActive"),
    sort_order: int(formData, "sortOrder"),
    updated_at: new Date().toISOString(),
  });
  if (!saved) redirect(`${formUrl}?error=invalid&detail=${encodeURIComponent("Ya existe una cabaña con ese identificador.")}`);

  updateTag(CATALOG_TAG);
  redirect(adminPath(`/cabanas/${saved}?ok=${id ? "saved" : "created"}`));
}

export async function deleteCabin(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  const removed = await remove("cabins", id);
  updateTag(CATALOG_TAG);
  redirect(removed ? adminPath("/cabanas?ok=deleted") : adminPath(`/cabanas/${id}?error=in_use&detail=${encodeURIComponent("Desactívala para dejar de venderla.")}`));
}

// ─── Seasons ────────────────────────────────────────────────────────────────

export async function saveSeason(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  if (str(formData, "intent") === "delete") {
    await remove("seasons", id);
    updateTag(CATALOG_TAG);
    redirect(adminPath("/temporadas?ok=deleted"));
  }

  const start = date(formData, "startDate");
  const end = date(formData, "endDate");
  const name = str(formData, "name", 120);
  if (!name || !start || !end || end < start) redirect(adminPath("/temporadas?error=invalid"));

  await save("seasons", id, {
    name,
    start_date: start,
    end_date: end,
    adjustment_pct: Math.max(-90, Math.min(500, decimal(formData, "adjustmentPct"))),
    min_nights: Math.max(1, int(formData, "minNights", 1)),
    applies_to: oneOf(str(formData, "appliesTo"), ["stay", "tour", "both"] as const, "both"),
    is_active: bool(formData, "isActive"),
  });
  updateTag(CATALOG_TAG);
  redirect(adminPath(`/temporadas?ok=${id ? "saved" : "created"}`));
}

// ─── Add-ons & activities ───────────────────────────────────────────────────

export async function saveAddon(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  if (str(formData, "intent") === "delete") {
    await remove("addons", id);
    updateTag(CATALOG_TAG);
    redirect(adminPath("/extras?ok=deleted"));
  }

  const name = localized(formData, "name");
  if (!name.es) redirect(adminPath("/extras?error=invalid"));
  const values = {
    name,
    description: localized(formData, "description"),
    price: Math.max(0, int(formData, "price")),
    unit: oneOf(str(formData, "unit"), ["person", "booking", "night", "person_night"] as const, "person"),
    applies_to: oneOf(str(formData, "appliesTo"), ["stay", "tour", "both"] as const, "both"),
    is_active: bool(formData, "isActive"),
    sort_order: int(formData, "sortOrder"),
  };
  // New add-ons get a unique slug from their name.
  const saved = await save("addons", id, id ? values : { ...values, slug: `${slugify(name.es)}-${Date.now().toString(36)}` });
  updateTag(CATALOG_TAG);
  redirect(saved ? adminPath(`/extras?ok=${id ? "saved" : "created"}`) : adminPath("/extras?error=invalid"));
}

// ─── Reviews & FAQs ─────────────────────────────────────────────────────────

export async function saveReview(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  if (str(formData, "intent") === "delete") {
    await remove("reviews", id);
    updateTag(CATALOG_TAG);
    redirect(adminPath("/contenido/opiniones?ok=deleted"));
  }

  const name = str(formData, "name", 120);
  if (!name) redirect(adminPath("/contenido/opiniones?error=invalid"));
  await save("reviews", id, {
    name,
    origin: localized(formData, "origin"),
    quote: localized(formData, "quote"),
    rating: Math.max(1, Math.min(5, decimal(formData, "rating", 5))),
    photo: str(formData, "photo"),
    tour_id: str(formData, "tourId") || null,
    is_published: bool(formData, "isPublished"),
    sort_order: int(formData, "sortOrder"),
  });
  updateTag(CATALOG_TAG);
  redirect(adminPath(`/contenido/opiniones?ok=${id ? "saved" : "created"}`));
}

export async function saveFaq(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = str(formData, "id");
  if (str(formData, "intent") === "delete") {
    await remove("faqs", id);
    updateTag(CATALOG_TAG);
    redirect(adminPath("/contenido/preguntas?ok=deleted"));
  }

  const question = localized(formData, "question");
  if (!question.es) redirect(adminPath("/contenido/preguntas?error=invalid"));
  await save("faqs", id, {
    question,
    answer: localized(formData, "answer"),
    is_published: bool(formData, "isPublished"),
    sort_order: int(formData, "sortOrder"),
  });
  updateTag(CATALOG_TAG);
  redirect(adminPath(`/contenido/preguntas?ok=${id ? "saved" : "created"}`));
}
