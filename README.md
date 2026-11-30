# Sekui — eco-cabins and tours in Agua Verde

Booking site and back office for **Eco Cabañas Sekui** (Puerto Agua Verde, Loreto, Baja California Sur). Guests book cabins by the night or a seat on a tour departure; staff run everything from `/admin`. Data, photos and staff logins live in **Supabase**; emails go through **Resend**; card payments through **Stripe** (optional).

- **Three languages**: English, Spanish and French, with a locale prefix in every URL (`/en`, `/es`, `/fr`). The back office is in Spanish at `/admin`.
- **Cabin stays**: pick dates, see which cabins are free and what they cost (weekday/weekend rates, seasons, special prices per day), book one or several.
- **Tours**: fixed departures with a number of spots each; month → tour → departure → travelers.
- **Requests and payments**: web bookings arrive as requests that staff approve (or book instantly, a setting). Guests pay a deposit by bank transfer (staff record it) or by card when Stripe is configured. Dates stay on hold while a guest is paying.
- **Emails**: request received, payment details, confirmation, payment receipt, date change, cancellation, and a reminder some days before arrival. Staff get a notice for each new request, payment and message.
- **Back office**: dashboard, bookings (approve, record payments, change dates, cancel, check-in/out, manual bookings), cabin calendar (block nights, special prices), tours and departures, cabins, seasons, add-ons, photo/video library, site content, settings and staff accounts.

Built with Next.js 16 (App Router, Cache Components, Proxy), React 19, Tailwind CSS 4, Supabase (Postgres, Auth, Storage), Resend, Stripe and Zod. All code is in English.

## Getting started

1. Create a project at https://supabase.com.
2. Copy `.env.example` to `.env.local` and fill in the Supabase values (and `ADMIN_EMAIL`).
3. Create the tables and load the starting content:
   ```bash
   npm install
   npm run db:setup     # = db:migrate + db:seed
   npm run dev
   ```
4. Open http://localhost:3000 for the site and http://localhost:3000/admin for the back office. The seed prints the admin password if `ADMIN_PASSWORD` was empty.

| Script | What it does |
| --- | --- |
| `npm run db:migrate` | Applies `supabase/migrations/*.sql` once each (needs `DATABASE_URL`). You can also paste the SQL into the Supabase SQL editor. |
| `npm run db:seed` | Loads settings, the five cabins, the tour catalogue with a year of departures, add-ons, FAQs and the first admin. Never overwrites existing rows. |

### What the seed loads

- **Real**: the five Agua Verde cabins (rates MXN 1,800 Sun–Thu / 2,800 Fri–Sat), check-in 3 pm / check-out 11 am, 50% deposit with the balance on arrival, MXN 1,000 security deposit, house rules, amenities, WhatsApp number, FAQs.
- **Placeholder, to replace from the back office**: the twelve tours (texts, prices, departures) and their three add-ons, every photo (Unsplash) and the hero video. Sample reviews are loaded unpublished and the headline stats are empty, so nothing invented is shown as social proof.
- The four activities (hiking, snorkel, island trips, paddle board) are add-ons without a price, inactive until staff price them.

## How bookings work

```
requested ──approve──▶ pending_payment ──payment──▶ confirmed ──▶ (check-in, check-out)
    │                        │                          │
 decline                hold expires                 cancel (refund by policy)
    ▼                        ▼                          ▼
 declined                 expired ──reopen──▶ …      cancelled
```

- With **approval on** (default), a web booking starts as `requested` and holds its dates for the hold window (48 h by default). An unanswered request stays in the back office but stops blocking the calendar; approving it re-checks availability, emails the guest the bank details and starts the payment window.
- With **approval off**, it starts at `pending_payment`: card bookings go straight to checkout (35-minute hold), transfer bookings get the bank details.
- Recording a payment (or a Stripe payment) confirms the booking. The balance can be paid later; for stays it is due on arrival.
- **Tours take cabins too.** A tour package sleeps in the cabins of its location, so each tour booking is assigned the free cabins that fit the group for its nights (fewest spare beds first). Those cabins are no longer offered for stays, a departure only shows as many spots as there are free beds, and staff can move the group to other cabins from the booking page. Day trips and locations without cabins skip this.
- Inventory is checked inside Postgres functions that take one advisory lock, so two guests can never get the same cabin night or the last spot (`supabase/migrations`).
- Guests manage their booking at `/my-trip` with their code and email: pay, see bank details, download an `.ics`, cancel, and (tours) change departure.

Rules (deposit %, payment windows, cut-offs, cancellation tiers, VAT, reminder days) are edited in **Ajustes** and stored in the `settings` table; defaults are in `lib/settings/types.ts`.

## Pricing

