import "server-only";
import { Resend } from "resend";
import { toEmail } from "@/lib/booking/mappers";
import { amountPaid, buildSchedule, nextInstallment } from "@/lib/booking/schedule";
import { daysBetween, todayString } from "@/lib/booking/dates";
import type { BookingBundle, EmailMessage } from "@/lib/booking/types";
import { getSettings } from "@/lib/catalog/queries";
import { intlLocales } from "@/lib/i18n/config";
import { dictionaryFor } from "@/lib/i18n/dictionaries";
import { fill, formatDate, formatMoney, plural } from "@/lib/i18n/format";
import { tr, trList } from "@/lib/i18n/localized";
import { SITE_URL } from "@/lib/admin/paths";
import { formatClock, type Settings } from "@/lib/settings/types";
import { db, unwrap } from "@/lib/supabase/admin";

export type BookingEmailKind =
  | "request_received"
  | "payment_instructions"
  | "confirmed"
  | "payment"
  | "rescheduled"
  | "cancelled"
  | "declined"
  | "reminder";

export function siteUrl(): string {
  return SITE_URL;
}

export function isEmailProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const ACCENT = "#0f6e6e";
const MUTED = "#5b6b70";

function layout(input: { lang: string; brand: string; body: string }): string {
  return `<!doctype html>
<html lang="${input.lang}"><body style="margin:0;background:#f7f3ec;font-family:Helvetica,Arial,sans-serif;color:#1f2a2e">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
      <tr><td style="background:${ACCENT};color:#ffffff;padding:24px 32px;font-weight:bold;font-size:24px;letter-spacing:0.5px">${escapeHtml(input.brand)}</td></tr>
      <tr><td style="padding:32px">${input.body}</td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

const paragraph = (text: string) => `<p style="margin:0 0 16px;line-height:1.5">${escapeHtml(text)}</p>`;

function table(rows: [string, string][]): string {
  return `<table width="100%" cellpadding="8" cellspacing="0" style="border-collapse:collapse;margin:16px 0;font-size:14px">${rows
    .map(
      ([label, value]) =>
        `<tr><td style="border-bottom:1px solid #eee;color:${MUTED}">${escapeHtml(label)}</td><td style="border-bottom:1px solid #eee;text-align:right;font-weight:bold">${escapeHtml(value)}</td></tr>`,
    )
    .join("")}</table>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0"><a href="${href}" style="background:${ACCENT};color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;display:inline-block">${escapeHtml(label)}</a></p>`;
}

interface BookingEmailExtra {
  /** Payment or refund amount the message is about. */
  amount?: number;
  origin?: string;
  /** Guests can also pay online by card. */
  cardAvailable?: boolean;
  /** Outbox kind to record instead of the template name (e.g. "reminder-7" to send each reminder once). */
  tag?: string;
}

