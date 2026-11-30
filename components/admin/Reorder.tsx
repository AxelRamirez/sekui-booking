import { moveItem } from "@/app/admin/actions/catalog";

/**
 * Position of a row in its list with buttons to move it one place up or down.
 * The order here is the order on the public site.
 */
export function Reorder({ table, id, position, total }: { table: "tours" | "cabins" | "addons" | "reviews" | "faqs"; id: string; position: number; total: number }) {
  const arrow = "flex size-7 items-center justify-center rounded-lg border border-line text-xs hover:border-fg disabled:cursor-not-allowed disabled:opacity-30";
  return (
    <form action={moveItem} className="flex items-center gap-1.5">
      <input type="hidden" name="table" value={table} />
      <input type="hidden" name="id" value={id} />
      <span className="w-6 text-center text-sm font-semibold tabular-nums" title={`Posición ${position} de ${total}`}>
        {position}
      </span>
      <button type="submit" name="direction" value="up" disabled={position === 1} className={arrow} aria-label="Subir un lugar" title="Subir un lugar">
        ▲
      </button>
      <button type="submit" name="direction" value="down" disabled={position === total} className={arrow} aria-label="Bajar un lugar" title="Bajar un lugar">
        ▼
      </button>
    </form>
  );
}