- **Cabins**: each cabin has a rate for every day of the week (the night slept). A **season** adjusts rates by a percentage for a date range and can require a minimum stay. A **special price** on a given night (set in the calendar) overrides both.
- **Tours**: each departure has its own price per person. Seasons that apply to tours set the price when departures are generated.
- **Add-ons**: per person, per booking, per night, or per person per night.
- Staff can set an **agreed total** on any booking (group packages, discounts).
- Prices include VAT by default; switch it off in settings to add VAT as a separate line.

## Emails (Resend)

Set `RESEND_API_KEY` and `EMAIL_FROM` (a sender on a domain verified in Resend). Without the key every message is still rendered and stored in **Correos**, marked "solo registrado". Reminders and hold expiry run from `GET /api/cron/daily` with `Authorization: Bearer $CRON_SECRET`; `vercel.json` schedules it daily at 15:00 UTC (8 am in Baja California Sur). Staff can also trigger it from **Correos**.

## Stripe

1. Put the keys in `.env.local` (`sk_test_…` to try it, `sk_live_…` to charge).
2. Add a webhook to `/api/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`, and set `STRIPE_WEBHOOK_SECRET`. Locally: `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

The confirmation page also checks the Checkout Session directly, so bookings confirm even if the webhook is late. Payments are charged in MXN; card refunds go through the Refunds API, while transfers and cash are returned by staff. Without Stripe keys a simulated checkout exists in development only.

## Project structure

```
proxy.ts                      Locale redirect for the site; session gate for /admin
app/
  [lang]/                     Public site (lang is a root param)
    stay/                     Cabin availability and booking form
    tours/, calendar/         Tours and departures
    book/[departureId]/       Tour booking form
    my-trip/[code]/…          Guest self-service
  admin/                      Back office (own root layout, Spanish)
    (panel)/…                 Dashboard, bookings, calendar, catalogue, content, settings
    actions/                  Server Actions of the back office
  actions/                    Server Actions of the public site
  api/stripe/webhook/         Stripe webhook
  api/cron/daily/             Reminders and hold expiry
  api/bookings/[code]/calendar/  .ics download
components/                   UI components (components/admin for the back office)
lib/
  booking/                    Domain: pricing, availability, schedule, rules, service, notifications
  catalog/                    Tours, cabins, seasons, add-ons, reviews, FAQs (cached reads)
  settings/                   Settings types and defaults
  supabase/                   Clients: secret-key (server), cookie-based (staff login), browser (uploads)
  email/                      Templates, Resend delivery, outbox
  payments/                   Stripe provider and checkout orchestration
  admin/                      Auth, metrics, form parsing, departure planning
  db/                         Seed content
  i18n/                       Locales, dictionaries (en/es/fr), formatting helpers
scripts/                      migrate.ts, seed.ts
supabase/migrations/          Schema, inventory functions, RLS
```

### Data access and security

- Every table has RLS enabled with no policies: nothing is readable with the publishable key. The Next.js server uses the secret key (`lib/supabase/admin.ts`).
- Staff sign in with Supabase Auth; a login only works if the user is also listed in the `admins` table. There are two roles: administrators use the whole back office; reception only sees bookings and the calendar and can create bookings (`requireStaff` vs `requireAdmin` in `lib/admin/auth.ts`). The proxy keeps signed-out visitors out of `/admin`, and every page and Server Action checks again.
- Uploads go from the browser straight to Supabase Storage through one-time signed URLs issued to signed-in staff.
- Catalogue and settings reads are cached (`use cache`, tag `catalog`) so public pages stay static; saving anything in the back office invalidates the tag. Availability, bookings and prices per date are always read live.

### Adding a language

Add it to `lib/i18n/config.ts` and create its dictionary in `lib/i18n/dictionaries/`. Content edited in the back office has Spanish as the source language; other languages fall back to Spanish when left empty.

## Deploying

### Back office on its own domain

Set `NEXT_PUBLIC_ADMIN_HOST` to the domain of the back office (for example `admin.sekuicabanas.com`, no protocol) and point that domain at the same deployment as the site. On that domain the proxy maps every URL onto the `/admin` routes, so staff work at `admin.sekuicabanas.com/reservas`; `/admin` on the public domain redirects there, and public pages are not served on the admin domain. Links to the guest site and in guest emails always use `NEXT_PUBLIC_SITE_URL`. Without the variable (local development) the back office stays at `/admin`. To try the domain setup locally, build and start with `NEXT_PUBLIC_ADMIN_HOST=admin.localhost:3000` and open `http://admin.localhost:3000`.

On Vercel, add both domains to the project (two `*.vercel.app` names work while there is no custom domain), then set `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_ADMIN_HOST` and redeploy: both are read at build time.

### Environment

Set the same environment variables on the host (plus `NEXT_PUBLIC_SITE_URL` with the public domain). The build reads the catalogue from Supabase, so the database must be migrated and seeded first. On Vercel the daily cron is picked up from `vercel.json`; elsewhere, call `/api/cron/daily` once a day with the bearer secret.
