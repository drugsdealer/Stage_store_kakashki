import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic"; // отключаем кеш на всякий случай

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const idParam = url.searchParams.get("id");

    // ----------------------------------------------------
    // DETAIL: /api/products?id=123
    // ----------------------------------------------------
    if (idParam) {
      const idNum = Number(idParam);
      if (!Number.isFinite(idNum) || idNum <= 0) {
        return NextResponse.json(
          { success: false, message: "Invalid id" },
          { status: 400 }
        );
      }

      const item = await prisma.product.findUnique({
        where: { id: idNum },
        include: {
          brand: true,
          category: true,
          color: true,
          sizes: true,
        },
      });

      if (!item) {
        return NextResponse.json(
          { success: false, message: "Not found" },
          { status: 404 }
        );
      }

      // Пытаемся подтянуть связанные изображения, если таблица существует
      let relImages: string[] = [];
      try {
        const maybePI = (prisma as any)?.productImage;
        if (maybePI?.findMany) {
          const imgs = await maybePI.findMany({
            where: { productId: item.id },
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            select: { url: true },
          });
          relImages = Array.isArray(imgs) ? imgs.map((i: any) => i.url).filter(Boolean) : [];
        }
      } catch (e) {
        // не критично — просто fallback
        console.warn("[api.products] no productImage relation (detail)", e);
      }

      const imageUrl = item.imageUrl || relImages[0] || "/img/placeholder.png";

      // Собираем унифицированный объект под UI
      const product = {
        id: item.id,
        name: item.name,
        price: Number(item.price ?? 0),
        oldPrice: null as number | null, // если столбца нет — отдаём null
        description: item.description ?? "",
        category:
          (item as any)?.categorySlug ||
          (item.sizeType === "SHOE" ? "shoes" : "clothing"),
        images: relImages.length ? relImages : [imageUrl],
        imageUrl,
        brand: item.brand?.name ?? null,
        brandLogo: item.brand?.logoUrl ?? null,
        gender: item.gender ?? null,
        premium: Boolean(item.premium),
        sizes: item.sizes ?? null,
      };

      return NextResponse.json({ success: true, product }, { status: 200 });
    }

    // ----------------------------------------------------
    // LIST: /api/products[?take=...]
    // ----------------------------------------------------
    const takeRaw = url.searchParams.get("take");
    let take = 120;
    if (takeRaw) {
      const t = Number(takeRaw);
      take = Number.isFinite(t) && t > 0 ? Math.min(t, 200) : 120;
    }

    const rows = await prisma.product.findMany({
      orderBy: { createdAt: "desc" },
      take,
      include: {
        brand: true,
        category: true,
        color: true,
      },
    });

    // Подтягиваем фото из связанной таблицы, если она есть
    const imagesByProductId: Record<number, string[]> = {};
    try {
      const maybePI = (prisma as any)?.productImage;
      if (maybePI?.findMany && rows.length) {
        const ids = rows.map((r) => r.id);
        const imgs = await maybePI.findMany({
          where: { productId: { in: ids } },
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
          select: { productId: true, url: true },
        });
        for (const i of imgs) {
          if (!imagesByProductId[i.productId]) imagesByProductId[i.productId] = [];
          imagesByProductId[i.productId].push(i.url);
        }
      }
    } catch (e) {
      console.warn("[api.products] no productImage relation (list)", e);
    }

    const products = rows.map((p: any) => {
      const rel = imagesByProductId[p.id] || [];
      const images = rel.length ? rel : (p.imageUrl ? [p.imageUrl] : []);
      return {
        id: p.id,
        name: p.name,
        price: Number(p.price ?? 0),
        oldPrice: null as number | null, // нет — отдаём null
        categoryId: p.categoryId,
        createdAt: p.createdAt,
        images,
        imageUrl: images[0] || "/img/placeholder.png",
        category:
          (p as any)?.categorySlug ||
          ((p as any)?.sizeType === "SHOES" ? "shoes" : "clothing"),
        premium: Boolean((p as any)?.premium),
        brand: (p as any)?.brand?.name ?? null,
        brandLogo: (p as any)?.brand?.logoUrl ?? null,
        gender: (p as any)?.gender ?? null,
      };
    });

    return NextResponse.json({ success: true, products }, { status: 200 });
  } catch (e) {
    console.error("[api.products] GET error", e);
    // Отдаём 500 и простой ответ, чтобы фронт не падал на парсинге
    return NextResponse.json({ success: false, message: "Server error", products: [] }, { status: 500 });
  }
}