function renderBookingEmail(kind: BookingEmailKind, bundle: BookingBundle, settings: Settings, extra: BookingEmailExtra & { origin: string }) {
  const { booking, tour, cabins, payments } = bundle;
  const locale = booking.locale;
  const t = dictionaryFor(locale);
  const e = t.emails;
  const money = (amount: number) => formatMoney(amount, locale);
  const longDate = (date: string) => formatDate(date, locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const clock = (time: string) => formatClock(time, intlLocales[locale]);
  const isStay = booking.kind === "stay";
  const { policies, stay, bank, brand } = settings;

  const paid = amountPaid(payments);
  const balance = Math.max(0, booking.quote.total - paid);
  const schedule = buildSchedule({
    plan: booking.paymentPlan,
    total: booking.quote.total,
    bookedOn: todayString(new Date(booking.createdAt)),
    startDate: booking.startDate,
    policies,
  });
  const due = nextInstallment(schedule, paid)?.outstanding ?? balance;
  const balanceWhen =
    policies.balanceDueDays > 0 ? fill(t.booking.balanceWhen.before, { days: policies.balanceDueDays }) : t.booking.balanceWhen.arrival;
  const stayInfo = fill(e.confirmed.stayInfo, {
    checkIn: clock(stay.checkInTime),
    checkOut: clock(stay.checkOutTime),
    deposit: money(stay.securityDeposit),
  });
  const manageUrl = `${extra.origin}/${locale}/my-trip/${booking.code}?t=${encodeURIComponent(booking.accessToken)}`;

  const rows: [string, string][] = [[e.labels.code, booking.code]];
  if (isStay) {
    rows.push(
      [e.labels.cabins, cabins.map((cabin) => tr(cabin.name, locale)).join(", ")],
      [e.labels.checkIn, `${longDate(booking.startDate)} · ${clock(stay.checkInTime)}`],
      [e.labels.checkOut, `${longDate(booking.endDate)} · ${clock(stay.checkOutTime)}`],
      [e.labels.guests, `${plural(t.common.guests, booking.guests, locale)} · ${plural(t.common.nights, daysBetween(booking.startDate, booking.endDate), locale)}`],
    );
  } else {
    rows.push(
      [e.labels.tour, tr(tour?.name, locale)],
      ...(cabins.length > 0 ? [[e.labels.cabins, cabins.map((cabin) => tr(cabin.name, locale)).join(", ")] as [string, string]] : []),
      [e.labels.departure, longDate(booking.startDate)],
      [e.labels.return, longDate(booking.endDate)],
      [e.labels.guests, plural(t.common.travelers, booking.guests, locale)],
    );
  }
  rows.push([e.labels.total, money(booking.quote.total)]);
  if (paid > 0) rows.push([e.labels.paid, money(paid)], [e.labels.balance, money(balance)]);

  const paragraphs: string[] = [];
  let bankBox = "";
  let rules = "";
  let subject = "";

  switch (kind) {
    case "request_received":
      subject = e.requestReceived.subject;
      paragraphs.push(e.requestReceived.intro);
      break;
    case "payment_instructions": {
      subject = e.paymentInstructions.subject;
      const deadline = booking.holdExpiresAt
        ? formatDate(booking.holdExpiresAt, locale, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })
        : "";
      if (deadline) paragraphs.push(fill(e.paymentInstructions.intro, { deadline }));
      paragraphs.push(fill(e.paymentInstructions.amount, { amount: money(due) }));
      if (bank.clabe || bank.account) {
        paragraphs.push(fill(e.paymentInstructions.transfer, { whatsapp: brand.whatsapp }));
        const bankRows: [string, string][] = [
          [e.labels.bank, bank.bank],
          [e.labels.clabe, bank.clabe],
          [e.labels.account, bank.account],
          [e.labels.holder, bank.holder],
          [e.labels.reference, booking.code],
        ];
        bankBox = `<p style="margin:24px 0 0;font-weight:bold">${escapeHtml(e.labels.bankTitle)}</p>${table(bankRows.filter(([, value]) => value))}`;
      }
      if (extra.cardAvailable) paragraphs.push(e.paymentInstructions.card);
      break;
    }
    case "confirmed":
      subject = e.confirmed.subject;
      paragraphs.push(e.confirmed.intro);
      if (isStay) paragraphs.push(stayInfo);
      if (balance > 0) paragraphs.push(fill(e.confirmed.balance, { amount: money(balance), when: balanceWhen }));
      break;
    case "payment":
      subject = e.payment.subject;
      paragraphs.push(fill(e.payment.intro, { amount: money(extra.amount ?? 0) }));
      if (balance > 0) paragraphs.push(fill(e.confirmed.balance, { amount: money(balance), when: balanceWhen }));
      break;
    case "rescheduled":
      subject = e.rescheduled.subject;
      paragraphs.push(e.rescheduled.intro);
      break;
    case "cancelled":
      subject = e.cancelled.subject;
      paragraphs.push(e.cancelled.intro);
      if (extra.amount) paragraphs.push(fill(e.cancelled.refund, { amount: money(extra.amount) }));
      break;
    case "declined":
      subject = e.declined.subject;
      paragraphs.push(e.declined.intro);
      break;
    case "reminder": {
      subject = e.reminder.subject;
      const days = Math.max(1, daysBetween(todayString(new Date()), booking.startDate));
      paragraphs.push(plural(e.reminder.intro, days, locale));
      if (isStay) paragraphs.push(stayInfo);
      if (balance > 0) paragraphs.push(fill(e.confirmed.balance, { amount: money(balance), when: balanceWhen }));
      paragraphs.push(fill(e.reminder.questions, { whatsapp: brand.whatsapp }));
      const list = isStay ? trList(stay.rules, locale) : [];
      if (list.length > 0) {
        rules = `<p style="margin:24px 0 8px;font-weight:bold">${escapeHtml(e.labels.rules)}</p><ul style="margin:0 0 16px;padding-left:20px;line-height:1.6;font-size:14px">${list
          .map((rule) => `<li>${escapeHtml(rule)}</li>`)
          .join("")}</ul>`;
      }
      break;
    }
  }

  const body = [
    paragraph(fill(e.greeting, { name: booking.leadGuest.firstName })),
    ...paragraphs.map(paragraph),
    table(rows),
    bankBox,
    rules,
    kind === "declined" ? "" : button(manageUrl, e.manage),
    `<p style="margin:0;color:${MUTED};font-size:13px">${escapeHtml(e.footer)}</p>`,
  ].join("");

  return { subject: fill(subject, { code: booking.code }), html: layout({ lang: locale, brand: brand.fullName, body }) };
}

// ─── Delivery ───────────────────────────────────────────────────────────────

let resend: Resend | null = null;

