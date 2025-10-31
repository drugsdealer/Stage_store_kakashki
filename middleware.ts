import { NextResponse, NextRequest } from "next/server";

// Быстрый путь: читаем id из httpOnly куки без похода к API
const SESSION_COOKIE = 'session_user_id';
function readUserFast(request: NextRequest) {
  const id = request.cookies.get(SESSION_COOKIE)?.value;
  return id ? ({ id } as any) : null;
}

async function fetchUser(request: NextRequest) {
  const controller = new AbortController();
  // короче таймаут, чтобы не зависать в middleware
  const timeoutId = setTimeout(() => controller.abort(), 800);

  try {
    const meUrl = new URL("/api/auth/me", request.url);
    const res = await fetch(meUrl.toString(), {
      headers: request.headers.get("cookie")
        ? { cookie: request.headers.get("cookie") as string }
        : {},
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!res.ok) return null;

    let data: any = null;
    try {
      data = await res.json();
    } catch {
      return null;
    }
    // поддерживаем разные форматы ответа: { user } ИЛИ { userId }
    return data?.user ?? (data?.userId ? { id: data.userId } : null);
  } catch (error: any) {
    // Игнорируем AbortError (нормален при быстрых переходах)
    if (error?.name !== 'AbortError' && process.env.NODE_ENV === 'development') {
      console.log("[middleware] auth fetch error:", error);
    }
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const needUserFor =
    pathname.startsWith('/user') ||
    pathname === '/register' ||
    pathname === '/login';

  const user = needUserFor
    ? (readUserFast(request) ?? await fetchUser(request))
    : null;

  // Блокируем гостей от /user
  if (pathname.startsWith("/user")) {
    if (!user) {
      const loginUrl = new URL("/login", request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  // Блокируем авторизованных на /register и /login
  if (pathname === "/register" || pathname === "/login") {
    if (user) {
      const userUrl = new URL("/user", request.url);
      return NextResponse.redirect(userUrl);
    }
  }

  // Блок прямого доступа к /verify-email если нет куки 'vfy'
  if (pathname === "/verify-email") {
    const vfy = request.cookies.get("vfy");
    if (!vfy) {
      const homeUrl = new URL("/", request.url);
      return NextResponse.redirect(homeUrl);
    }
  }

  // Блок прямого доступа к /verify-phone если нет куки 'vfy_phone'
  if (pathname === "/verify-phone") {
    const vfyPhone = request.cookies.get("vfy_phone");
    if (!vfyPhone) {
      const homeUrl = new URL("/", request.url);
      return NextResponse.redirect(homeUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/user/:path*", "/register", "/login", "/verify-email", "/verify-phone"],
};
