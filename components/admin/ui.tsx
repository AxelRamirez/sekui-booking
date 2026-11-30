import type { BookingStatus } from "@/lib/booking/types";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import type { LocalizedList, LocalizedText } from "@/lib/i18n/localized";

/* Building blocks shared by the back-office pages (Spanish only). */

export const money = (amount: number) => formatMoney(amount, "es");
export const shortDate = (value: string) => formatDate(value, "es", { day: "numeric", month: "short", year: "numeric" });
export const dayMonth = (value: string) => formatDate(value, "es", { weekday: "short", day: "numeric", month: "short" });
export const dateTime = (value: string) => formatDate(value, "es", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const th = "px-3 py-2 text-left text-xs font-semibold tracking-wide text-muted uppercase whitespace-nowrap";
export const td = "px-3 py-2.5 align-top";

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="heading text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Section({ title, hint, children, id }: { title: string; hint?: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="card scroll-mt-6 p-5">
      <h2 className="heading text-xl">{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-busy>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-card bg-sunken" />
      ))}
    </div>
  );
}

const STATUS: Record<BookingStatus, { label: string; tone: string }> = {
  requested: { label: "Solicitud", tone: "text-warning border-warning/40 bg-warning/10" },
  pending_payment: { label: "Pago pendiente", tone: "text-warning border-warning/40 bg-warning/10" },
  confirmed: { label: "Confirmada", tone: "text-success border-success/40 bg-success/10" },
  cancelled: { label: "Cancelada", tone: "text-danger border-danger/40 bg-danger/10" },
  expired: { label: "Vencida", tone: "text-muted border-line bg-sunken" },
  declined: { label: "Rechazada", tone: "text-danger border-danger/40 bg-danger/10" },
};

export const statusLabel = (status: BookingStatus) => STATUS[status].label;

export function StatusBadge({ status }: { status: BookingStatus }) {
  return (
    <span className={`inline-flex items-center rounded-control border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${STATUS[status].tone}`}>
      {STATUS[status].label}
    </span>
  );
}

export function Pill({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "success" | "warning" | "danger" }) {
  const tones = {
    muted: "text-muted border-line bg-sunken",
    success: "text-success border-success/40 bg-success/10",
    warning: "text-warning border-warning/40 bg-warning/10",
    danger: "text-danger border-danger/40 bg-danger/10",
  };
  return <span className={`inline-flex items-center rounded-control border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}

const NOTICES: Record<string, string> = {
  saved: "Cambios guardados.",
  created: "Creado correctamente.",
  deleted: "Eliminado.",
  approved: "Solicitud aprobada. Se enviaron al huésped los datos de pago.",
  declined: "Solicitud rechazada. Se avisó al huésped.",
  confirmed: "Reserva confirmada.",
  paid: "Pago registrado.",
  cancelled: "Reserva cancelada.",
  extended: "Plazo de pago extendido.",
  changed: "Reserva actualizada.",
  sent: "Correo enviado.",
  reminders: "Recordatorios procesados.",
  generated: "Salidas generadas.",
};

const ERRORS: Record<string, string> = {
  invalid: "Revisa los datos del formulario.",
  not_allowed: "Esa acción no aplica para el estado actual.",
  unavailable: "No hay disponibilidad para esas fechas o lugares.",
  not_found: "No se encontró el registro.",
  in_use: "No se puede eliminar porque tiene reservas asociadas.",
  conflict: "Pago registrado, pero el espacio ya se había vendido a alguien más: revisa la sobreventa.",
  failed: "Algo salió mal. Inténtalo de nuevo.",
  min_nights: "La estancia no cumple el mínimo de noches de la temporada.",
  not_enough_spots: "No hay suficientes lugares en esa salida.",
  no_lodging: "No hay cabañas libres suficientes para alojar al grupo en esas fechas.",
  invalid_dates: "Las fechas no son válidas.",
  too_many_guests: "Las cabañas elegidas no alcanzan para tantas personas.",
  plan_unavailable: "Ese plan de pago no está disponible.",
};

/** Result banner after a form submit (`?ok=saved` / `?error=invalid`). */
export function Flash({ query }: { query: Record<string, string | string[] | undefined> }) {
  const ok = typeof query.ok === "string" ? query.ok : null;
  const error = typeof query.error === "string" ? query.error : null;
  if (!ok && !error) return null;
  const detail = typeof query.detail === "string" ? ` ${query.detail}` : "";
  return error ? (
    <p role="alert" className="mb-5 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
      {(ERRORS[error] ?? ERRORS.failed) + detail}
    </p>
  ) : (
    <p role="status" className="mb-5 rounded-card border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">
      {(NOTICES[ok!] ?? NOTICES.saved) + detail}
    </p>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

/**
 * Text in the three site languages. Spanish is the source; English and French
 * are optional and fall back to Spanish on the site when left empty.
 */
export function LocalizedField({
  label,
  name,
  value,
  multiline = false,
  rows = 3,
  required = false,
  hint,
}: {
  label: string;
  name: string;
  value?: LocalizedText | LocalizedList | null;
  multiline?: boolean;
  rows?: number;
  required?: boolean;
  hint?: string;
}) {
  const textOf = (locale: "es" | "en" | "fr") => {
    const current = value?.[locale];
    return Array.isArray(current) ? current.join("\n") : (current ?? "");
  };
  const input = (locale: "es" | "en" | "fr", isRequired: boolean) =>
    multiline ? (
      <textarea name={`${name}.${locale}`} defaultValue={textOf(locale)} rows={rows} required={isRequired} className="field" />
    ) : (
      <input name={`${name}.${locale}`} defaultValue={textOf(locale)} required={isRequired} className="field" />
    );

  return (
    <div>
      <label className="block">
        <span className="label">{label} · ES</span>
        {input("es", required)}
      </label>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      <details className="mt-1.5">
        <summary className="cursor-pointer text-xs text-muted select-none">Traducciones (EN / FR)</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="label">English</span>
            {input("en", false)}
          </label>
          <label className="block">
            <span className="label">Français</span>
            {input("fr", false)}
          </label>
        </div>
      </details>
    </div>
  );
}

export function Checkbox({ name, label, defaultChecked, value }: { name: string; label: string; defaultChecked?: boolean; value?: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="size-4 accent-[var(--accent)]" />
      {label}
    </label>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-card border border-dashed border-line p-6 text-center text-sm text-muted">{children}</p>;
}
