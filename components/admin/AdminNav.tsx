"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminPath } from "@/lib/admin/paths";

export type StaffRole = "admin" | "reception";

/** `reception: true` marks the pages reception can open; the rest are for administrators. */
const LINKS = [
  { href: adminPath(), label: "Resumen", reception: false },
  { href: adminPath("/reservas"), label: "Reservas", reception: true },
  { href: adminPath("/calendario"), label: "Calendario", reception: true },
  { href: adminPath("/tours"), label: "Tours y salidas", reception: false },
  { href: adminPath("/cabanas"), label: "Cabañas", reception: false },
  { href: adminPath("/temporadas"), label: "Temporadas", reception: false },
  { href: adminPath("/extras"), label: "Extras y actividades", reception: false },
  { href: adminPath("/medios"), label: "Fotos y videos", reception: false },
  { href: adminPath("/contenido"), label: "Contenido del sitio", reception: false },
  { href: adminPath("/mensajes"), label: "Mensajes", reception: false },
  { href: adminPath("/correos"), label: "Correos", reception: false },
  { href: adminPath("/ajustes"), label: "Ajustes", reception: false },
];

/** The links a role can use; `pathname` is null while the current URL is not known yet (static shell). */
export function AdminNavLinks({ pathname, role }: { pathname: string | null; role: StaffRole }) {
  // The home link only matches itself; the others also match their sub-pages.
  const isActive = (href: string) => pathname !== null && (href === adminPath() ? pathname === href : pathname.startsWith(href));

  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 text-sm lg:flex-col lg:overflow-visible lg:pb-5">
      {LINKS.filter((link) => role === "admin" || link.reception).map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={isActive(link.href) ? "page" : undefined}
          className={`shrink-0 rounded-xl px-3 py-2 whitespace-nowrap transition ${
            isActive(link.href) ? "bg-accent font-semibold text-accent-fg" : "text-fg/80 hover:bg-sunken"
          }`}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

/** Reads the URL, so it must render inside `<Suspense>`. */
export function AdminNav({ role }: { role: StaffRole }) {
  return <AdminNavLinks pathname={usePathname()} role={role} />;
}
