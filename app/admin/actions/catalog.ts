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

/** New rows go to the end of their list. */
async function atTheEnd(table: string, id: string, values: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (id) return values;
  const last = await db().from(table).select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
  return { ...values, sort_order: ((last.data as { sort_order: number } | null)?.sort_order ?? 0) + 1 };
}

/** Lists that staff can reorder, and the page each one is shown on. */
const SORTABLE: Record<string, string> = {
  tours: "/tours",
  cabins: "/cabanas",
  addons: "/extras",
  reviews: "/contenido/opiniones",
  faqs: "/contenido/preguntas",
};

/** Moves a row one place up or down in its list and renumbers the list 1…n. */
export async function moveItem(formData: FormData): Promise<void> {
  await requireAdmin();
  const table = str(formData, "table");
  const page = SORTABLE[table];
  if (!page) redirect(adminPath());

  const { data, error } = await db().from(table).select("id").order("sort_order").order("created_at");
  if (error) throw new Error(`[db] reorder ${table}: ${error.message}`);
  const ids = (data as { id: string }[]).map((row) => row.id);
  const from = ids.indexOf(str(formData, "id"));
  const to = from + (str(formData, "direction") === "up" ? -1 : 1);
  if (from >= 0 && to >= 0 && to < ids.length) {
    [ids[from], ids[to]] = [ids[to], ids[from]];
    await Promise.all(ids.map((id, index) => db().from(table).update({ sort_order: index + 1 }).eq("id", id)));
    updateTag(CATALOG_TAG);
  }
  redirect(adminPath(page));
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
  const values = {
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
    min_age: Math.max(0, int(formData, "minAge")),
    image: str(formData, "image"),
    gallery: strList(formData, "gallery"),
    updated_at: new Date().toISOString(),
  };
  const saved = await save("tours", id, await atTheEnd("tours", id, values));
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

  const values = {
    slug,
    location: str(formData, "location") || "agua-verde",
    name,
    description: localized(formData, "description"),
    features: localizedList(formData, "features"),
    bed_type: str(formData, "bedType", 40) || "queen",
    capacity: Math.max(1, int(formData, "capacity", 2)),
    has_bathroom: bool(formData, "hasBathroom"),
    nightly_rates: Array.from({ length: 7 }, (_, day) => Math.max(0, int(formData, `rate_${day}`))),
    image: str(formData, "image"),
    gallery: strList(formData, "gallery"),
    is_active: bool(formData, "isActive"),
    updated_at: new Date().toISOString(),
  };
  const saved = await save("cabins", id, await atTheEnd("cabins", id, values));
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
  };
  // New add-ons get a unique slug from their name.
  const saved = await save("addons", id, id ? values : await atTheEnd("addons", id, { ...values, slug: `${slugify(name.es)}-${Date.now().toString(36)}` }));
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
  const values = {
    name,
    origin: localized(formData, "origin"),
    quote: localized(formData, "quote"),
    rating: Math.max(1, Math.min(5, decimal(formData, "rating", 5))),
    photo: str(formData, "photo"),
    tour_id: str(formData, "tourId") || null,
    is_published: bool(formData, "isPublished"),
  };
  await save("reviews", id, await atTheEnd("reviews", id, values));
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
  const values = { question, answer: localized(formData, "answer"), is_published: bool(formData, "isPublished") };
  await save("faqs", id, await atTheEnd("faqs", id, values));
  updateTag(CATALOG_TAG);
  redirect(adminPath(`/contenido/preguntas?ok=${id ? "saved" : "created"}`));
}
