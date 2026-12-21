import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { RETURN_COOKIE, RETURN_MAX_AGE } from "./lib/return-to";
import { supabaseConfig } from "./lib/supabase/config";

/**
 * Pages anyone may open without signing in. The extension's calls check its
 * own sign-in (lib/extension/auth.ts) instead of the web app's, so do the
 * Android app's (/api/phone), and the job clock's calls carry its secret
 * (lib/jobs/clock.ts).
 */
const PUBLIC_PATHS = [
  "/sign-in",
  "/auth/confirm",
  "/design",
  "/api/extension",
  "/api/phone",
  "/api/jobs",
];

/**
 * Runs before every page: keeps the sign-in fresh and sends signed-out
 * visitors to the sign-in screen. Without Supabase (the browser tests) it
 * does nothing.
 */
export async function proxy(request: NextRequest) {
  const config = supabaseConfig();
  if (!config) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // Checks the sign-in with Supabase and refreshes it when it's about to expire.
  const { data } = await supabase.auth.getClaims();
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
  if (!data?.claims && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    // Remember the page that was asked for, so signing in opens it (Issue #103).
    if (request.method === "GET" && !path.startsWith("/api/")) {
      redirect.cookies.set(RETURN_COOKIE, path + request.nextUrl.search, {
        httpOnly: true,
        sameSite: "lax",
        secure: request.nextUrl.protocol === "https:",
        path: "/",
        maxAge: RETURN_MAX_AGE,
      });
    }
    return redirect;
  }
  return response;
}

export const config = {
  // Skip Next.js's own files, images and fonts.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)",
  ],
};
