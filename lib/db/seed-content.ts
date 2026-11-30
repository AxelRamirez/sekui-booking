import { addons as demoAddons } from "./demo/addons";
import { photo } from "./demo/images";
import { reviews as demoReviews } from "./demo/reviews";
import { tours as demoTours } from "./demo/tours";

/*
 * Starting content for a new database (rows in table shape). After the first
 * `npm run db:seed` everything here is edited from the back office.
 */

// ─── Cabins ─────────────────────────────────────────────────────────────────
// The five cabins in Puerto Agua Verde.

/** MXN per night, Sunday to Saturday: 1,800 Sunday–Thursday, 2,800 Friday and Saturday. */
const BASE_RATES = [1800, 1800, 1800, 1800, 1800, 2800, 2800];

const QUEEN_FEATURES = {
  es: ["Cama queen", "WiFi", "Ventilador solar", "Ropa de cama incluida"],
  en: ["Queen bed", "WiFi", "Solar fan", "Bed linen included"],
  fr: ["Lit queen", "WiFi", "Ventilateur solaire", "Linge de lit inclus"],
};

const withBath = (features: typeof QUEEN_FEATURES, bath: { es: string; en: string; fr: string }) => ({
  es: [features.es[0], bath.es, ...features.es.slice(1)],
  en: [features.en[0], bath.en, ...features.en.slice(1)],
  fr: [features.fr[0], bath.fr, ...features.fr.slice(1)],
});

const FULL_BATH = { es: "Baño completo con agua caliente", en: "Full bathroom with hot water", fr: "Salle de bain complète avec eau chaude" };

const queenWithBath = (number: number, image: string) => ({
  slug: `cabana-${number}`,
  location: "agua-verde",
  name: { es: `Cabaña ${number}`, en: `Cabin ${number}`, fr: `Cabane ${number}` },
  description: {
    es: "Cabaña frente al mar con cama queen y baño completo. Ideal para dos personas.",
    en: "Beachfront cabin with a queen bed and a full bathroom. Ideal for two.",
    fr: "Cabane face à la mer avec lit queen et salle de bain complète. Idéale pour deux personnes.",
  },
  features: withBath(QUEEN_FEATURES, FULL_BATH),
  bed_type: "queen",
  capacity: 2,
  has_bathroom: true,
  nightly_rates: BASE_RATES,
  image,
  gallery: [],
  is_active: true,
  sort_order: number,
});

export const seedCabins = [
  queenWithBath(1, photo("sunsetCabin")),
  queenWithBath(2, photo("hammockCabin")),
  queenWithBath(3, photo("aFrame")),
  {
    slug: "cabana-4",
    location: "agua-verde",
    name: { es: "Cabaña 4", en: "Cabin 4", fr: "Cabane 4" },
    description: {
      es: "Cabaña frente al mar con cama queen. Por el momento no tiene baño propio; ideal para grupos que comparten los baños de las otras cabañas.",
      en: "Beachfront cabin with a queen bed. It has no bathroom of its own for now; ideal for groups sharing the bathrooms of the other cabins.",
      fr: "Cabane face à la mer avec lit queen. Elle n'a pas encore de salle de bain ; idéale pour les groupes qui partagent celles des autres cabanes.",
    },
    features: QUEEN_FEATURES,
    bed_type: "queen",
    capacity: 2,
    has_bathroom: false,
    nightly_rates: BASE_RATES,
    image: photo("bedroomWarm"),
    gallery: [],
    is_active: true,
    sort_order: 4,
  },
  {
    slug: "cabana-5-literas",
    location: "agua-verde",
    name: { es: "Cabaña 5 · Literas", en: "Cabin 5 · Bunk beds", fr: "Cabane 5 · Lits superposés" },
    description: {
      es: "Cabaña con dos literas para cuatro personas. Por el momento no tiene baño propio; ideal para familias y grupos.",
      en: "Cabin with two bunk beds for four people. It has no bathroom of its own for now; ideal for families and groups.",
      fr: "Cabane avec deux lits superposés pour quatre personnes. Elle n'a pas encore de salle de bain ; idéale pour les familles et les groupes.",
    },
    features: {
      es: ["2 literas (4 personas)", "WiFi", "Ventilador solar", "Ropa de cama incluida"],
      en: ["2 bunk beds (sleeps 4)", "WiFi", "Solar fan", "Bed linen included"],
      fr: ["2 lits superposés (4 personnes)", "WiFi", "Ventilateur solaire", "Linge de lit inclus"],
    },
    bed_type: "bunk",
    capacity: 4,
    has_bathroom: false,
    nightly_rates: BASE_RATES,
    image: photo("woodlandCabin"),
    gallery: [],
    is_active: true,
    sort_order: 5,
  },
];

