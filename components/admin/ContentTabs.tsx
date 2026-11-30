import Link from "next/link";
import { adminPath } from "@/lib/admin/paths";

const TABS = [
  { href: adminPath("/contenido"), label: "Portada y fotos" },
  { href: adminPath("/contenido/opiniones"), label: "Opiniones" },
  { href: adminPath("/contenido/preguntas"), label: "Preguntas frecuentes" },
];

export function ContentTabs({ current }: { current: string }) {
  return (
    <nav className="mb-6 flex gap-2 overflow-x-auto text-sm">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={`shrink-0 rounded-control border px-3 py-1.5 whitespace-nowrap ${current === tab.href ? "border-fg bg-fg text-bg" : "border-line hover:border-fg"}`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
