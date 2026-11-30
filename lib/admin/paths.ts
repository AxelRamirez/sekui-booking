/*
 * Where the back office lives. In production it gets its own (sub)domain,
 * e.g. admin.sekuicabanas.com, set in NEXT_PUBLIC_ADMIN_HOST: the proxy maps
 * that host's URLs onto the `/admin` routes, so staff see `/reservas` instead
 * of `/admin/reservas`. Without the variable (local development, previews) it
 * is served at `/admin` on the site itself.
 */

/** Host of the back office, e.g. "admin.sekuicabanas.com". Empty when it lives at `/admin`. */
export const ADMIN_HOST = (process.env.NEXT_PUBLIC_ADMIN_HOST ?? "").trim().toLowerCase();

/** Public base URL of the guest-facing site, without a trailing slash. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

const isLocalHost = (host: string) => /^(.+\.)?localhost(:\d+)?$/.test(host);

/** Link to a back-office page: `adminPath("/reservas")`, `adminPath()` for its home. */
export function adminPath(path = ""): string {
  return ADMIN_HOST ? path || "/" : `/admin${path}`;
}

/** Absolute URL of a back-office page, for emails. `origin` is the site origin used when there is no admin host. */
export function adminUrl(path = "", origin: string = SITE_URL): string {
  return ADMIN_HOST ? `${isLocalHost(ADMIN_HOST) ? "http" : "https"}://${ADMIN_HOST}${path || "/"}` : `${origin}/admin${path}`;
}

/** Link from the back office to a page of the public site (another domain when the admin has its own host). */
export function siteHref(path: string): string {
  return ADMIN_HOST ? `${SITE_URL}${path}` : path;
}
