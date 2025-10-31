import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

// отключаем кэш
export const revalidate = 0;

/**
 * GET /api/products/[id]
 * Возвращает один товар по id + нормализованный список вариантов (ProductItem).
 */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await ctx.params;
    const productId = Number(id);

    if (!Number.isFinite(productId) || productId <= 0) {
      return NextResponse.json(
        { success: false, message: "Invalid product id" },
        { status: 400 }
      );
    }

    // Базовый товар (минимальный набор полей — без жёстких связей, чтобы не падать, если какие-то relation'ы отсутствуют)
    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: {
        brand: true,
        category: true,
        color: true,
        sizes: true,
      },
    });

    if (!product) {
      return NextResponse.json(
        { success: false, message: "Product not found" },
        { status: 404 }
      );
    }

    // Соберём изображения из возможных мест (imageUrl, массив images, таблица ProductImage)
    const imgs: string[] = [];
    const pAny = product as any;

    if (pAny?.imageUrl) imgs.push(pAny.imageUrl);
    if (Array.isArray(pAny?.images)) imgs.push(...pAny.images);

    try {
      const anyPrisma = prisma as any;
      if (anyPrisma?.productImage?.findMany) {
        const rows = await anyPrisma.productImage.findMany({
          where: { productId },
          select: { url: true },
        });
        if (Array.isArray(rows)) {
          imgs.push(...rows.map((r: any) => r?.url).filter(Boolean));
        }
      }
    } catch {
      // игнорируем, если модели нет/упала
    }

    const images = Array.from(new Set(imgs.filter(Boolean)));

    // 1) Пытаемся вытащить варианты (ProductItem) напрямую из модели
    //    через client-прослойку. Поддерживаем разные типы size-сущностей.
    let rawItems: any[] = [];
    try {
      const anyPrisma = prisma as any;
      if (anyPrisma?.productItem?.findMany) {
        rawItems = await anyPrisma.productItem.findMany({
          where: { productId },
          include: {
            size:    { select: { label: true } },
            sizeCl:  { select: { label: true } },
            oneSize: { select: { label: true } },
          },
        });
      }
    } catch {
      // нет модели/связей — оставим пустым
      rawItems = [];
    }

    // Нормализуем варианты в единый формат, удобный фронту
    const normalizedItems = (rawItems ?? []).map((v: any) => ({
      id: v?.id,
      sizeLabel:
        v?.sizeLabel ??
        v?.size?.label ??
        v?.sizeCl?.label ??
        v?.oneSize?.label ??
        null,
    })).filter((x: any) => x && Number.isFinite(Number(x.id)));

    // Нормализованный ответ для фронта
    const normalized = {
      id: product.id,
      name: pAny?.name ?? "",
      price: pAny?.price ?? null,
      oldPrice: pAny?.oldPrice ?? null,
      description: pAny?.description ?? null,
      imageUrl: pAny?.imageUrl ?? null,
      brand: product.brand?.name ?? null,
      brandLogo: product.brand?.logoUrl ?? null,
      images,
      sizeType: pAny?.sizeType ?? null,
      brandId: pAny?.brandId ?? null,
      colorId: pAny?.colorId ?? null,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
      // важно: всегда возвращаем items, чтобы Checkout мог сопоставить productItemId
      items: normalizedItems,
    };

    // Для обратной совместимости вернём дубли в верхних полях
    return NextResponse.json(
      {
        success: true,
        product: normalized,
        items: normalizedItems,
        productItems: normalizedItems,
      },
      { status: 200 }
    );
  } catch (e) {
    console.error("[api.products.[id]] error:", e);
    return NextResponse.json(
      { success: false, message: "Server error" },
      { status: 500 }
    );
  }
}