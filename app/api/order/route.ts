import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getUserIdFromRequest } from "@/lib/session";

/**
 * Возвращает историю заказов:
 * - для авторизованного пользователя по userId
 * - либо для гостя по guest token (order_token | checkout_token | cart_token | guest_token)
 */
export async function GET(req: NextRequest) {
  try {
    // Достаём cookies один раз (в App Router cookies() нужно вызывать как async)
    const jar = await cookies();

    // 1) userId из нашей сессии/next-auth-обёртки
    const rawSessId = await getUserIdFromRequest();
    let effectiveUserId: number | null = null;

    if (rawSessId != null) {
      const n =
        typeof rawSessId === "string"
          ? parseInt(rawSessId, 10)
          : Number(rawSessId);
      if (Number.isFinite(n) && n > 0) {
        effectiveUserId = n;
      }
    }

    // 1.1) fallback: из cookie session_user_id (если есть)
    if (!effectiveUserId) {
      const cookieUser = jar.get("session_user_id")?.value || null;
      const n2 = cookieUser ? parseInt(cookieUser, 10) : NaN;
      if (Number.isFinite(n2) && n2 > 0) {
        effectiveUserId = n2;
      }
    }

    // 2) guest token из cookie / query / header
    const cookieToken =
      jar.get("order_token")?.value ||
      jar.get("checkout_token")?.value ||
      jar.get("cart_token")?.value ||
      jar.get("guest_token")?.value ||
      null;

    const qs = req.nextUrl.searchParams;
    const qsToken = qs.get("token");
    const hdrToken = req.headers.get("x-guest-token");

    const token = (qsToken || hdrToken || cookieToken) ?? null;

    // 3) DEV-перекрытие userId (?userId=...)
    if (!effectiveUserId) {
      const qsUserId = qs.get("userId");
      if (qsUserId) {
        const n = Number(qsUserId);
        if (Number.isFinite(n) && n > 0) {
          effectiveUserId = n;
        }
      }
    }

    // 4) Если нет ни userId, ни токена — 401
    if (!effectiveUserId && !token) {
      console.log("[api.order] Unauthorized: no userId and no token");
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    // 5) where-условие
    const where =
      effectiveUserId && token
        ? { OR: [{ userId: effectiveUserId }, { token }] }
        : effectiveUserId
        ? { userId: effectiveUserId }
        : { token };

    console.log("[api.order] filters", {
      userId: effectiveUserId ?? null,
      token,
    });

    // 6) Заказы с позициями и продуктами
    const orders = await prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
    });

    return NextResponse.json({ success: true, orders }, { status: 200 });
  } catch (err) {
    console.error("[api.order] failed:", err);
    return NextResponse.json(
      { success: false, message: "Server error" },
      { status: 500 }
    );
  }
}