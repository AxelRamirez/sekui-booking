import Link from "next/link";
import { adminPath } from "@/lib/admin/paths";

export default function AdminNotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="heading text-6xl text-accent">404</p>
      <h1 className="heading text-2xl">Esta página no existe en el panel</h1>
      <Link href={adminPath()} className="btn btn-primary mt-2">
        Ir al resumen
      </Link>
    </div>
  );
}
