import { createClient } from "@supabase/supabase-js";

/**
 * Anonymous Supabase client for the one thing this site writes: a quote
 * request.
 *
 * There is no session to carry, so this deliberately does not use the
 * cookie-based @supabase/ssr client the signed-in apps need — and by not
 * importing @fox/supabase at all, the marketing site stays free of the
 * Next-server-action coupling that the rest of the split has to unpick.
 */
export function createAnonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set.",
    );
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

/**
 * Server-only client with the service role, for the one read the website
 * needs: short-lived links to a technician's uploaded files, for Airtable to
 * copy. Null when SUPABASE_SERVICE_ROLE_KEY isn't set (local dev, previews).
 */
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}
