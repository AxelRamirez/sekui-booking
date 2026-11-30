import type { LocalizedList } from "@/lib/i18n/localized";

/** Decorative photo slots across the public site. Editable from the back office. */
export const SITE_IMAGE_SLOTS = {
  homeCollageMain: "Inicio · collage (principal)",
  homeCollageA: "Inicio · collage (pequeña 1)",
  homeCollageB: "Inicio · collage (pequeña 2)",
  homeAbout: "Inicio · sección «Sobre Sekui»",
  homeToursLeft: "Inicio · tours (decoración izquierda)",
  homeToursRight: "Inicio · tours (decoración derecha)",
  homeReviews: "Inicio · opiniones (píldora del título)",
  homePlan: "Inicio · fondo «Planea tu viaje»",
  moodKayak: "Inicio · círculo Kayak",
  moodSnorkel: "Inicio · círculo Snorkel",
  moodWhales: "Inicio · círculo Ballenas",
  moodHiking: "Inicio · círculo Senderismo",
  moodStars: "Inicio · círculo Estrellas",
  aboutMain: "Nosotros · foto principal",
  aboutA: "Nosotros · foto pequeña 1",
  aboutB: "Nosotros · foto pequeña 2",
  aboutCta: "Nosotros · banner final",
  contact: "Contacto · foto",
  cabinsGalleryA: "Cabañas · galería 1",
  cabinsGalleryB: "Cabañas · galería 2",
  cabinsGalleryC: "Cabañas · galería 3",
  cabinsGalleryD: "Cabañas · galería 4",
  locationAguaVerde: "Ubicación · Agua Verde",
  locationValle: "Ubicación · Valle de Guadalupe",
} as const;

export type SiteImageKey = keyof typeof SITE_IMAGE_SLOTS;

export interface CancellationTier {
  /** Applies when the trip starts at least this many days away. */
  minDays: number;
  /** 0–1 share of the amount paid that is refunded. */
  refundRate: number;
}

/** Business rules for the booking engine. Edited in the back office. */
export interface Policies {
  /** Web bookings arrive as requests that staff approve before the guest pays. */
  requireApproval: boolean;
  /** Share of the total paid to hold the dates (0–1). */
  depositRate: number;
  /** The deposit plan is offered only when the trip starts more than this many days away. */
  depositMinDays: number;
  /** Balance is due this many days before the trip starts (0 = on arrival). */
  balanceDueDays: number;
  /** Tour bookings close this many days before departure. */
  tourCutoffDays: number;
  /** Stays must be booked at least this many days before check-in. */
  stayCutoffDays: number;
  maxStayNights: number;
  /** Departures with this many spots left or fewer show as "last spots". */
  limitedThreshold: number;
  /** Minutes a booking holds inventory while the guest pays by card. */
  cardHoldMinutes: number;
  /** Hours a booking holds inventory while waiting for a bank transfer. */
  transferHoldHours: number;
  /** VAT rate (0.16 = 16%). */
  taxRate: number;
  /** True: published prices already include VAT. False: VAT is added at checkout. */
  pricesIncludeTax: boolean;
  reschedule: {
    maxCount: number;
    minDaysBefore: number;
    freeDaysBefore: number;
    /** MXN per booking when changing dates between minDaysBefore and freeDaysBefore. */
    fee: number;
  };
  /** Refund rate by days before the trip, evaluated top-down. */
  cancellationTiers: CancellationTier[];
}

export interface Settings {
  brand: {
    name: string;
    fullName: string;
    legalName: string;
    email: string;
    /** Display format, e.g. "+52 664 693 0269". */
    whatsapp: string;
    address: string;
    instagram: string;
    facebook: string;
    tiktok: string;
  };
  hero: {
    videoDesktop: string;
    videoMobile: string;
    poster: string;
  };
  images: Record<SiteImageKey, string>;
  /** Headline numbers on the home and about pages. Empty values are hidden. */
  stats: {
    rating: string;
    travelers: string;
    tours: string;
  };
  /** Bank transfer details shown to guests who pay by transfer. */
  bank: {
    bank: string;
    clabe: string;
    account: string;
    holder: string;
  };
  policies: Policies;
  stay: {
    checkInTime: string;
    checkOutTime: string;
    /** MXN per cabin, collected on arrival and returned at check-out. */
    securityDeposit: number;
    rules: LocalizedList;
    amenities: LocalizedList;
  };
  notifications: {
    /** Staff addresses that receive new requests, payments and messages. */
    adminEmails: string[];
    /** Days before arrival on which guests get a reminder email. */
    reminderDays: number[];
  };
}

export type SettingsKey = keyof Settings;

