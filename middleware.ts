import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import {
  acceptsAdminRequestOrigin,
  listedAdmin,
  localAdminOrigin,
} from "@/lib/admin-access";

function deny(req: NextRequest, message: string, status: number) {
  return req.nextUrl.pathname.startsWith("/api/")
    ? NextResponse.json(
        { success: false, error: message },
        { status, headers: { "Cache-Control": "no-store" } },
      )
    : new NextResponse(message, {
        status,
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "text/plain; charset=utf-8",
        },
      });
}
export async function middleware(req: NextRequest) {
  const api = req.nextUrl.pathname.startsWith("/api/");
  const localOrigin = localAdminOrigin(
    req.headers.get("host"),
    req.nextUrl.protocol,
    req.nextUrl.hostname,
    process.env.NODE_ENV,
  );
  const expectedOrigin =
    localOrigin ?? process.env.REEL_ADMIN_ORIGIN ?? req.nextUrl.origin;
  if (
    api &&
    !acceptsAdminRequestOrigin(
      req.headers.get("origin"),
      expectedOrigin,
      req.headers.get("sec-fetch-site"),
    )
  )
    return deny(req, "Cross-origin admin request rejected.", 403);

  // Preserve the owner's existing localhost workflow. Do not accept a
  // non-loopback dev host; local review experiments additionally check origin.
  if (localOrigin) return NextResponse.next();
  if (process.env.NODE_ENV !== "production")
    return deny(
      req,
      "Admin is available only on localhost in development.",
      403,
    );

  const allowed = process.env.REEL_ADMIN_USER_IDS;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!allowed || !url || !key || !process.env.SUPABASE_SERVICE_ROLE_KEY)
    return deny(
      req,
      "Admin access is not configured. Configure server-only credentials and the administrator account.",
      503,
    );

  let response = NextResponse.next({ request: req });
  const auth = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(cookies) {
        cookies.forEach(({ name, value }) => req.cookies.set(name, value));
        response = NextResponse.next({ request: req });
        cookies.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });
  // getUser verifies the session with Supabase Auth, unlike trusting local
  // cookie content or user_metadata. Authorization is an explicit UUID allowlist.
  const {
    data: { user },
    error,
  } = await auth.auth.getUser();
  if (error || !user)
    return deny(
      req,
      "Sign in from the homepage with your administrator account.",
      401,
    );
  if (!listedAdmin(user.id, allowed))
    return deny(req, "Administrator access required.", 403);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
export const config = {
  matcher: [
    "/admin/:path*",
    "/api/admin/:path*",
    "/api/backfill",
    "/api/deep-sync",
    "/api/sync",
    "/api/sync-videos",
    "/api/debug-shows",
    "/api/debug-tmdb",
  ],
};
