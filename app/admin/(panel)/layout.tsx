import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/admin/actions/auth";
import { AdminNav, AdminNavLinks } from "@/components/admin/AdminNav";
import { getAdmin } from "@/lib/admin/auth";
import { adminPath, siteHref } from "@/lib/admin/paths";

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="border-b border-line bg-surface lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-4 px-4 py-4 lg:px-5">
          <Link href={adminPath()} className="font-display text-xl font-semibold tracking-tight">
            sekui <span className="text-sm font-normal text-muted">panel</span>
          </Link>
          <div className="flex items-center gap-4 text-xs text-muted lg:hidden">
            <a href={siteHref("/es")} target="_blank" rel="noreferrer" className="underline underline-offset-4">
              Ver sitio ↗
            </a>
            <form action={signOut}>
              <button type="submit" className="underline underline-offset-4">
                Salir
              </button>
            </form>
          </div>
        </div>
        <Suspense fallback={<AdminNavLinks pathname={null} />}>
          <AdminNav />
        </Suspense>
        <div className="hidden flex-col gap-2 border-t border-line p-5 text-xs lg:flex">
          <Suspense fallback={<span className="text-muted">…</span>}>
            <CurrentUser />
          </Suspense>
          <a href={siteHref("/es")} target="_blank" rel="noreferrer" className="text-muted underline underline-offset-4">
            Ver sitio público ↗
          </a>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
    </div>
  );
}

async function CurrentUser() {
  const admin = await getAdmin();
  if (!admin) return null;
  return (
    <form action={signOut} className="flex flex-col gap-1">
      <span className="truncate font-semibold">{admin.name || admin.email}</span>
      <span className="truncate text-muted">{admin.email}</span>
      <button type="submit" className="mt-1 w-fit text-muted underline underline-offset-4">
        Cerrar sesión
      </button>
    </form>
  );
}