const unsplash = (id: string, width = 1600) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${width}&q=80`;

export const defaultSettings: Settings = {
  brand: {
    name: "Sekui",
    fullName: "Eco Cabañas Sekui",
    legalName: "",
    email: "",
    whatsapp: "+52 664 693 0269",
    address: "Puerto Agua Verde, Loreto, Baja California Sur, México",
    instagram: "",
    facebook: "",
    tiktok: "",
  },
  hero: {
    videoDesktop: "/media/hero-720.mp4",
    videoMobile: "/media/hero-360.mp4",
    poster: "/media/hero-poster.jpg",
  },
  images: {
    homeCollageMain: unsplash("1535262412227-85541e910204"),
    homeCollageA: unsplash("1510414842594-a61c69b5ae57"),
    homeCollageB: unsplash("1419242902214-272b3f66ee7a"),
    homeAbout: unsplash("1542718610-a1d656d1884c"),
    homeToursLeft: unsplash("1473116763249-2faaef81ccda"),
    homeToursRight: unsplash("1559128010-7c1ad6e1b6a5"),
    homeReviews: unsplash("1535262412227-85541e910204"),
    homePlan: unsplash("1547036967-23d11aacaee0"),
    moodKayak: unsplash("1517176118179-65244903d13c"),
    moodSnorkel: unsplash("1544551763-46a013bb70d5"),
    moodWhales: unsplash("1518877593221-1f28583780b4"),
    moodHiking: unsplash("1682687220742-aba13b6e50ba"),
    moodStars: unsplash("1419242902214-272b3f66ee7a"),
    aboutMain: unsplash("1542718610-a1d656d1884c"),
    aboutA: unsplash("1504674900247-0877df9cc836"),
    aboutB: unsplash("1517176118179-65244903d13c"),
    aboutCta: unsplash("1535262412227-85541e910204"),
    contact: unsplash("1473116763249-2faaef81ccda"),
    cabinsGalleryA: unsplash("1618773928121-c32242e63f39"),
    cabinsGalleryB: unsplash("1471922694854-ff1b63b20054"),
    cabinsGalleryC: unsplash("1510672981848-a1c4f1cb5ccf"),
    cabinsGalleryD: unsplash("1490730141103-6cac27aaab94"),
    locationAguaVerde: unsplash("1535262412227-85541e910204"),
    locationValle: unsplash("1506377247377-2a5b3b417ebb"),
  },
  stats: { rating: "", travelers: "", tours: "" },
  bank: { bank: "", clabe: "", account: "", holder: "" },
  policies: {
    requireApproval: true,
    depositRate: 0.5,
    depositMinDays: 0,
    balanceDueDays: 0,
    tourCutoffDays: 7,
    stayCutoffDays: 1,
    maxStayNights: 30,
    limitedThreshold: 3,
    cardHoldMinutes: 35,
    transferHoldHours: 48,
    taxRate: 0.16,
    pricesIncludeTax: true,
    reschedule: { maxCount: 2, minDaysBefore: 15, freeDaysBefore: 30, fee: 1500 },
    cancellationTiers: [
      { minDays: 45, refundRate: 1 },
      { minDays: 30, refundRate: 0.5 },
      { minDays: 0, refundRate: 0 },
    ],
  },
  stay: {
    checkInTime: "15:00",
    checkOutTime: "11:00",
    securityDeposit: 1000,
    rules: {
      es: [
        "No fumar",
        "No cocinar",
        "No hacer fogatas",
        "No se permiten mascotas dentro de las habitaciones",
        "No tirar basura en la playa",
        "Desconéctate de la ciudad y conecta con la naturaleza 🍂",
      ],
      en: [
        "No smoking",
        "No cooking",
        "No campfires",
        "No pets inside the rooms",
        "No littering on the beach",
        "Disconnect from the city and connect with nature 🍂",
      ],
      fr: [
        "Interdiction de fumer",
        "Interdiction de cuisiner",
        "Pas de feux de camp",
        "Pas d'animaux dans les chambres",
        "Ne laissez aucun déchet sur la plage",
        "Déconnectez-vous de la ville et connectez-vous à la nature 🍂",
      ],
    },
    amenities: {
      es: ["WiFi", "Agua caliente", "Ventilador solar", "Iluminación", "Área de carga para celulares", "Baño privado completo", "Camas equipadas (sábanas, almohadas, edredón y cobijas)", "Área común con malla sombra"],
      en: ["WiFi", "Hot water", "Solar fan", "Lighting", "Phone charging area", "Full private bathroom", "Made-up beds (sheets, pillows, duvet and blankets)", "Shaded common area"],
      fr: ["WiFi", "Eau chaude", "Ventilateur solaire", "Éclairage", "Espace de recharge pour téléphones", "Salle de bain privée complète", "Lits équipés (draps, oreillers, couette et couvertures)", "Espace commun ombragé"],
    },
  },
  notifications: { adminEmails: [], reminderDays: [7, 1] },
};

/** Stored settings over defaults, one level deep, so new fields never break old rows. */
export function mergeSettings(stored: Partial<Record<SettingsKey, unknown>>): Settings {
  const merged = structuredClone(defaultSettings) as unknown as Record<string, Record<string, unknown>>;
  for (const key of Object.keys(defaultSettings) as SettingsKey[]) {
    const value = stored[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      merged[key] = { ...merged[key], ...(value as Record<string, unknown>) };
    }
  }
  const settings = merged as unknown as Settings;
  settings.policies.reschedule = { ...defaultSettings.policies.reschedule, ...settings.policies.reschedule };
  return settings;
}

export function whatsappUrl(whatsapp: string): string {
  return `https://wa.me/${whatsapp.replace(/\D/g, "")}`;
}

/** "15:00" → "3:00 p.m." style label in the visitor's language. */
export function formatClock(time: string, intlLocale: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  if (!Number.isFinite(hours)) return time;
  return new Intl.DateTimeFormat(intlLocale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(
    new Date(Date.UTC(2026, 0, 1, hours, minutes || 0)),
  );
}
