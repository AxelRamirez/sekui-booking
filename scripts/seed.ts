/**
 * Loads the starting content into Supabase: settings, the five Agua Verde
 * cabins, the tour catalogue with a year of departures, add-ons, FAQs and the
 * first back-office user. Safe to run again: existing rows are left untouched.
 * Run with `npm run db:seed`.
 */
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { planDepartures } from "@/lib/admin/departures";
import { addDays, todayString } from "@/lib/booking/dates";
import { toSeason, toTour } from "@/lib/catalog/mappers";
import { seedAddons, seedCabins, seedFaqs, seedReviews, seedSeasons, seedTours } from "@/lib/db/seed-content";
import { defaultSettings, type Settings } from "@/lib/settings/types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !secret) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.");
  process.exit(1);
}

const supabase = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

type Row = Record<string, unknown>;

function check<T>(result: { data: T; error: { message: string } | null }, context: string): T {
  if (result.error) throw new Error(`${context}: ${result.error.message}`);
  return result.data;
}

async function isEmpty(table: string): Promise<boolean> {
  const { count, error } = await supabase.from(table).select("*", { count: "exact", head: true });
  if (error) throw new Error(`${table}: ${error.message}`);
  return (count ?? 0) === 0;
}

async function seedSettings() {
  const env = process.env;
  const settings: Settings = {
    ...defaultSettings,
    brand: { ...defaultSettings.brand, legalName: env.BANK_HOLDER ?? "" },
    bank: { bank: env.BANK_NAME ?? "", clabe: env.BANK_CLABE ?? "", account: env.BANK_ACCOUNT ?? "", holder: env.BANK_HOLDER ?? "" },
    notifications: {
      ...defaultSettings.notifications,
      adminEmails: (env.ADMIN_NOTIFY_EMAIL ?? env.ADMIN_EMAIL ?? "").split(",").map((email) => email.trim()).filter(Boolean),
    },
  };
  const rows = Object.entries(settings).map(([key, value]) => ({ key, value }));
  check(await supabase.from("settings").upsert(rows, { onConflict: "key", ignoreDuplicates: true }), "settings");
  console.log("✓ settings");
}

async function seedCatalog() {
  check(await supabase.from("cabins").upsert(seedCabins, { onConflict: "slug", ignoreDuplicates: true }), "cabins");
  console.log(`✓ cabins (${seedCabins.length})`);

  check(await supabase.from("tours").upsert(seedTours, { onConflict: "slug", ignoreDuplicates: true }), "tours");
  console.log(`✓ tours (${seedTours.length})`);

  check(await supabase.from("addons").upsert(seedAddons, { onConflict: "slug", ignoreDuplicates: true }), "addons");
  console.log(`✓ add-ons (${seedAddons.length})`);

  if (await isEmpty("seasons")) {
    const year = Number(todayString(new Date()).slice(0, 4));
    check(await supabase.from("seasons").insert(seedSeasons(year)), "seasons");
    console.log("✓ seasons");
  }
  if (await isEmpty("faqs")) {
    check(await supabase.from("faqs").insert(seedFaqs.map((faq, index) => ({ ...faq, sort_order: index }))), "faqs");
    console.log(`✓ FAQs (${seedFaqs.length})`);
  }
}

async function seedReviewsOnce() {
  if (!(await isEmpty("reviews"))) return;
  const tours = check(await supabase.from("tours").select("id, slug"), "tours") as { id: string; slug: string }[];
  const rows = seedReviews.map(({ tour_slug, ...review }, index) => ({
    ...review,
    tour_id: tours.find((tour) => tour.slug === tour_slug)?.id ?? null,
    sort_order: index,
  }));
  check(await supabase.from("reviews").insert(rows), "reviews");
  console.log(`✓ reviews (${rows.length}, unpublished)`);
}

/** Twelve months of departures from each tour's schedule, only when there are none yet. */
async function seedDepartures() {
  if (!(await isEmpty("departures"))) return;
  const today = todayString(new Date());
  const tours = (check(await supabase.from("tours").select("*"), "tours") as Row[]).map(toTour);
  const seasons = (check(await supabase.from("seasons").select("*"), "seasons") as Row[]).map(toSeason);
  const drafts = tours.flatMap((tour) =>
    planDepartures(
      { tourId: tour.id, days: tour.days, capacity: tour.maxGuests, basePrice: tour.basePrice },
      { weekdays: tour.departureWeekdays, months: tour.seasonMonths },
      addDays(today, 1),
      addDays(today, 365),
      seasons,
    ),
  );
  for (let i = 0; i < drafts.length; i += 500) {
    check(await supabase.from("departures").upsert(drafts.slice(i, i + 500), { onConflict: "tour_id,start_date", ignoreDuplicates: true }), "departures");
  }
  console.log(`✓ departures (${drafts.length})`);
}

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) {
    console.log("· ADMIN_EMAIL is empty: no back-office user created.");
    return;
  }
  const existing = check(await supabase.from("admins").select("user_id").eq("email", email).maybeSingle(), "admins");
  if (existing) {
    console.log(`· admin ${email} already exists`);
    return;
  }

  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD || randomBytes(9).toString("base64url");
  let userId: string | undefined;
  const created = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) {
    // The auth user may exist from an earlier run; reuse it and reset the password.
    const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) throw new Error(`admin user: ${created.error.message}`);
    const user = data.users.find((candidate) => candidate.email?.toLowerCase() === email);
    if (!user) throw new Error(`admin user: ${created.error.message}`);
    userId = user.id;
    const updated = await supabase.auth.admin.updateUserById(user.id, { password, email_confirm: true });
    if (updated.error) throw new Error(`admin password: ${updated.error.message}`);
  } else {
    userId = created.data.user.id;
  }

  check(await supabase.from("admins").upsert({ user_id: userId, email, name: "Administrador", role: "admin" }), "admins");
  console.log(`✓ admin user ${email}`);
  if (generated) console.log(`  Temporary password: ${password}  (change it in /admin/ajustes)`);
}

async function main() {
  await seedSettings();
  await seedCatalog();
  await seedReviewsOnce();
  await seedDepartures();
  await seedAdmin();
  console.log("Seed complete. If the dev server is already running, restart it so the cached catalogue is reloaded.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
