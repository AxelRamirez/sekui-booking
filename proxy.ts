import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_HOST, adminPath, adminUrl } from "@/lib/admin/paths";
import { hasLocale, LOCALE_COOKIE, matchLocale } from "@/lib/i18n/config";
import { isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";

const ONE_YEAR = 60 * 60 * 24 * 365;
/** Design-preview segments from the demo phase; old shared links keep working. */
const LEGACY_DESIGNS = new Set(["hybrid", "coastal", "luxe", "editorial"]);

/**
 * Back office. On its own domain (NEXT_PUBLIC_ADMIN_HOST) every URL is mapped
 * onto the `/admin` routes, so `admin.example.com/reservas` renders
 * `/admin/reservas`; otherwise it is served at `/admin` as is.
 *
 * It also refreshes the Supabase session cookie and keeps signed-out visitors
 * on the login page. Pages and actions still verify the user and the `admins`
 * table themselves; this is only the first gate.
 */
async function adminProxy(request: NextRequest, ownHost: boolean) {
  const { pathname, search } = request.nextUrl;

  // On its own domain the `/admin` prefix is never part of the address.
  if (ownHost && (pathname === "/admin" || pathname.startsWith("/admin/"))) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice("/admin".length) || "/";
    return NextResponse.redirect(url);
  }
  const route = ownHost ? `/admin${pathname === "/" ? "" : pathname}` : pathname;
  const pass = () => (ownHost ? NextResponse.rewrite(new URL(route + search, request.url), { request }) : NextResponse.next({ request }));

  let response = pass();
  if (!isSupabaseConfigured()) return response;

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = pass();
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  if (!data?.claims && route !== "/admin/login") {
    const url = request.nextUrl.clone();
    url.pathname = adminPath("/login");
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

/**
 * Public site: redirects locale-less URLs to the visitor's preferred language
 * (cookie → Accept-Language → default) and remembers the current locale.
 */
export async function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const segments = url.pathname.split("/").filter(Boolean);
  const [maybeLocale, second] = segments;
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").toLowerCase();

  if (ADMIN_HOST && host === ADMIN_HOST) return adminProxy(request, true);

  // `/admin`, and `/{lang}/admin` where the back office used to live.
  const adminSegments = maybeLocale === "admin" ? segments.slice(1) : hasLocale(maybeLocale) && second === "admin" ? segments.slice(2) : null;
  if (adminSegments) {
    if (ADMIN_HOST) return NextResponse.redirect(adminUrl(adminSegments.length ? `/${adminSegments.join("/")}` : "") + url.search);
    if (maybeLocale === "admin") return adminProxy(request, false);
    url.pathname = `/admin${adminSegments.length ? `/${adminSegments.join("/")}` : ""}`;
    return NextResponse.redirect(url);
  }

  if (!hasLocale(maybeLocale)) {
    const preferred = request.cookies.get(LOCALE_COOKIE)?.value;
    const locale = hasLocale(preferred) ? preferred : matchLocale(request.headers.get("accept-language"));
    url.pathname = `/${locale}${url.pathname === "/" ? "" : url.pathname}`;
    return NextResponse.redirect(url);
  }

  if (LEGACY_DESIGNS.has(second) || url.searchParams.has("design")) {
    url.searchParams.delete("design");
    url.pathname = "/" + segments.filter((segment, i) => !(i === 1 && LEGACY_DESIGNS.has(segment))).join("/");
    return NextResponse.redirect(url, 308);
  }

  const response = NextResponse.next();
  if (request.cookies.get(LOCALE_COOKIE)?.value !== maybeLocale) {
    response.cookies.set(LOCALE_COOKIE, maybeLocale, { path: "/", maxAge: ONE_YEAR, sameSite: "lax" });
  }
  return response;
}

export const config = {
  matcher: ["/((?!api|_next|media|.*\\..*).*)"],
};
