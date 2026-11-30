import type { LocalizedList, LocalizedText } from "@/lib/i18n/localized";

export type TourCategory = "sea" | "wildlife" | "land" | "wellness" | "family";
export type TourDifficulty = "easy" | "moderate" | "active";
export type TourStatus = "draft" | "published" | "archived";

export const TOUR_CATEGORIES: TourCategory[] = ["sea", "wildlife", "land", "wellness", "family"];
export const TOUR_DIFFICULTIES: TourDifficulty[] = ["easy", "moderate", "active"];

export interface ItineraryDay {
  title: LocalizedText;
  description: LocalizedText;
}

export interface Tour {
  id: string;
  slug: string;
  status: TourStatus;
  /** Where the tour runs and which Sekui cabins host it. */
  location: string;
  name: LocalizedText;
  summary: LocalizedText;
  description: LocalizedList;
  highlights: LocalizedList;
  /** Activity days between arrival and departure. */
  activityDays: ItineraryDay[];
  category: TourCategory;
  difficulty: TourDifficulty;
  days: number;
  nights: number;
  /** All-inclusive price per person in MXN (regular season). */
  basePrice: number;
  /** Maximum travelers per departure. */
  maxGuests: number;
  /** Months (1-12) with departures. */
  seasonMonths: number[];
  /** Weekdays (0 = Sunday) on which departures start. */
  departureWeekdays: number[];
  minAge: number;
  image: string;
  gallery: string[];
  sortOrder: number;
}

export interface Cabin {
  id: string;
  slug: string;
  location: string;
  name: LocalizedText;
  description: LocalizedText;
  features: LocalizedList;
  bedType: string;
  /** Guests the cabin sleeps. */
  capacity: number;
  hasBathroom: boolean;
  /** MXN per night, Sunday to Thursday. */
  rateWeekday: number;
  /** MXN per night, Friday and Saturday. */
  rateWeekend: number;
  image: string;
  gallery: string[];
  isActive: boolean;
  sortOrder: number;
}

/** Per-day override for a cabin: closed for sale and/or a special price. */
export interface CabinDay {
  cabinId: string;
  date: string;
  isBlocked: boolean;
  price: number | null;
  note: string;
}

export type AppliesTo = "stay" | "tour" | "both";

/** A date range that adjusts prices (percentage over base) and minimum nights. */
export interface Season {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  adjustmentPct: number;
  minNights: number;
  appliesTo: AppliesTo;
  isActive: boolean;
}

export type AddonUnit = "person" | "booking" | "night" | "person_night";

export interface Addon {
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  /** MXN */
  price: number;
  unit: AddonUnit;
  appliesTo: AppliesTo;
  isActive: boolean;
  sortOrder: number;
}

export interface Review {
  id: string;
  name: string;
  origin: LocalizedText;
  quote: LocalizedText;
  rating: number;
  photo: string;
  tourId: string | null;
  isPublished: boolean;
  sortOrder: number;
}

export interface Faq {
  id: string;
  question: LocalizedText;
  answer: LocalizedText;
  isPublished: boolean;
  sortOrder: number;
}

export interface MediaItem {
  id: string;
  path: string;
  url: string;
  kind: "image" | "video";
  alt: string;
  sizeBytes: number | null;
  createdAt: string;
}

/** Everything the public site needs to render, loaded and cached together. */
export interface Catalog {
  tours: Tour[];
  cabins: Cabin[];
  seasons: Season[];
  addons: Addon[];
  reviews: Review[];
  faqs: Faq[];
}