// ─── Tours ──────────────────────────────────────────────────────────────────

export const seedTours = demoTours.map((tour, index) => ({
  slug: tour.slug,
  status: "published",
  location: tour.location,
  name: tour.name,
  summary: tour.summary,
  description: tour.description,
  highlights: tour.highlights,
  itinerary: tour.activityDays,
  category: tour.category,
  difficulty: tour.difficulty,
  days: tour.days,
  nights: tour.nights,
  base_price: tour.basePrice,
  max_guests: tour.maxGuests,
  season_months: tour.seasonMonths,
  departure_weekdays: tour.departureWeekdays,
  min_age: tour.minAge,
  image: photo(tour.image),
  gallery: tour.gallery.map((key) => photo(key)),
  sort_order: index,
}));

/** Peak periods for tour pricing. Cabin rates are not affected until staff choose so. */
export const seedSeasons = (year: number) => [
  { name: "Navidad y Año Nuevo", start_date: `${year}-12-18`, end_date: `${year + 1}-01-06`, adjustment_pct: 15, min_nights: 1, applies_to: "tour" },
  { name: "Semana Santa", start_date: `${year + 1}-03-20`, end_date: `${year + 1}-04-05`, adjustment_pct: 15, min_nights: 1, applies_to: "tour" },
];

// ─── Add-ons ────────────────────────────────────────────────────────────────

const activity = (slug: string, order: number, es: string, en: string, fr: string) => ({
  slug,
  name: { es, en, fr },
  description: { es: "", en: "", fr: "" },
  // Price pending: staff set it and activate the activity in the back office.
  price: 0,
  unit: "person",
  applies_to: "stay",
  is_active: false,
  sort_order: order,
});

export const seedAddons = [
  ...demoAddons.map((addon, index) => ({
    slug: addon.id,
    name: addon.name,
    description: addon.description,
    price: addon.price,
    unit: addon.unit,
    applies_to: "tour",
    is_active: true,
    sort_order: index,
  })),
  activity("senderismo", 10, "Senderismo guiado", "Guided hike", "Randonnée guidée"),
  activity("snorkel", 11, "Snorkel", "Snorkeling", "Snorkeling"),
  activity("recorrido-islas", 12, "Recorrido de visita a las islas", "Island boat trip", "Excursion vers les îles"),
  activity("paddle-board", 13, "Paddle board", "Paddle board", "Paddle"),
];

// ─── Reviews ────────────────────────────────────────────────────────────────
// Sample testimonials from the design phase. They start unpublished: publish real ones from the back office.

export const seedReviews = demoReviews.map((review) => ({
  name: review.name,
  origin: review.from,
  quote: review.quote,
  rating: review.rating,
  photo: photo(review.photo, 400),
  tour_slug: review.tour,
  is_published: false,
}));

// ─── FAQs ───────────────────────────────────────────────────────────────────

const faq = (es: [string, string], en: [string, string], fr: [string, string]) => ({
  question: { es: es[0], en: en[0], fr: fr[0] },
  answer: { es: es[1], en: en[1], fr: fr[1] },
});

