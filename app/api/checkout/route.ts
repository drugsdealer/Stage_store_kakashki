// app/api/checkout/route.ts
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from '@/lib/prisma';

const toNum = (v: any): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const calcTotal = (items: { price: number; quantity: number }[]) =>
  items.reduce((s, i) => s + Number(i.price || 0) * Number(i.quantity || 0), 0);

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({} as any));
    const rawItems: any[] = Array.isArray(body?.items) ? body.items : [];
    const fullName: string = String(body?.fullName ?? '');
    const email: string = String(body?.email ?? '');
    const phone: string = String(body?.phone ?? '');
    const address: string = String(body?.address ?? '');
    const comment: string = String(body?.comment ?? '');

    if (!rawItems.length) {
      return NextResponse.json(
        { ok: false, success: false, message: 'Корзина пуста' },
        { status: 400 },
      );
    }

    // 1) cookies() нужно await-ить
    let userId: number | null = null;
    try {
      const jar = await cookies();
      const uid = jar.get('session_user_id')?.value ?? null;
      const n = toNum(uid);
      if (n) userId = n;
    } catch {}

    // Собираем нормализованные позиции (fallback: productId без productItemId)
    const itemsForCreate: {
      productId: number;
      productItemId: number | null;
      quantity: number;
      price: number;
      name: string;
      image: string | null;
      size: string | null;
    }[] = [];

    for (const it of rawItems) {
      const qty = toNum(it?.quantity) ?? 1;
      const priceIn = toNum(it?.price) ?? null;
      const givenName: string | null = it?.name ?? null;
      const givenImage: string | null = it?.image ?? null;
      const givenSize: string | null = (it?.size ?? null) as any;

      const productItemId = toNum(it?.productItemId);
      const productId = toNum(it?.productId);

      if (productItemId) {
        const pi = await prisma.productItem.findUnique({
          where: { id: productItemId },
          include: { product: true },
        });
        if (!pi) continue;

        itemsForCreate.push({
          productId: pi.productId ?? pi.product?.id!,
          productItemId: pi.id,
          quantity: qty,
          price: priceIn ?? Number(pi.price ?? pi.product?.price ?? 0),
          name: givenName ?? pi.product?.name ?? 'Товар',
          image: givenImage ?? (pi.product as any)?.imageUrl ?? null,
          size: givenSize ?? (pi as any)?.sizeLabel ?? 'N/A',
        });
        continue;
      }

      if (productId) {
        const p = await prisma.product.findUnique({ where: { id: productId } });
        if (!p) continue;

        itemsForCreate.push({
          productId: p.id,
          productItemId: null,
          quantity: qty,
          price: priceIn ?? Number((p as any).price ?? 0),
          name: givenName ?? p.name,
          image: givenImage ?? ((p as any).imageUrl ?? (p as any).image ?? null),
          size: givenSize ?? 'N/A',
        });
      }
    }

    if (!itemsForCreate.length) {
      return NextResponse.json(
        { ok: false, success: false, message: 'Некорректные товары в корзине' },
        { status: 400 },
      );
    }

    const totalAmount = calcTotal(itemsForCreate);
    const token = crypto.randomUUID();

    // 3) Nested create через connect (без unchecked полей)
    const itemsCreate = itemsForCreate.map((i) => ({
      quantity: i.quantity,
      price: i.price,
      name: i.name,
      image: i.image,
      size: i.size,
      product: { connect: { id: i.productId } },
      ...(i.productItemId ? { productItem: { connect: { id: i.productItemId } } } : {}),
    }));

    const order = await prisma.order.create({
      data: {
        userId,
        token,
        totalAmount,
        status: 'PENDING',
        fullName,
        email,
        phone,
        address,
        comment,
        items: { create: itemsCreate },
      },
      select: { id: true, token: true },
    });

    const res = NextResponse.json({
      ok: true,
      success: true,
      orderId: order.id,
      token: order.token,
    });

    // 2) Устанавливаем cookie корректно
    try {
      res.cookies.set('order_id', String(order.id), { path: '/', maxAge: 1800, sameSite: 'lax' });
      res.cookies.set('orderId', String(order.id), { path: '/', maxAge: 1800, sameSite: 'lax' });
      res.cookies.set('pending_order_id', String(order.id), { path: '/', maxAge: 1800, sameSite: 'lax' });
      res.cookies.set('last_order_id', String(order.id), { path: '/', maxAge: 1800, sameSite: 'lax' });
      res.cookies.set('order_token', token, { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' });
    } catch {}

    return res;
  } catch (e: any) {
    console.error('[api.checkout] error', e?.message || e, e);
    return NextResponse.json(
      { ok: false, success: false, message: 'Server error' },
      { status: 500 },
    );
  }
}