interface OutgoingEmail {
  to: string[];
  subject: string;
  html: string;
  kind: string;
  bookingId?: string | null;
  replyTo?: string;
}

/**
 * Sends through Resend when RESEND_API_KEY is set and always records the
 * message in the outbox (visible in the back office). Never throws: a failed
 * email must not break a booking.
 */
async function deliver(email: OutgoingEmail): Promise<void> {
  const recipients = email.to.map((address) => address.trim()).filter(Boolean);
  if (recipients.length === 0) return;

  let status: EmailMessage["status"] = "logged";
  let providerId: string | null = null;
  let error: string | null = null;

  if (process.env.RESEND_API_KEY) {
    try {
      resend ??= new Resend(process.env.RESEND_API_KEY);
      const result = await resend.emails.send({
        from: process.env.EMAIL_FROM ?? "Eco Cabañas Sekui <onboarding@resend.dev>",
        to: recipients,
        subject: email.subject,
        html: email.html,
        replyTo: email.replyTo || undefined,
      });
      if (result.error) {
        status = "failed";
        error = result.error.message;
      } else {
        status = "sent";
        providerId = result.data?.id ?? null;
      }
    } catch (cause) {
      status = "failed";
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }

  try {
    unwrap(
      await db().from("emails").insert({
        to_email: recipients.join(", "),
        subject: email.subject,
        html: email.html,
        kind: email.kind,
        booking_id: email.bookingId ?? null,
        status,
        provider_id: providerId,
        error,
      }),
      "log email",
    );
  } catch (cause) {
    console.error("[email] could not record message", cause);
  }
  if (status === "failed") console.error(`[email] ${email.kind} → ${recipients.join(", ")} failed: ${error}`);
  else console.info(`[email] ${status} ${email.kind} → ${recipients.join(", ")}: ${email.subject}`);
}

export async function sendBookingEmail(kind: BookingEmailKind, bundle: BookingBundle, extra: BookingEmailExtra = {}): Promise<void> {
  if (!bundle.booking.leadGuest.email) return;
  try {
    const settings = await getSettings();
    const { subject, html } = renderBookingEmail(kind, bundle, settings, { ...extra, origin: extra.origin ?? siteUrl() });
    await deliver({
      to: [bundle.booking.leadGuest.email],
      subject,
      html,
      kind: extra.tag ?? kind,
      bookingId: bundle.booking.id,
      replyTo: settings.brand.email,
    });
  } catch (cause) {
    console.error(`[email] could not send ${kind} for ${bundle.booking.code}`, cause);
  }
}

/** Internal notice for staff (new requests, payments, messages). Always in Spanish. */
export async function notifyStaff(input: { subject: string; lines: string[]; link?: { href: string; label: string }; bookingId?: string }): Promise<void> {
  try {
    const settings = await getSettings();
    const recipients =
      settings.notifications.adminEmails.length > 0
        ? settings.notifications.adminEmails
        : (process.env.ADMIN_NOTIFY_EMAIL ?? "").split(",");
    const body = [...input.lines.map(paragraph), input.link ? button(input.link.href, input.link.label) : ""].join("");
    await deliver({
      to: recipients,
      subject: input.subject,
      html: layout({ lang: "es", brand: `${settings.brand.fullName} · Panel`, body }),
      kind: "staff",
      bookingId: input.bookingId,
    });
  } catch (cause) {
    console.error("[email] could not notify staff", cause);
  }
}

// ─── Outbox ─────────────────────────────────────────────────────────────────

type Row = Record<string, unknown>;

export async function listEmails(limit = 100): Promise<EmailMessage[]> {
  const rows = unwrap(
    await db().from("emails").select("id, to_email, subject, kind, booking_id, status, error, created_at").order("created_at", { ascending: false }).limit(limit),
    "emails",
  ) as Row[];
  return rows.map(toEmail);
}

export async function getEmail(id: string): Promise<EmailMessage | null> {
  const row = unwrap(await db().from("emails").select("*").eq("id", id).maybeSingle(), "email");
  return row ? toEmail(row as Row) : null;
}

/** Booking ids that already received an email of this kind (to send reminders once). */
export async function bookingsWithEmail(kind: string, bookingIds: string[]): Promise<Set<string>> {
  if (bookingIds.length === 0) return new Set();
  const rows = unwrap(await db().from("emails").select("booking_id").eq("kind", kind).in("booking_id", bookingIds), "sent emails") as Row[];
  return new Set(rows.map((row) => String(row.booking_id)));
}

export async function listBookingEmails(bookingId: string): Promise<EmailMessage[]> {
  const rows = unwrap(
    await db().from("emails").select("id, to_email, subject, kind, booking_id, status, error, created_at").eq("booking_id", bookingId).order("created_at", { ascending: false }),
    "booking emails",
  ) as Row[];
  return rows.map(toEmail);
}
