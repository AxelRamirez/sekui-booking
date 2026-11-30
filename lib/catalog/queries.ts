import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { mergeSettings, type Settings } from "@/lib/settings/types";
import { db, unwrap } from "@/lib/supabase/admin";
import { toAddon, toCabin, toFaq, toReview, toSeason, toTour } from "./mappers";
import type { Addon, Cabin, Catalog, Faq, Review, Tour } from "./types";

/** One tag for everything staff edit in the back office; mutations call `updateTag(CATALOG_TAG)`. */
export const CATALOG_TAG = "catalog";

type Rows = Record<string, unknown>[];

/** Brand, policies, media slots and the rest of the admin-managed settings. */
export async function getSettings(): Promise<Settings> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");

  const rows = unwrap(await db().from("settings").select("key, value"), "settings") as { key: string; value: unknown }[];
  return mergeSettings(Object.fromEntries(rows.map((row) => [row.key, row.value])));
}

/** Tours, cabins, seasons, add-ons, reviews and FAQs, including unpublished ones. */
export async function getCatalog(): Promise<Catalog> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");

  const client = db();
  const [tours, cabins, seasons, addons, reviews, faqs] = await Promise.all([
    client.from("tours").select("*").order("sort_order").order("created_at"),
    client.from("cabins").select("*").order("sort_order").order("created_at"),
    client.from("seasons").select("*").order("start_date"),
    client.from("addons").select("*").order("sort_order").order("created_at"),
    client.from("reviews").select("*").order("sort_order").order("created_at"),
    client.from("faqs").select("*").order("sort_order").order("created_at"),
  ]);

  return {
    tours: (unwrap(tours, "tours") as Rows).map(toTour),
    cabins: (unwrap(cabins, "cabins") as Rows).map(toCabin),
    seasons: (unwrap(seasons, "seasons") as Rows).map(toSeason),
    addons: (unwrap(addons, "addons") as Rows).map(toAddon),
    reviews: (unwrap(reviews, "reviews") as Rows).map(toReview),
    faqs: (unwrap(faqs, "faqs") as Rows).map(toFaq),
  };
}

// ─── Public views of the catalog ────────────────────────────────────────────

export async function getPublishedTours(): Promise<Tour[]> {
  return (await getCatalog()).tours.filter((tour) => tour.status === "published");
}

export async function getPublishedTour(slug: string): Promise<Tour | null> {
  return (await getPublishedTours()).find((tour) => tour.slug === slug) ?? null;
}

export async function getActiveCabins(location?: string): Promise<Cabin[]> {
  const { cabins } = await getCatalog();
  return cabins.filter((cabin) => cabin.isActive && (!location || cabin.location === location));
}

export async function getActiveAddons(kind: "tour" | "stay"): Promise<Addon[]> {
  const { addons } = await getCatalog();
  return addons.filter((addon) => addon.isActive && (addon.appliesTo === "both" || addon.appliesTo === kind));
}

export async function getPublishedReviews(): Promise<Review[]> {
  return (await getCatalog()).reviews.filter((review) => review.isPublished);
}

export async function getPublishedFaqs(): Promise<Faq[]> {
  return (await getCatalog()).faqs.filter((faq) => faq.isPublished);
}
