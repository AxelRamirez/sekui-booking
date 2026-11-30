import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./env";

let client: SupabaseClient | null = null;

/**
 * Server-side client with the secret key. It bypasses RLS, so it must never
 * reach the browser; every table is closed to the publishable key.
 */
export function db(): SupabaseClient {
  if (client) return client;
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !secret) {
    throw new Error("Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local");
  }
  client = createClient(supabaseUrl, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

/** Throws on a PostgREST error and returns the data, so callers stay linear. */
export function unwrap<T = unknown>(result: { data: unknown; error: { message: string } | null }, context: string): T {
  if (result.error) throw new Error(`[db] ${context}: ${result.error.message}`);
  return result.data as T;
}
