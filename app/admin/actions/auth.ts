"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/app/actions/form-state";
import { db, unwrap } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createAuthClient } from "@/lib/supabase/server";
import { adminPath } from "@/lib/admin/paths";

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!isSupabaseConfigured()) return { status: "error", message: "Supabase no está configurado en .env.local." };

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const auth = await createAuthClient();
  const { data, error } = await auth.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { status: "error", message: "Correo o contraseña incorrectos." };

  const staff = unwrap<{ role: string } | null>(await db().from("admins").select("role").eq("user_id", data.user.id).maybeSingle(), "admin lookup");
  if (!staff) {
    await auth.auth.signOut();
    return { status: "error", message: "Esta cuenta no tiene acceso al panel." };
  }
  // Reception starts on the bookings; the dashboard is for administrators.
  redirect(staff.role === "admin" ? adminPath() : adminPath("/reservas"));
}

export async function signOut(): Promise<void> {
  const auth = await createAuthClient();
  await auth.auth.signOut();
  redirect(adminPath("/login"));
}
