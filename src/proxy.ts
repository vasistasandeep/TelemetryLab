import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          // Set cookies on the request so downstream server components can read them
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );

          // Create a new response with the updated request headers
          supabaseResponse = NextResponse.next({
            request,
          });

          // Set cookies on the response so the browser stores them
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );

          // Set cache-control headers to prevent CDN caching of auth responses
          Object.entries(headers).forEach(([key, value]) =>
            supabaseResponse.headers.set(key, value)
          );
        },
      },
    }
  );

  // Refresh the session — this will call setAll if tokens need to be updated
  let user: Awaited<ReturnType<typeof supabase.auth.getUser>>["data"]["user"] =
    null;

  try {
    const { data, error } = await supabase.auth.getUser();
    if (error) {
      // Auth service returned an error (e.g., expired session, invalid token)
      user = null;
    } else {
      user = data.user;
    }
  } catch {
    // Supabase Auth service unavailable — display error page with retry option
    const { pathname } = request.nextUrl;

    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "auth_service_unavailable", message: "Authentication service is temporarily unavailable. Please try again." },
        { status: 503 }
      );
    }

    const errorUrl = request.nextUrl.clone();
    errorUrl.pathname = "/auth/error";
    errorUrl.searchParams.set("error", "service_unavailable");
    errorUrl.searchParams.set("redirect", request.nextUrl.pathname);
    return NextResponse.redirect(errorUrl);
  }

  if (!user) {
    const { pathname } = request.nextUrl;

    // For API routes, return a 401 JSON response instead of redirecting
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "unauthenticated", message: "No valid session. Please sign in." },
        { status: 401 }
      );
    }

    // For page routes, redirect to /auth preserving the intended destination
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/auth";
    redirectUrl.searchParams.set("redirect", encodeURIComponent(request.nextUrl.pathname));
    return NextResponse.redirect(redirectUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/diagnose/:path*", "/api/diagnose"],
};
