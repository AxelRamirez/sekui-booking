"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminPath } from "@/lib/admin/paths";

const LINKS = [
  { href: adminPath(), label: "Resumen" },
  { href: adminPath("/reservas"), label: "Reservas" },
  { href: adminPath("/calendario"), label: "Calendario" },
  { href: adminPath("/tours"), label: "Tours y salidas" },
  { href: adminPath("/cabanas"), label: "Cabañas" },
  { href: adminPath("/temporadas"), label: "Temporadas" },
  { href: adminPath("/extras"), label: "Extras y actividades" },
  { href: adminPath("/medios"), label: "Fotos y videos" },
  { href: adminPath("/contenido"), label: "Contenido del sitio" },
  { href: adminPath("/mensajes"), label: "Mensajes" },
  { href: adminPath("/correos"), label: "Correos" },
  { href: adminPath("/ajustes"), label: "Ajustes" },
];

/** The links; `pathname` is null while the current URL is not known yet (static shell). */
export function AdminNavLinks({ pathname }: { pathname: string | null }) {
  // The home link only matches itself; the others also match their sub-pages.
  const isActive = (href: string) => pathname !== null && (href === adminPath() ? pathname === href : pathname.startsWith(href));

  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 text-sm lg:flex-col lg:overflow-visible lg:pb-5">
      {LINKS.map((link) => (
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

/** Reads the URL, so it must render inside `<Suspense>` (with `AdminNavLinks` as fallback). */
export function AdminNav() {
  return <AdminNavLinks pathname={usePathname()} />;
}
