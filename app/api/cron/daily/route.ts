import { timingSafeEqual } from "node:crypto";
import { runDailyJobs } from "@/lib/booking/reminders";
import { siteUrl } from "@/lib/email/send";

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Daily housekeeping: expires unpaid holds and sends arrival reminders.
 * Vercel Cron calls it with `Authorization: Bearer $CRON_SECRET` (see vercel.json).
 */
export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  return Response.json(await runDailyJobs(siteUrl()));
}
