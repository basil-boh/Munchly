import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * `getUser()` may refresh the session; those cookies are applied to `sessionResponse`.
 * A bare `NextResponse.redirect()` drops them and the browser/server session desyncs
 * (redirect loops, /login appearing to "refresh" forever).
 */
function redirectPreservingAuthCookies(
  request: NextRequest,
  sessionResponse: NextResponse,
  pathname: string
): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  const redirect = NextResponse.redirect(url);

  const withGetSetCookie = sessionResponse.headers as Headers & {
    getSetCookie?: () => string[];
  };
  const serialized = withGetSetCookie.getSetCookie?.() ?? [];
  if (serialized.length > 0) {
    for (const line of serialized) {
      redirect.headers.append("Set-Cookie", line);
    }
    return redirect;
  }

  sessionResponse.cookies.getAll().forEach((c) => {
    redirect.cookies.set(c.name, c.value);
  });
  return redirect;
}

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set({ name, value, ...(options as CookieOptions) });
          });
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options as CookieOptions)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  const isPublicRoute =
    pathname === "/" ||
    pathname.startsWith("/marketplace") ||
    pathname.startsWith("/checkout-complete") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup") ||
    pathname.startsWith("/auth");

  const isDashboardRoute =
    !isPublicRoute &&
    (pathname.startsWith("/dashboard") ||
      pathname.startsWith("/listings") ||
      pathname.startsWith("/orders") ||
      pathname.startsWith("/analytics") ||
      pathname.startsWith("/store") ||
      pathname.startsWith("/settings"));

  if (!user && isDashboardRoute) {
    return redirectPreservingAuthCookies(request, supabaseResponse, "/login");
  }

  if (user && (pathname === "/login" || pathname === "/signup")) {
    return redirectPreservingAuthCookies(request, supabaseResponse, "/dashboard");
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
