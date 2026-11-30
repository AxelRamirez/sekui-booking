import type { Addon, Cabin, CabinDay, Faq, MediaItem, Review, Season, Tour } from "./types";

/* Database rows (snake_case) → app objects (camelCase). */

type Row = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const int = (value: unknown): number => (typeof value === "number" ? value : Number(value) || 0);
const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const object = <T>(value: unknown): T => (value && typeof value === "object" ? value : {}) as T;

export function toTour(row: Row): Tour {
  return {
    id: text(row.id),
    slug: text(row.slug),
    status: text(row.status) as Tour["status"],
    location: text(row.location),
    name: object(row.name),
    summary: object(row.summary),
    description: object(row.description),
    highlights: object(row.highlights),
    activityDays: list(row.itinerary),
    category: text(row.category) as Tour["category"],
    difficulty: text(row.difficulty) as Tour["difficulty"],
    days: int(row.days),
    nights: int(row.nights),
    basePrice: int(row.base_price),
    maxGuests: int(row.max_guests),
    seasonMonths: list(row.season_months),
    departureWeekdays: list(row.departure_weekdays),
    minAge: int(row.min_age),
    image: text(row.image),
    gallery: list(row.gallery),
    sortOrder: int(row.sort_order),
  };
}

export function toCabin(row: Row): Cabin {
  return {
    id: text(row.id),
    slug: text(row.slug),
    location: text(row.location),
    name: object(row.name),
    description: object(row.description),
    features: object(row.features),
    bedType: text(row.bed_type),
    capacity: int(row.capacity),
    hasBathroom: Boolean(row.has_bathroom),
    rates: Array.from({ length: 7 }, (_, day) => int(list<number>(row.nightly_rates)[day])),
    image: text(row.image),
    gallery: list(row.gallery),
    isActive: Boolean(row.is_active),
    sortOrder: int(row.sort_order),
  };
}

export function toCabinDay(row: Row): CabinDay {
  return {
    cabinId: text(row.cabin_id),
    date: text(row.date),
    isBlocked: Boolean(row.is_blocked),
    price: row.price === null || row.price === undefined ? null : int(row.price),
    note: text(row.note),
  };
}

export function toSeason(row: Row): Season {
  return {
    id: text(row.id),
    name: text(row.name),
    startDate: text(row.start_date),
    endDate: text(row.end_date),
    adjustmentPct: Number(row.adjustment_pct) || 0,
    minNights: int(row.min_nights) || 1,
    appliesTo: text(row.applies_to) as Season["appliesTo"],
    isActive: Boolean(row.is_active),
  };
}

export function toAddon(row: Row): Addon {
  return {
    id: text(row.id),
    slug: text(row.slug),
    name: object(row.name),
    description: object(row.description),
    price: int(row.price),
    unit: text(row.unit) as Addon["unit"],
    appliesTo: text(row.applies_to) as Addon["appliesTo"],
    isActive: Boolean(row.is_active),
    sortOrder: int(row.sort_order),
  };
}

export function toReview(row: Row): Review {
  return {
    id: text(row.id),
    name: text(row.name),
    origin: object(row.origin),
    quote: object(row.quote),
    rating: Number(row.rating) || 5,
    photo: text(row.photo),
    tourId: (row.tour_id as string | null) ?? null,
    isPublished: Boolean(row.is_published),
    sortOrder: int(row.sort_order),
  };
}

export function toFaq(row: Row): Faq {
  return {
    id: text(row.id),
    question: object(row.question),
    answer: object(row.answer),
    isPublished: Boolean(row.is_published),
    sortOrder: int(row.sort_order),
  };
}

export function toMedia(row: Row): MediaItem {
  return {
    id: text(row.id),
    path: text(row.path),
    url: text(row.url),
    kind: text(row.kind) === "video" ? "video" : "image",
    alt: text(row.alt),
    sizeBytes: row.size_bytes === null || row.size_bytes === undefined ? null : int(row.size_bytes),
    createdAt: text(row.created_at),
  };
}
