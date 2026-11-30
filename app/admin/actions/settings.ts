"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { bool, decimal, int, lines, localizedList, str } from "@/lib/admin/forms";
import { runDailyJobs } from "@/lib/booking/reminders";
import { CATALOG_TAG, getSettings } from "@/lib/catalog/queries";
import { requestOrigin } from "@/lib/request-origin";
import { SITE_IMAGE_SLOTS, type Settings, type SettingsKey, type SiteImageKey } from "@/lib/settings/types";
import { db, unwrap } from "@/lib/supabase/admin";
import { createAuthClient } from "@/lib/supabase/server";
import { adminPath } from "@/lib/admin/paths";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const time = (value: string, fallback: string) => (/^\d{2}:\d{2}$/.test(value) ? value : fallback);

/** Reads one settings section from its form. Unknown sections return null. */
function readSection(section: string, formData: FormData, current: Settings): Partial<Settings> | null {
  switch (section) {
    case "brand":
      return {
        brand: {
          name: str(formData, "name", 60) || current.brand.name,
          fullName: str(formData, "fullName", 80) || current.brand.fullName,
          legalName: str(formData, "legalName", 120),
          email: str(formData, "email", 200),
          whatsapp: str(formData, "whatsapp", 40),
          address: str(formData, "address", 200),
          instagram: str(formData, "instagram", 300),
          facebook: str(formData, "facebook", 300),
          tiktok: str(formData, "tiktok", 300),
        },
      };
    case "hero":
      return {
        hero: {
          videoDesktop: str(formData, "videoDesktop", 600),
          videoMobile: str(formData, "videoMobile", 600),
          poster: str(formData, "poster", 600) || current.hero.poster,
        },
      };
    case "images": {
      const images = { ...current.images };
      for (const key of Object.keys(SITE_IMAGE_SLOTS) as SiteImageKey[]) {
        const value = str(formData, key, 600);
        if (value) images[key] = value;
      }
      return { images };
    }
    case "stats":
      return { stats: { rating: str(formData, "rating", 20), travelers: str(formData, "travelers", 20), tours: str(formData, "tours", 20) } };
    case "bank":
      return { bank: { bank: str(formData, "bank", 80), clabe: str(formData, "clabe", 40), account: str(formData, "account", 40), holder: str(formData, "holder", 120) } };
    case "policies": {
      // Empty rows are skipped, so staff can use fewer than three tiers.
      const tiers = [0, 1, 2]
        .filter((index) => str(formData, `tierDays_${index}`) !== "" && str(formData, `tierRate_${index}`) !== "")
        .map((index) => ({ minDays: Math.max(0, int(formData, `tierDays_${index}`)), refundRate: clamp(decimal(formData, `tierRate_${index}`), 0, 100) / 100 }))
        .sort((a, b) => b.minDays - a.minDays);
      return {
        policies: {
          requireApproval: bool(formData, "requireApproval"),
          depositRate: clamp(decimal(formData, "depositPercent", 50), 1, 100) / 100,
          depositMinDays: Math.max(0, int(formData, "depositMinDays")),
          balanceDueDays: Math.max(0, int(formData, "balanceDueDays")),
          tourCutoffDays: Math.max(0, int(formData, "tourCutoffDays")),
          stayCutoffDays: Math.max(0, int(formData, "stayCutoffDays")),
          maxStayNights: clamp(int(formData, "maxStayNights", 30), 1, 365),
          limitedThreshold: Math.max(0, int(formData, "limitedThreshold", 3)),
          cardHoldMinutes: clamp(int(formData, "cardHoldMinutes", 35), 31, 24 * 60),
          transferHoldHours: clamp(int(formData, "transferHoldHours", 48), 1, 24 * 30),
          taxRate: clamp(decimal(formData, "taxPercent", 16), 0, 50) / 100,
          pricesIncludeTax: bool(formData, "pricesIncludeTax"),
          reschedule: {
            maxCount: Math.max(0, int(formData, "rescheduleMax", 2)),
            minDaysBefore: Math.max(0, int(formData, "rescheduleMinDays", 15)),
            freeDaysBefore: Math.max(0, int(formData, "rescheduleFreeDays", 30)),
            fee: Math.max(0, int(formData, "rescheduleFee")),
          },
          cancellationTiers: tiers.length > 0 ? tiers : current.policies.cancellationTiers,
        },
      };
    }
    case "stay":
      return {
        stay: {
          checkInTime: time(str(formData, "checkInTime"), current.stay.checkInTime),
          checkOutTime: time(str(formData, "checkOutTime"), current.stay.checkOutTime),
          securityDeposit: Math.max(0, int(formData, "securityDeposit")),
          rules: localizedList(formData, "rules"),
          amenities: localizedList(formData, "amenities"),
        },
      };
    case "notifications":
      return {
        notifications: {
          adminEmails: lines(str(formData, "adminEmails").replaceAll(",", "\n")).filter((email) => email.includes("@")),
          reminderDays: [...new Set(lines(str(formData, "reminderDays").replaceAll(",", "\n")).map(Number).filter((days) => Number.isInteger(days) && days >= 0 && days <= 60))].sort((a, b) => b - a),
        },
      };
    default:
      return null;
  }
}

