import type { Metadata } from "next";
import { LoginForm } from "@/components/admin/LoginForm";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default function LoginPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <p className="mb-8 text-center font-display text-3xl font-semibold tracking-tight">
          sekui <span className="text-base font-normal text-muted">panel</span>
        </p>
        {isSupabaseConfigured() ? (
          <LoginForm />
        ) : (
          <p className="card p-6 text-sm">
            Falta conectar Supabase: llena <code>NEXT_PUBLIC_SUPABASE_URL</code>, <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> y{" "}
            <code>SUPABASE_SECRET_KEY</code> en <code>.env.local</code> y reinicia el servidor.
          </p>
        )}
      </div>
    </div>
  );
}
