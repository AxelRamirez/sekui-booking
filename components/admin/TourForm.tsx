import { saveTour } from "@/app/admin/actions/catalog";
import { SubmitButton } from "@/components/admin/buttons";
import { ItineraryEditor } from "@/components/admin/ItineraryEditor";
import { GalleryField, MediaField, MediaLibrary } from "@/components/admin/media";
import { Checkbox, Field, LocalizedField, Section } from "@/components/admin/ui";
import { TOUR_CATEGORIES, TOUR_DIFFICULTIES, type MediaItem, type Tour } from "@/lib/catalog/types";
import { locations } from "@/lib/content/locations";
import { monthName } from "@/lib/i18n/format";

const CATEGORY_LABELS: Record<string, string> = { sea: "Mar", wildlife: "Fauna", land: "Desierto", wellness: "Bienestar", family: "Familia" };
const DIFFICULTY_LABELS: Record<string, string> = { easy: "Fácil", moderate: "Moderado", active: "Activo" };
const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

export function TourForm({ tour, library }: { tour: Tour | null; library: MediaItem[] }) {
  return (
    <MediaLibrary items={library}>
      <form action={saveTour} className="flex flex-col gap-6">
        <input type="hidden" name="id" value={tour?.id ?? ""} />

        <Section title="Información general">
          <div className="grid gap-4">
            <LocalizedField label="Nombre" name="name" value={tour?.name} required />
            <LocalizedField label="Resumen (una frase)" name="summary" value={tour?.summary} multiline rows={2} />
            <LocalizedField label="Descripción" name="description" value={tour?.description} multiline rows={5} hint="Un párrafo por línea." />
            <LocalizedField label="Lo más destacado" name="highlights" value={tour?.highlights} multiline rows={4} hint="Un punto por línea." />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Estado">
                <select name="status" defaultValue={tour?.status ?? "draft"} className="field">
                  <option value="draft">Borrador (oculto)</option>
                  <option value="published">Publicado</option>
                  <option value="archived">Archivado (oculto)</option>
                </select>
              </Field>
              <Field label="Categoría">
                <select name="category" defaultValue={tour?.category ?? "sea"} className="field">
                  {TOUR_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {CATEGORY_LABELS[category]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Nivel">
                <select name="difficulty" defaultValue={tour?.difficulty ?? "easy"} className="field">
                  {TOUR_DIFFICULTIES.map((difficulty) => (
                    <option key={difficulty} value={difficulty}>
                      {DIFFICULTY_LABELS[difficulty]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ubicación">
                <select name="location" defaultValue={tour?.location ?? "agua-verde"} className="field">
                  {locations.map((location) => (
                    <option key={location.slug} value={location.slug}>
                      {location.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Dirección web (slug)" hint="Se genera del nombre si lo dejas vacío.">
                <input name="slug" defaultValue={tour?.slug ?? ""} className="field" />
              </Field>
              <Field label="Orden en el sitio">
                <input name="sortOrder" type="number" defaultValue={tour?.sortOrder ?? 0} className="field" />
              </Field>
            </div>
          </div>
        </Section>

        <Section title="Duración, grupo y precio">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Días">
              <input name="days" type="number" min={1} required defaultValue={tour?.days ?? 3} className="field" />
            </Field>
            <Field label="Noches">
              <input name="nights" type="number" min={0} required defaultValue={tour?.nights ?? 2} className="field" />
            </Field>
            <Field label="Edad mínima">
              <input name="minAge" type="number" min={0} defaultValue={tour?.minAge ?? 0} className="field" />
            </Field>
            <Field label="Precio base por persona (MXN)" hint="Se usa al crear salidas nuevas.">
              <input name="basePrice" inputMode="numeric" required defaultValue={tour?.basePrice ?? ""} className="field" />
            </Field>
            <Field label="Lugares por salida">
              <input name="maxGuests" type="number" min={1} required defaultValue={tour?.maxGuests ?? 10} className="field" />
            </Field>
          </div>
        </Section>

        <Section title="Calendario del tour" hint="Meses y días de la semana en que sale. Se usa para generar las salidas.">
          <p className="label">Meses con salidas</p>
          <div className="mb-5 flex flex-wrap gap-x-5 gap-y-2">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (
              <Checkbox key={month} name="seasonMonths" value={String(month)} label={monthName(month, "es", "short")} defaultChecked={tour ? tour.seasonMonths.includes(month) : true} />
            ))}
          </div>
          <p className="label">Días de salida</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {WEEKDAYS.map((label, day) => (
              <Checkbox key={day} name="departureWeekdays" value={String(day)} label={label} defaultChecked={tour?.departureWeekdays.includes(day) ?? false} />
            ))}
          </div>
        </Section>

        <Section title="Itinerario" hint="El día 1 (llegada) y el último día (regreso) son iguales en todos los tours y se agregan solos.">
          <ItineraryEditor defaultValue={tour?.activityDays ?? []} />
        </Section>

        <Section title="Fotos">
          <div className="grid gap-6">
            <MediaField name="image" label="Foto principal" defaultValue={tour?.image ?? ""} />
            <GalleryField name="gallery" label="Galería (se muestran las primeras 4)" defaultValue={tour?.gallery ?? []} />
          </div>
        </Section>

        <div>
          <SubmitButton className="btn btn-primary">{tour ? "Guardar tour" : "Crear tour"}</SubmitButton>
        </div>
      </form>
    </MediaLibrary>
  );
}