export async function saveSettings(formData: FormData): Promise<void> {
  await requireAdmin();
  // Only the two pages that host settings forms are valid return targets.
  const returnTo = str(formData, "returnTo") === adminPath("/contenido") ? adminPath("/contenido") : adminPath("/ajustes");
  const section = str(formData, "section");
  const update = readSection(section, formData, await getSettings());
  if (!update) redirect(`${returnTo}?error=invalid`);

  const rows = (Object.entries(update) as [SettingsKey, unknown][]).map(([key, value]) => ({ key, value, updated_at: new Date().toISOString() }));
  unwrap(await db().from("settings").upsert(rows, { onConflict: "key" }), "save settings");
  updateTag(CATALOG_TAG);
  redirect(`${returnTo}?ok=saved#${section}`);
}

// ─── Staff accounts ─────────────────────────────────────────────────────────

export async function addStaff(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  if (admin.role !== "admin") redirect(adminPath("/ajustes?error=not_allowed#equipo"));
  const email = str(formData, "email", 200).toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email.includes("@") || password.length < 8) {
    redirect(adminPath(`/ajustes?error=invalid&detail=${encodeURIComponent("La contraseña debe tener al menos 8 caracteres.")}#equipo`));
  }

  const { data, error } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) {
    redirect(adminPath(`/ajustes?error=failed&detail=${encodeURIComponent(error?.message ?? "")}#equipo`));
  }
  unwrap(
    await db().from("admins").upsert({ user_id: data.user.id, email, name: str(formData, "name", 120), role: str(formData, "role") === "reception" ? "reception" : "admin" }),
    "add staff",
  );
  redirect(adminPath("/ajustes?ok=created#equipo"));
}

export async function removeStaff(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const userId = str(formData, "userId");
  if (admin.role !== "admin" || userId === admin.id) redirect(adminPath("/ajustes?error=not_allowed#equipo"));
  // Deleting the auth user cascades to the `admins` row.
  const { error } = await db().auth.admin.deleteUser(userId);
  redirect(error ? adminPath("/ajustes?error=failed#equipo") : adminPath("/ajustes?ok=deleted#equipo"));
}

export async function changeMyPassword(formData: FormData): Promise<void> {
  await requireAdmin();
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) redirect(adminPath(`/ajustes?error=invalid&detail=${encodeURIComponent("La contraseña debe tener al menos 8 caracteres.")}#equipo`));
  const auth = await createAuthClient();
  const { error } = await auth.auth.updateUser({ password });
  redirect(error ? adminPath(`/ajustes?error=failed&detail=${encodeURIComponent(error.message)}#equipo`) : adminPath("/ajustes?ok=saved#equipo"));
}

// ─── Messages & jobs ────────────────────────────────────────────────────────

export async function markInquiry(formData: FormData): Promise<void> {
  await requireAdmin();
  unwrap(
    await db().from("inquiries").update({ status: str(formData, "status") === "new" ? "new" : "handled" }).eq("id", str(formData, "id")),
    "mark inquiry",
  );
  redirect(adminPath("/mensajes?ok=saved"));
}

export async function runRemindersNow(): Promise<void> {
  await requireAdmin();
  const result = await runDailyJobs(await requestOrigin());
  const detail = `Recordatorios enviados: ${result.reminders}. Apartados vencidos liberados: ${result.expired}.`;
  redirect(adminPath(`/correos?ok=reminders&detail=${encodeURIComponent(detail)}`));
}
