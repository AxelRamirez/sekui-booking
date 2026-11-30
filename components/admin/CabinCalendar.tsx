"use client";

import Link from "next/link";
import { useState } from "react";
import { setCabinDays } from "@/app/admin/actions/inventory";
import { SubmitButton } from "@/components/admin/buttons";
import { adminPath } from "@/lib/admin/paths";
import { addDays } from "@/lib/booking/dates";

export interface CalendarDay {
  date: string;
  /** One-letter weekday. */
  letter: string;
  number: number;
  weekend: boolean;
  today: boolean;
  past: boolean;
  /** Long label for summaries, e.g. "vie 4 dic". */
  label: string;
}

export type CalendarCell =
  | { kind: "booking"; href: string; label: string; title: string; confirmed: boolean }
  | { kind: "blocked"; note: string }
  | { kind: "free"; price: string; special: boolean };

export interface CalendarRow {
  id: string;
  name: string;
  detail: string;
  cells: CalendarCell[];
}

interface Selection {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  /** One corner chosen; the next click sets the opposite corner. */
  open: boolean;
}

/**
 * Cabins × nights grid. Click a night (then another to mark a range, across
 * cabins too) or a day header for every cabin, and act on the selection:
 * block, release, set a special price or start a booking.
 */
export function CabinCalendar({
  start,
  days,
  months,
  rows,
  canEdit,
}: {
  start: string;
  days: CalendarDay[];
  months: { label: string; span: number }[];
  rows: CalendarRow[];
  /** Administrators block nights and set prices; reception only starts bookings. */
  canEdit: boolean;
}) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const lastRow = rows.length - 1;

  function pick(row: number | "all", col: number) {
    if (days[col].past) return;
    setSelection((current) => {
      if (current?.open) {
        return row === "all" ? { ...current, r1: 0, r2: lastRow, c2: col, open: false } : { ...current, r2: row, c2: col, open: false };
      }
      return row === "all" ? { r1: 0, r2: lastRow, c1: col, c2: col, open: true } : { r1: row, r2: row, c1: col, c2: col, open: true };
    });
  }

  const range = selection && {
    rows: [Math.min(selection.r1, selection.r2), Math.max(selection.r1, selection.r2)],
    cols: [Math.min(selection.c1, selection.c2), Math.max(selection.c1, selection.c2)],
  };
  const isSelected = (row: number, col: number) => !!range && row >= range.rows[0] && row <= range.rows[1] && col >= range.cols[0] && col <= range.cols[1];
  const chosenRows = range ? rows.slice(range.rows[0], range.rows[1] + 1) : [];
  const from = range ? days[range.cols[0]] : null;
  const to = range ? days[range.cols[1]] : null;
  const nights = range ? range.cols[1] - range.cols[0] + 1 : 0;
  const cell = "h-12 border-b border-l border-line p-0 text-center align-middle";

  return (
    <div className="flex flex-col gap-4">
      <div className="card overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-xs select-none">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-36 border-b border-line bg-surface" />
              {months.map((month) => (
                <th key={month.label} colSpan={month.span} className="border-b border-l border-line px-2 py-1.5 text-left text-sm font-semibold first-letter:uppercase">
                  {month.label}
                </th>
              ))}
            </tr>
            <tr>
              <th className="sticky left-0 z-10 min-w-36 border-b border-line bg-surface px-3 py-2 text-left font-semibold">Cabaña</th>
              {days.map((day, col) => (
                <th key={day.date} className={`min-w-10 border-b border-l border-line p-0 font-normal ${day.weekend ? "bg-sunken" : ""}`}>
                  <button
                    type="button"
                    disabled={day.past}
                    onClick={() => pick("all", col)}
                    title={day.past ? undefined : "Seleccionar esta noche en todas las cabañas"}
                    className={`flex w-full flex-col items-center px-1 py-1.5 ${day.past ? "" : "hover:bg-accent/15"} ${day.today ? "text-accent" : "text-muted"}`}
                  >
                    <span className="text-[10px]">{day.letter}</span>
                    <span className={`text-sm ${day.today ? "font-bold" : day.past ? "" : "font-semibold text-fg"}`}>{day.number}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={row.id}>
                <th className="sticky left-0 z-10 border-b border-line bg-surface px-3 py-2 text-left font-semibold">
                  {row.name}
                  <span className="block font-normal text-muted">{row.detail}</span>
                </th>
                {row.cells.map((item, col) => {
                  const day = days[col];
                  const selected = isSelected(rowIndex, col);
                  const ring = selected ? "outline-2 -outline-offset-2 outline-accent" : "";
                  if (item.kind === "booking") {
                    return (
                      <td key={day.date} className={`${cell} ${ring} ${day.past ? "opacity-60" : ""}`}>
                        <Link
                          href={item.href}
                          title={item.title}
                          className={`flex h-full items-center justify-center overflow-hidden px-0.5 font-semibold ${item.confirmed ? "bg-success/25 text-success" : "bg-warning/25 text-warning"}`}
                        >
                          {item.label}
                        </Link>
                      </td>
                    );
                  }
                  const tone =
                    item.kind === "blocked"
                      ? "bg-fg/10 text-muted"
                      : day.past
                        ? "bg-sunken/60 text-muted/50"
                        : item.special
                          ? "font-semibold text-highlight"
                          : "text-muted";
                  return (
                    <td key={day.date} className={`${cell} ${ring} ${tone} ${selected ? "bg-accent/15" : ""}`}>
                      <button
                        type="button"
                        disabled={day.past}
                        onClick={() => pick(rowIndex, col)}
                        title={item.kind === "blocked" ? item.note || "Bloqueada" : undefined}
                        className={`size-full ${day.past ? "" : "cursor-pointer hover:bg-accent/15"}`}
                      >
                        {item.kind === "blocked" ? "✕" : day.past ? "" : item.price}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-success/40" /> Confirmada
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-warning/40" /> Solicitud o pago pendiente
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-fg/15" /> ✕ Bloqueada
        </li>
        <li>Número = tarifa de la noche (k = miles)</li>
        <li className="text-highlight">Naranja = precio especial</li>
      </ul>

      {!range || !from || !to ? (
        <p className="rounded-card border border-dashed border-line p-5 text-sm text-muted">
          <span className="font-semibold text-fg">Haz clic en una noche</span> {canEdit ? "para bloquearla, ponerle un precio especial o crear una reserva" : "para crear una reserva"}.
          Para un rango, haz clic en la primera noche y luego en la última (puede abarcar varias cabañas). El número del día en el encabezado selecciona esa noche en todas
          las cabañas.
        </p>
      ) : (
        <form action={setCabinDays} className="card flex flex-col gap-4 border-accent p-5">
          <input type="hidden" name="start" value={start} />
          <input type="hidden" name="from" value={from.date} />
          <input type="hidden" name="to" value={to.date} />
          {chosenRows.map((row) => (
            <input key={row.id} type="hidden" name="cabins" value={row.id} />
          ))}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold">
                {nights === 1 ? `Noche del ${from.label}` : `${nights} noches: ${from.label} → ${to.label}`}
                {selection?.open && <span className="ml-2 text-sm font-normal text-muted">(haz clic en otra noche para extender el rango)</span>}
              </p>
              <p className="text-sm text-muted">{chosenRows.map((row) => row.name).join(", ")}</p>
            </div>
            <button type="button" onClick={() => setSelection(null)} className="text-sm text-muted underline underline-offset-4">
              Quitar selección
            </button>
          </div>

          <div className={`grid gap-4 ${canEdit ? "lg:grid-cols-3" : ""}`}>
            {canEdit && (
              <>
                <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
                  <p className="text-sm font-semibold">Bloquear</p>
                  <p className="text-xs text-muted">No se podrán reservar en el sitio (mantenimiento, uso propio…).</p>
                  <input name="note" placeholder="Motivo (opcional)" className="field" />
                  <div className="mt-auto flex flex-wrap gap-2 pt-1">
                    <SubmitButton name="mode" value="block">
                      Bloquear
                    </SubmitButton>
                    <SubmitButton name="mode" value="unblock" className="btn btn-outline btn-sm border-line">
                      Liberar
                    </SubmitButton>
                  </div>
                </div>
                <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
                  <p className="text-sm font-semibold">Precio especial</p>
                  <p className="text-xs text-muted">Por noche y por cabaña. Sustituye la tarifa del día y la de temporada.</p>
                  <input name="price" inputMode="numeric" placeholder="Precio por noche (MXN)" className="field" />
                  <div className="mt-auto flex flex-wrap gap-2 pt-1">
                    <SubmitButton name="mode" value="price">
                      Aplicar precio
                    </SubmitButton>
                    <SubmitButton name="mode" value="clear_price" className="btn btn-outline btn-sm border-line">
                      Quitar precio especial
                    </SubmitButton>
                  </div>
                </div>
              </>
            )}
            <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
              <p className="text-sm font-semibold">Reservar</p>
              <p className="text-xs text-muted">
                Crea una reserva manual con llegada el {from.label} y salida el día siguiente a la última noche.
              </p>
              <div className="mt-auto pt-1">
                <Link href={adminPath(`/reservas/nueva?kind=stay&in=${from.date}&out=${addDays(to.date, 1)}`)} className="btn btn-outline btn-sm border-line">
                  Nueva reserva →
                </Link>
              </div>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
