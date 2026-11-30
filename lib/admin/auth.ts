import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { db, unwrap } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createAuthClient } from "@/lib/supabase/server";
import { adminPath } from "@/lib/admin/paths";

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "reception";
}

/**
 * The signed-in back-office user, or null. Verifies the session with Supabase
 * Auth and then that the account is listed in `admins`: a valid login alone is
 * not enough to get in.
 */
export const getAdmin = cache(async (): Promise<AdminUser | null> => {
  if (!isSupabaseConfigured()) return null;
  // Session checks compare token expiry with the clock: always a request-time read.
  await connection();
  const auth = await createAuthClient();
  const { data, error } = await auth.auth.getUser();
  if (error || !data.user) return null;

  const row = unwrap<{ email: string; name: string; role: string } | null>(
    await db().from("admins").select("email, name, role").eq("user_id", data.user.id).maybeSingle(),
    "admin lookup",
  );
  if (!row) return null;
  return { id: data.user.id, email: row.email, name: row.name, role: row.role === "reception" ? "reception" : "admin" };
});

/**
 * For pages and Server Actions open to the whole team: the current staff
 * member, or a redirect to the login page. Reception can see bookings and the
 * calendar and create bookings; everything else needs `requireAdmin`.
 */
export async function requireStaff(): Promise<AdminUser> {
  const staff = await getAdmin();
  if (!staff) redirect(adminPath("/login"));
  return staff;
}

/** For pages and Server Actions that only administrators may use. Reception is sent back to the bookings. */
export async function requireAdmin(): Promise<AdminUser> {
  const staff = await requireStaff();
  if (staff.role !== "admin") redirect(adminPath("/reservas"));
  return staff;
}
