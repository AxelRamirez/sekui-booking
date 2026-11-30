import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { createReservation } from "@/app/admin/actions/bookings";
import { SubmitButton } from "@/components/admin/buttons";
import { Checkbox, Empty, Field, Flash, money, PageHeader, Section, shortDate, Skeleton } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/auth";
import { addDays, isDateString, todayString } from "@/lib/booking/dates";
import { listDepartures, searchStay, stayDatesProblem } from "@/lib/booking/service";
import { getActiveAddons, getCatalog, getSettings } from "@/lib/catalog/queries";
import type { Addon } from "@/lib/catalog/types";
import { tr } from "@/lib/i18n/localized";
import type { Settings } from "@/lib/settings/types";
import { adminPath } from "@/lib/admin/paths";

export const metadata: Metadata = { title: "Nueva reserva" };

type Query = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

export default function NewBookingPage({ searchParams }: PageProps<"/admin/reservas/nueva">) {
  return (
    <>
      <Link href={adminPath("/reservas")} className="mb-4 inline-block text-sm text-muted underline underline-offset-4">
        ← Reservas
      </Link>
      <PageHeader title="Nueva reserva" subtitle="Para reservas que llegan por WhatsApp, teléfono o en persona." />
      <Suspense fallback={<Skeleton rows={4} />}>
        <NewBooking searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function NewBooking({ searchParams }: { searchParams: Promise<Query> }) {
  await requireStaff();
  const query = await searchParams;
  const kind = one(query.kind) === "tour" ? "tour" : "stay";
  const settings = await getSettings();

  return (
    <div className="flex flex-col gap-6">
      <Flash query={query} />
      <nav className="flex gap-2 text-sm">
        {[
          { key: "stay", label: "Estancia en cabañas" },
          { key: "tour", label: "Tour" },
        ].map((option) => (
          <Link
            key={option.key}
            href={adminPath(`/reservas/nueva?kind=${option.key}`)}
            className={`rounded-control border px-4 py-2 ${kind === option.key ? "border-fg bg-fg text-bg" : "border-line hover:border-fg"}`}
          >
            {option.label}
          </Link>
        ))}
      </nav>
      {kind === "stay" ? <StayBooking query={query} settings={settings} /> : <TourBooking query={query} settings={settings} />}
    </div>
  );
}

async function StayBooking({ query, settings }: { query: Query; settings: Settings }) {
  const now = new Date();
  const checkIn = one(query.in);
  const checkOut = one(query.out);
  const hasDates = isDateString(checkIn) && isDateString(checkOut);
  const valid = hasDates && !stayDatesProblem(checkIn, checkOut, now, settings.policies, true);
  const [search, addons] = valid ? await Promise.all([searchStay(checkIn, checkOut), getActiveAddons("stay")]) : [null, []];

  return (
    <>
      <Section title="1. Fechas">
        <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <input type="hidden" name="kind" value="stay" />
          <Field label="Llegada">
            <input type="date" name="in" required defaultValue={checkIn || todayString(now)} className="field" />
          </Field>
          <Field label="Salida">
            <input type="date" name="out" required defaultValue={checkOut || addDays(todayString(now), 1)} className="field" />
          </Field>
          <button type="submit" className="btn btn-outline btn-sm border-line">
            Ver disponibilidad
          </button>
        </form>
        {hasDates && !valid && <p className="mt-3 text-sm text-danger">Revisa las fechas: la salida debe ser posterior a la llegada.</p>}
      </Section>

      {search && (
        <form action={createReservation} className="flex flex-col gap-6">
          <input type="hidden" name="kind" value="stay" />
          <input type="hidden" name="in" value={checkIn} />
          <input type="hidden" name="out" value={checkOut} />
          <Section
            title="2. Cabañas"
            hint={`${shortDate(checkIn)} → ${shortDate(checkOut)} · ${search.nights} noche(s)${search.minNights > 1 ? ` · mínimo de temporada: ${search.minNights} noches` : ""}`}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {search.options.map(({ cabin, available, total }) => (
                <label key={cabin.id} className={`choice flex items-start gap-3 ${available ? "" : "opacity-50"}`}>
                  <input type="checkbox" name="cabins" value={cabin.id} disabled={!available} className="mt-1 size-4 accent-[var(--accent)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{tr(cabin.name, "es")}</span>
                    <span className="block text-xs text-muted">
                      {cabin.capacity} personas · {cabin.hasBathroom ? "con baño" : "sin baño propio"}
                    </span>
                  </span>
                  <span className="text-right text-sm font-semibold whitespace-nowrap">{available ? money(total) : "Ocupada"}</span>
                </label>
              ))}
            </div>
            <div className="mt-4 max-w-40">
              <Field label="Personas">
                <input type="number" name="guests" min={1} required defaultValue={2} className="field" />
              </Field>
            </div>
            <AddonChoices addons={addons} />
          </Section>
          <GuestAndPayment settings={settings} />
        </form>
      )}
    </>
  );
}

async function TourBooking({ query, settings }: { query: Query; settings: Settings }) {
  const { tours } = await getCatalog();
  const tourId = one(query.tour);
  const tour = tours.find((item) => item.id === tourId);
  const [departures, addons] = tour ? await Promise.all([listDepartures({ tourId: tour.id, includeAll: true }), getActiveAddons("tour")]) : [[], []];
  const open = departures.filter((item) => item.departure.status === "scheduled");

  return (
    <>
      <Section title="1. Tour">
        <form className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <input type="hidden" name="kind" value="tour" />
          <Field label="Tour">
            <select name="tour" required defaultValue={tourId} className="field">
              <option value="">Elige un tour…</option>
              {tours
                .filter((item) => item.status !== "archived")
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {tr(item.name, "es")}
                    {item.status === "draft" ? " (borrador)" : ""}
                  </option>
                ))}
            </select>
          </Field>
          <button type="submit" className="btn btn-outline btn-sm border-line">
            Ver salidas
          </button>
        </form>
      </Section>

      {tour && (
        <form action={createReservation} className="flex flex-col gap-6">
          <input type="hidden" name="kind" value="tour" />
          <input type="hidden" name="tour" value={tour.id} />
          <Section title="2. Salida" hint={`${tr(tour.name, "es")} · ${tour.days} días / ${tour.nights} noches`}>
            {open.length === 0 ? (
              <Empty>
                Este tour no tiene salidas programadas.{" "}
                <Link href={adminPath(`/tours/${tour.id}`)} className="underline underline-offset-4">
                  Agregar salidas
                </Link>
              </Empty>
            ) : (
              <>
                <Field label="Salida">
                  <select name="departureId" required className="field">
                    {open.map(({ departure, spotsLeft }) => (
                      <option key={departure.id} value={departure.id} disabled={spotsLeft <= 0}>
                        {shortDate(departure.startDate)} → {shortDate(departure.endDate)} · {money(departure.pricePerPerson)} p/p ·{" "}
                        {spotsLeft > 0 ? `${spotsLeft} lugares` : "agotada"}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="mt-4 max-w-40">
                  <Field label="Viajeros">
                    <input type="number" name="guests" min={1} max={tour.maxGuests} required defaultValue={2} className="field" />
                  </Field>
                </div>
                <AddonChoices addons={addons} />
              </>
            )}
          </Section>
          {open.length > 0 && <GuestAndPayment settings={settings} />}
        </form>
      )}
    </>
  );
}

const UNITS: Record<Addon["unit"], string> = {
  person: "por persona",
  booking: "por reserva",
  night: "por noche",
  person_night: "por persona, por noche",
};

function AddonChoices({ addons }: { addons: Addon[] }) {
  if (addons.length === 0) return null;
  return (
    <div className="mt-5 border-t border-line pt-4">
      <p className="label">Extras</p>
      <div className="flex flex-col gap-2">
        {addons.map((addon) => (
          <Checkbox key={addon.id} name="addons" value={addon.id} label={`${tr(addon.name, "es")} · ${money(addon.price)} ${UNITS[addon.unit]}`} />
        ))}
      </div>
    </div>
  );
}

function GuestAndPayment({ settings }: { settings: Settings }) {
  const percent = Math.round(settings.policies.depositRate * 100);
  return (
    <>
      <Section title="3. Huésped">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nombre">
            <input name="firstName" required className="field" autoComplete="off" />
          </Field>
          <Field label="Apellido">
            <input name="lastName" className="field" autoComplete="off" />
          </Field>
          <Field label="Correo" hint="Opcional. Sin correo no se envían confirmaciones ni recordatorios.">
            <input name="email" type="email" className="field" autoComplete="off" />
          </Field>
          <Field label="Teléfono / WhatsApp">
            <input name="phone" type="tel" className="field" autoComplete="off" />
          </Field>
          <Field label="Idioma de los correos">
            <select name="locale" defaultValue="es" className="field">
              <option value="es">Español</option>
              <option value="en">English</option>
              <option value="fr">Français</option>
            </select>
          </Field>
          <Field label="Notas del huésped (las ve el huésped)">
            <input name="notes" className="field" />
          </Field>
          <Field label="Notas internas" className="sm:col-span-2">
            <textarea name="internalNotes" rows={2} className="field" />
          </Field>
        </div>
      </Section>

      <Section title="4. Precio y pago">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={settings.policies.pricesIncludeTax ? "Precio total acordado (MXN)" : "Precio total acordado antes de IVA (MXN)"}
            hint="Opcional. Déjalo vacío para usar el precio de lista (cabañas + extras)."
          >
            <input name="agreedTotal" inputMode="numeric" className="field" />
          </Field>
          <Field label="Plan de pago">
            <select name="paymentPlan" defaultValue="deposit" className="field">
              <option value="deposit">Anticipo del {percent}% y saldo después</option>
              <option value="full">Pago total</option>
            </select>
          </Field>
          <Field label="Estado inicial" hint={`«Pendiente de pago» aparta las fechas ${settings.policies.transferHoldHours} h.`}>
            <select name="status" defaultValue="pending_payment" className="field">
              <option value="pending_payment">Pendiente de pago</option>
              <option value="confirmed">Confirmada</option>
            </select>
          </Field>
          <div />
          <Field label="Pago recibido ahora (MXN)" hint="Opcional. Si registras un pago, la reserva queda confirmada.">
            <input name="payAmount" inputMode="numeric" className="field" />
          </Field>
          <Field label="Forma de pago">
            <select name="payProvider" defaultValue="transfer" className="field">
              <option value="transfer">Transferencia</option>
              <option value="cash">Efectivo</option>
              <option value="other">Otro</option>
            </select>
          </Field>
          <Field label="Referencia del pago" className="sm:col-span-2">
            <input name="payReference" className="field" />
          </Field>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-line pt-4">
          <Checkbox name="notify" label="Enviar correo al huésped" defaultChecked />
          <SubmitButton className="btn btn-primary">Crear reserva</SubmitButton>
        </div>
      </Section>
    </>
  );
}
