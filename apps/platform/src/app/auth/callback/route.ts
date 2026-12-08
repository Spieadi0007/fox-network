import { NextResponse } from "next/server";
import { createServerClient } from "@fox/supabase/client/server";

/**
 * The host the browser is actually on. In `next dev` request.url always says
 * localhost, so someone who signed in on 127.0.0.1 would be sent to a
 * different host, without the session cookie just set. The Host header is
 * what the browser used.
 */
function browserOrigin(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return url.origin;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = browserOrigin(request);
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next") ?? "/dashboard";
  // Prevent open redirects: only allow relative paths
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";

  if (code) {
    const supabase = await createServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
  }

  // Something went wrong — redirect to sign-in with error
  return NextResponse.redirect(
    new URL("/signin?error=Could not authenticate", origin),
  );
}