export const seedFaqs = [
  faq(
    ["¿Dónde están las Eco Cabañas Sekui?", "En Puerto Agua Verde, municipio de Loreto, Baja California Sur, frente al Mar de Cortés."],
    ["Where are the Sekui eco-cabins?", "In Puerto Agua Verde, in the municipality of Loreto, Baja California Sur, right on the Sea of Cortez."],
    ["Où se trouvent les écocabanes Sekui ?", "À Puerto Agua Verde, dans la municipalité de Loreto, en Baja California Sur, au bord de la mer de Cortés."],
  ),
  faq(
    ["¿Cómo son las cabañas?", "Tenemos cinco cabañas: tres con cama queen y baño completo, una con cama queen y una con literas para cuatro personas. Los baños tienen acceso independiente de las habitaciones, por lo que los grupos pueden compartirlos."],
    ["What are the cabins like?", "We have five cabins: three with a queen bed and full bathroom, one with a queen bed and one with bunk beds for four. Bathrooms have their own entrance, separate from the rooms, so groups can share them."],
    ["Comment sont les cabanes ?", "Nous avons cinq cabanes : trois avec lit queen et salle de bain complète, une avec lit queen et une avec lits superposés pour quatre personnes. Les salles de bain ont un accès indépendant des chambres : les groupes peuvent donc les partager."],
  ),
  faq(
    ["¿A qué hora es el check-in y el check-out?", "El check-in es a partir de las 3:00 p.m. y el check-out a las 11:00 a.m."],
    ["What time are check-in and check-out?", "Check-in is from 3:00 p.m. and check-out is at 11:00 a.m."],
    ["À quelle heure se font l'arrivée et le départ ?", "L'arrivée se fait à partir de 15 h et le départ à 11 h."],
  ),
  faq(
    ["¿Cómo funciona el pago?", "Para apartar tus fechas se requiere el 50% de anticipo; el resto se paga al llegar. Al llegar pedimos un depósito de $1,000 MXN por cabaña o una identificación oficial, que se devuelve en el check-out."],
    ["How does payment work?", "A 50% deposit holds your dates; the rest is paid on arrival. On arrival we ask for a MXN 1,000 deposit per cabin or an official ID, returned at check-out."],
    ["Comment fonctionne le paiement ?", "Un acompte de 50 % bloque vos dates ; le solde se règle à l'arrivée. À l'arrivée, nous demandons une caution de 1 000 MXN par cabane ou une pièce d'identité, restituée au départ."],
  ),
  faq(
    ["¿Qué no está permitido?", "Fumar, cocinar, hacer fogatas, introducir mascotas a las habitaciones y tirar basura en la playa. Te invitamos a desconectarte de la ciudad y conectar con la naturaleza."],
    ["What is not allowed?", "Smoking, cooking, campfires, pets inside the rooms and littering on the beach. We invite you to disconnect from the city and connect with nature."],
    ["Qu'est-ce qui n'est pas autorisé ?", "Fumer, cuisiner, faire des feux de camp, faire entrer des animaux dans les chambres et laisser des déchets sur la plage. Nous vous invitons à vous déconnecter de la ville et à vous connecter à la nature."],
  ),
  faq(
    ["¿Qué actividades hay?", "Senderismo, snorkel, recorridos de visita a las islas y paddle board. Todas dependen del clima y del estado del mar."],
    ["What activities are there?", "Hiking, snorkeling, island boat trips and paddle boarding. All of them depend on weather and sea conditions."],
    ["Quelles activités proposez-vous ?", "Randonnée, snorkeling, excursions vers les îles et paddle. Toutes dépendent de la météo et de l'état de la mer."],
  ),
  faq(
    ["¿Viajan en grupo?", "Compártenos sus fechas y cuántas personas viajan para revisar disponibilidad y prepararles una cotización en paquete."],
    ["Traveling with a group?", "Send us your dates and how many people are traveling and we'll check availability and prepare a package quote."],
    ["Vous voyagez en groupe ?", "Indiquez-nous vos dates et le nombre de personnes : nous vérifions les disponibilités et vous préparons un devis."],
  ),
  faq(
    ["¿Qué pasa si el clima no es favorable?", "Todas las actividades dependen del clima y del estado del mar. Si una salida de tour se cancela por clima, puedes cambiarte a otra fecha sin costo o recibir un reembolso total."],
    ["What happens if the weather is bad?", "All activities depend on weather and sea conditions. If a tour departure is cancelled because of weather, you can move to another date for free or get a full refund."],
    ["Que se passe-t-il en cas de mauvais temps ?", "Toutes les activités dépendent de la météo et de l'état de la mer. Si un départ est annulé à cause de la météo, vous pouvez changer de date gratuitement ou être remboursé intégralement."],
  ),
];
