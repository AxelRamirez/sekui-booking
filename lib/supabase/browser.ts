"use client";

import { createBrowserClient } from "@supabase/ssr";
import { supabasePublishableKey, supabaseUrl } from "./env";

/** Browser client. Only used for direct uploads to signed Storage URLs. */
export function createStorageClient() {
  return createBrowserClient(supabaseUrl, supabasePublishableKey);
}
