import { type NextRequest, NextResponse } from "next/server";
import { createMiddlewareClient } from "@fox/supabase/client/middleware";
import { hostForPath, surfaceOf } from "@/lib/hosts";

/**
 * Move the Supabase cookies onto a response we are building ourselves.
 *
 * `cookies.set(name, value)` drops every option the cookie was written with.
 * Losing Path is the one that bites: a Set-Cookie with no Path defaults to
 * the directory of the current URL, so a token refreshed on
 * /client/dashboard comes back scoped to /client. The browser then holds two
 * auth cookies with different paths, sends whichever matches, and the session
 * reads as valid on one route and missing on the next — which is a redirect
 * loop, not a login.
 *
 * Passing the whole cookie object keeps Path, Max-Age, SameSite, Secure and
 * HttpOnly intact.
 */
function copyAuthCookies(
  from: ReturnType<typeof createMiddlewareClient>,
  to: NextResponse,
) {
  from.response.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie);
  });
  return to;
}

function redirectWithCookies(
  url: URL,
  client: ReturnType<typeof createMiddlewareClient>,
) {
  return copyAuthCookies(client, NextResponse.redirect(url));
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // If Supabase redirects the auth code to "/" instead of "/auth/callback",
  // forward it to the callback route so the code gets exchanged for a session.
  if (pathname === "/" && request.nextUrl.searchParams.has("code")) {
    // Same host deliberately: the code was issued for whichever subdomain
    // the user signed in on, and it must be exchanged there. This also runs
    // before `host` exists, so it cannot use urlFor.
    const callbackUrl = new URL("/auth/callback", request.url);
    callbackUrl.search = request.nextUrl.search;
    return NextResponse.redirect(callbackUrl);
  }

  const host = request.headers.get("host");
  const surface = surfaceOf(host);

  const isStaffDashboard = pathname.startsWith("/dashboard");
  const isClientArea = pathname.startsWith("/client");
  const isTechnicianArea = pathname.startsWith("/technician");

  // ── Front door per subdomain ──
  // Staff and clients share this app but arrive on different hosts, so "/"
  // means something different on each. On an unrecognised host (localhost, a
  // preview build) surface is "any" and none of this applies.
  if (surface === "client") {
    if (pathname === "/" || pathname === "/signin") {
      return NextResponse.redirect(urlFor("/client/signin"));
    }
    if (pathname === "/signup") {
      return NextResponse.redirect(urlFor("/client/signup"));
    }
    // The password-reset pages follow sign-in to the client's own side. The
    // query string goes along: nothing needs it today, but dropping it
    // silently would surprise whoever adds something that does.
    if (pathname === "/forgot-password" || pathname === "/update-password") {
      const url = urlFor(`/client${pathname}`);
      url.search = request.nextUrl.search;
      return NextResponse.redirect(url);
    }
  }
  if (surface === "staff" && pathname === "/") {
    return NextResponse.redirect(urlFor("/signin"));
  }

  // ── Wrong door ──
  // /dashboard reached on the client subdomain, or /client on the staff one.
  // Send them across instead of serving the same page on both hosts, which
  // would give every page two addresses.
  if (isStaffDashboard || isClientArea || isTechnicianArea) {
    const swap = hostForPath(host, pathname);
    if (swap) {
      const crossed = new URL(request.url);
      crossed.host = swap;
      return NextResponse.redirect(crossed);
    }
  }

  const client = createMiddlewareClient(request);

  const {
    data: { user },
  } = await client.supabase.auth.getUser();

  // Every redirect below is expressed as a path. This puts each one on the
  // host that owns it, so sending a client to /client/dashboard from the
  // staff subdomain lands them on the client subdomain rather than serving
  // the client portal under admin.
  function urlFor(path: string): URL {
    const url = new URL(path, request.url);
    const swap = hostForPath(host, url.pathname);
    if (swap) url.host = swap;
    return url;
  }
  const isClientPublic =
    pathname === "/client/signin" ||
    pathname === "/client/signup" ||
    pathname === "/client/forgot-password";
  // Reached from the reset email with a session the link has just created.
  // It must not demand a full sign-in (the person can't sign in, that's why
  // they're here) nor bounce a signed-in user to the dashboard, which is what
  // the other public pages do — that would skip choosing the new password.
  const isClientPasswordUpdate = pathname === "/client/update-password";
  const isClientAuthed =
    isClientArea && !isClientPublic && !isClientPasswordUpdate;

  type ProfileShape = {
    role: string;
    organization_id: string | null;
    account_type: string | null;
    name: string | null;
  };

  async function fetchProfile(): Promise<ProfileShape | null> {
    if (!user) return null;
    const { data } = await client.supabase
      .from("profiles")
      .select("role, organization_id, account_type, name")
      .eq("id", user.id)
      .single<ProfileShape>();

    // An invitation is normally accepted by handle_new_user when the account
    // is created. Someone invited *after* they signed up never hits that
    // trigger, so they arrive here with no organisation and would be sent to
    // company signup. Give them their invitation instead.
    if (data && !data.organization_id) {
      const { data: orgId } = await client.supabase.rpc(
        "claim_pending_invitation",
      );
      if (orgId) {
        const { data: linked } = await client.supabase
          .from("profiles")
          .select("role, organization_id, account_type, name")
          .eq("id", user.id)
          .single<ProfileShape>();
        return linked ?? data;
      }
    }

    return data;
  }

  // ── Client area ──
  if (isClientArea) {
    if (isClientPasswordUpdate) {
      // The page itself says so if there is no session to update.
      return client.response;
    }
    if (isClientAuthed) {
      if (!user) {
        return redirectWithCookies(
          urlFor("/client/signin"),
          client,
        );
      }
      const profile = await fetchProfile();
      if (profile?.account_type && profile.account_type !== "client") {
        return redirectWithCookies(urlFor("/dashboard"), client);
      }
      if (!profile?.organization_id) {
        return redirectWithCookies(
          urlFor("/client/signin?error=No+organization+linked+to+your+account"),
          client,
        );
      }

      // Pass the identity down rather than making every layout and page
      // resolve it again. This branch used to return without the headers the
      // staff and technician branches set, which is why the client area
      // called getUser() and re-read the same profile row on each render —
      // three or four extra round trips to Ireland per navigation, for facts
      // middleware had already established.
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set("x-user-id", user.id);
      requestHeaders.set("x-user-email", user.email ?? "");
      requestHeaders.set("x-user-role", profile.role ?? "viewer");
      requestHeaders.set("x-organization-id", profile.organization_id ?? "");
      requestHeaders.set("x-user-name", profile.name ?? "");

      return copyAuthCookies(
        client,
        NextResponse.next({ request: { headers: requestHeaders } }),
      );
    }

    // Public client pages: bounce authenticated users to the right home
    if (user) {
      const profile = await fetchProfile();
      if (profile?.account_type === "client" && profile.organization_id) {
        return redirectWithCookies(
          urlFor("/client/dashboard"),
          client,
        );
      }
      if (profile?.organization_id) {
        return redirectWithCookies(urlFor("/dashboard"), client);
      }
    }
    return client.response;
  }

  // ── Technician area ──
  if (isTechnicianArea) {
    if (!user) {
      return redirectWithCookies(urlFor("/signin"), client);
    }
    const profile = await fetchProfile();
    if (profile?.role !== "technician") {
      // Non-technicians go to their proper home
      if (profile?.account_type === "client") {
        return redirectWithCookies(
          urlFor("/client/dashboard"),
          client,
        );
      }
      return redirectWithCookies(urlFor("/dashboard"), client);
    }
    if (!profile?.organization_id) {
      return redirectWithCookies(urlFor("/signin"), client);
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-user-id", user.id);
    requestHeaders.set("x-user-email", user.email ?? "");
    requestHeaders.set("x-user-role", profile.role ?? "technician");
    requestHeaders.set("x-organization-id", profile.organization_id ?? "");
    requestHeaders.set("x-user-name", profile.name ?? "");

    return copyAuthCookies(
      client,
      NextResponse.next({ request: { headers: requestHeaders } }),
    );
  }

  // ── Staff dashboard area ──
  if (isStaffDashboard) {
    if (!user) {
      return redirectWithCookies(urlFor("/signin"), client);
    }
    const profile = await fetchProfile();
    if (profile?.account_type === "client") {
      return redirectWithCookies(
        urlFor("/client/dashboard"),
        client,
      );
    }
    if (profile?.role === "technician") {
      return redirectWithCookies(urlFor("/technician"), client);
    }
    if (!profile?.organization_id) {
      // No org yet — keep them moving through account creation.
      return redirectWithCookies(
        urlFor("/signup?step=company-2"),
        client,
      );
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-user-id", user.id);
    requestHeaders.set("x-user-email", user.email ?? "");
    requestHeaders.set("x-user-role", profile.role ?? "viewer");
    requestHeaders.set("x-organization-id", profile.organization_id ?? "");
    requestHeaders.set("x-user-name", profile.name ?? "");

    return copyAuthCookies(
      client,
      NextResponse.next({ request: { headers: requestHeaders } }),
    );
  }

  // ── Public marketing routes ──
  if (user) {
    if (pathname === "/signin") {
      const profile = await fetchProfile();
      if (profile?.account_type === "client" && profile.organization_id) {
        return redirectWithCookies(
          urlFor("/client/dashboard"),
          client,
        );
      }
      // The organisation check is not redundant. /technician bounces a
      // member with no organisation straight back to /signin, so routing on
      // role alone would ping-pong between the two for ever.
      if (profile?.role === "technician" && profile.organization_id) {
        return redirectWithCookies(urlFor("/technician"), client);
      }
      if (profile?.organization_id) {
        return redirectWithCookies(urlFor("/dashboard"), client);
      }

      // Signed in, but attached to no organisation. Sending them on to
      // /dashboard used to bounce them to /signup?step=company-2 — so opening
      // the sign-in page landed you in company creation, with no way back to
      // the form to sign in as somebody else. Show the page and say why.
      if (!request.nextUrl.searchParams.has("incomplete")) {
        return redirectWithCookies(
          urlFor("/signin?incomplete=1"),
          client,
        );
      }
      return client.response;
    }
    if (pathname === "/signup" && !request.nextUrl.searchParams.has("step")) {
      const profile = await fetchProfile();
      if (profile?.account_type === "client") {
        return redirectWithCookies(
          urlFor("/client/dashboard"),
          client,
        );
      }
      return redirectWithCookies(urlFor("/dashboard"), client);
    }
  }
  return client.response;
}

export const config = {
  matcher: [
    "/",
    "/signin",
    "/signup",
    "/forgot-password",
    "/update-password",
    "/dashboard/:path*",
    "/client/:path*",
    "/technician/:path*",
  ],
};
