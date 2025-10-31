// app/api/confirm-payment/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUserId } from '../_utils/session';
import { cookies, headers } from 'next/headers';

function toInt(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return (v as number) | 0;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s !== '' && !Number.isNaN(Number(s))) return Number(s) | 0;
  }
  return null;
}

function cleanToken(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s : null;
}

export async function POST(req: Request) {
  try {
    // 1) Авторизация
    const rawUid = await getSessionUserId().catch(() => null);
    const userId = toInt(rawUid);
    if (!userId) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });

    // 2) Пробуем достать orderId/token из всех возможных мест
    let orderId: number | null = null;
    let token: string | null = null;

    // body
    try {
      const ct = req.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const body = await req.json().catch(() => null as any);
        if (body) {
          orderId = toInt(body.orderId) ?? orderId;
          token = cleanToken(body.token) ?? cleanToken(body.orderToken) ?? token;
        }
      }
    } catch {}

    // query
    if (!orderId || !token) {
      const url = new URL(req.url);
      orderId = toInt(url.searchParams.get('orderId')) ?? orderId;
      token = cleanToken(url.searchParams.get('token')) ?? cleanToken(url.searchParams.get('orderToken')) ?? token;
    }

    // headers (x-order-id / x-order-token, и из referer попробуем вытащить ?orderId=...)
    const hdrs = await headers();
    orderId = toInt(hdrs.get('x-order-id')) ?? orderId;
    token = cleanToken(hdrs.get('x-order-token')) ?? token;

    const ref = hdrs.get('referer');
    if ((!orderId || !token) && ref) {
      try {
        const rurl = new URL(ref);
        orderId = toInt(rurl.searchParams.get('orderId')) ?? orderId;
        token = cleanToken(rurl.searchParams.get('token')) ?? cleanToken(rurl.searchParams.get('orderToken')) ?? token;
      } catch {}
    }

    // cookies (разные возможные имена, т.к. в проекте менялись варианты)
    const jar = await cookies();
    orderId =
      toInt(jar.get('pending_order_id')?.value) ??
      toInt(jar.get('last_order_id')?.value) ??
      toInt(jar.get('order_id')?.value) ??
      toInt(jar.get('orderId')?.value) ??
      orderId;

    token = cleanToken(jar.get('order_token')?.value) ?? cleanToken(jar.get('orderToken')?.value) ?? token;

    // 3) Находим целевой заказ
    // В нашей схеме OrderStatus нет CREATED. Используем только PENDING.
    const PENDING_STATUS = 'PENDING' as const;

    let targetOrderId: number | null = null;

    if (token) {
      const byToken = await prisma.order.findFirst({
        where: { token, userId, status: PENDING_STATUS },
        select: { id: true },
        orderBy: { createdAt: 'desc' },
      });
      if (byToken) targetOrderId = byToken.id;
    }

    if (!targetOrderId && orderId) {
      const byId = await prisma.order.findFirst({
        where: { id: orderId, userId, status: PENDING_STATUS },
        select: { id: true },
      });
      if (byId) targetOrderId = byId.id;
    }

    // Фолбэк: берём самый свежий неуспешный заказ пользователя за последний час
    if (!targetOrderId) {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const last = await prisma.order.findFirst({
        where: {
          userId,
          createdAt: { gte: oneHourAgo },
          status: PENDING_STATUS,
        },
        select: { id: true },
        orderBy: { createdAt: 'desc' },
      });
      if (last) targetOrderId = last.id;
    }

    if (!targetOrderId) {
      // Подробный лог, чтобы понять, почему не нашли
      console.warn('[api.confirm-payment] 400 – no order to confirm', {
        userId,
        candidates: { orderId, token },
      });
      return NextResponse.json({ success: false, message: 'no order to confirm' }, { status: 400 });
    }

    // 4) Подтверждаем оплату
    await prisma.order.update({ where: { id: targetOrderId }, data: { status: 'SUCCEEDED' } });

    // 5) Ответ и очистка временных кук
    const res = NextResponse.json({ success: true, orderId: targetOrderId });
    res.headers.set('Cache-Control', 'no-store');
    res.cookies.set('pending_order_id', '', { httpOnly: true, sameSite: 'lax', maxAge: 0, path: '/' });
    res.cookies.set('order_token', '', { httpOnly: true, sameSite: 'lax', maxAge: 0, path: '/' });
    res.cookies.set('order_id', '', { httpOnly: true, sameSite: 'lax', maxAge: 0, path: '/' });

    return res;
  } catch (e) {
    console.error('[api.confirm-payment] failed', e);
    return NextResponse.json({ success: false, message: 'Server error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';