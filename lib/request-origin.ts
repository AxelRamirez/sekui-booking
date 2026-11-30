import "server-only";
import { headers } from "next/headers";
import { ADMIN_HOST, SITE_URL } from "@/lib/admin/paths";

/**
 * Origin of the public site for absolute links in guest emails and payment
 * redirects. Requests made from the back office's own domain must not leak
 * that domain into guest links, so they use the configured site URL.
 */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host || (ADMIN_HOST && host.toLowerCase() === ADMIN_HOST)) return SITE_URL;
  const origin = h.get("origin");
  return origin ?? `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
}
