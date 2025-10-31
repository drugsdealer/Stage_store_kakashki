import { hashSync } from "bcrypt";
import { prisma } from "./prisma-client";
import { categories, onesize, sizecl, sizes } from "./constant";

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

// Helper: attach multiple images to a product (supports Image or ProductImage model)
async function addImages(product: any, urls: string[]) {
  if (!urls?.length) return;

  const data = urls.map((url) => ({ url, productId: product.id }));
  const client: any = prisma as any;

  if (client.image?.createMany) {
    await client.image.createMany({ data });
    return;
  }
  if (client.productImage?.createMany) {
    await client.productImage.createMany({ data });
    return;
  }
  console.warn('[seed] Image model not found (Image/ProductImage). Skipping image seeding for product', product?.id);
}

async function up() {
  await prisma.user.createMany({
    data: [
      {
        fullName: "User Test",
        email: "user@test.ru",
        password: hashSync("111111", 10),
        verified: new Date(),
        role: "USER",
      },
      {
        fullName: "Admin Admin",
        email: "admin@test.ru",
        password: hashSync("111111", 10),
        verified: new Date(),
        role: "ADMIN",
      },
    ],
  });

  // --- seed promo codes ---
  const welcomePromo = await (prisma as any).promoCode.upsert({
    where: { code: 'WELCOME10' },
    update: {},
    create: {
      code: 'WELCOME10',
      description: 'Скидка 10% для новых клиентов',
      discountType: 'PERCENT',
      percentOff: 10,
      minSubtotal: 5000,
      isActive: true,
    },
  });

  const premiumPromo = await (prisma as any).promoCode.upsert({
    where: { code: 'PREMIUM1500' },
    update: {},
    create: {
      code: 'PREMIUM1500',
      description: '−1500 ₽ на премиум-товары',
      discountType: 'AMOUNT',
      amountOff: 1500,
      minSubtotal: 10000,
      isActive: true,
    },
  });

  // (опционально) одно тестовое погашение для пользователя #1, чтобы список «Использованные» не был пустым
  await (prisma as any).promoRedemption.create({
    data: {
      userId: 1,
      promoCodeId: welcomePromo.id,
    },
  });

  await prisma.category.createMany({ data: categories, skipDuplicates: true });
  await prisma.sizeCl.createMany({ data: sizecl, skipDuplicates: true });
  await prisma.size.createMany({ data: sizes, skipDuplicates: true });

  // Новые бренды
  await prisma.brand.createMany({
    data: [
      {
        name: "Nike",
        slug: "nike",
        logoUrl: "/img/brands/nike.png",
        description: "Американский бренд спортивной обуви и одежды",
        aboutLong: "Nike — один из самых узнаваемых брендов в мире, специализирующийся на спортивной экипировке и коллаборациях с известными спортсменами и артистами.",
        tags: ["Премиум", "Хит"],
        isFeatured: true,
      },
      {
        name: "Adidas",
        slug: "adidas",
        logoUrl: "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761176393/Adidas_Logo_Alternative_2_2_l0avvn.webp",
        description: "Немецкий бренд спортивной одежды",
        aboutLong: "Adidas — международный гигант в мире спорта и уличной моды, известный своими инновациями и знаковыми силуэтами.",
        tags: ["Премиум"],
        isFeatured: true,
      },
      {
        name: "Puma",
        slug: "puma",
        logoUrl: "/img/brands/puma.png",
        description: "Известный немецкий бренд спортивной одежды и обуви",
        aboutLong: "Puma — один из ведущих мировых брендов спортивной одежды, обуви и аксессуаров.",
        tags: [],
        isFeatured: false,
      },
      {
        name: "Reebok",
        slug: "reebok",
        logoUrl: "/img/brands/reebok.png",
        description: "Бренд спортивной одежды и обуви",
        aboutLong: "Reebok — глобальный бренд с богатой историей в производстве спортивной экипировки.",
        tags: [],
        isFeatured: false,
      },
      {
        name: "New Balance",
        slug: "new-balance",
        logoUrl: "/img/brands/newbalance.png",
        description: "Американский производитель спортивной обуви",
        aboutLong: "New Balance славится своим качеством и удобством спортивной обуви.",
        tags: [],
        isFeatured: false,
      },
      {
        name: "Chrome Hearts",
        slug: "chrome-hearts",
        logoUrl: "/img/brands/chromehearts.png",
        description: "Американский бренд ювелирных изделий и аксессуаров",
        aboutLong: "Chrome Hearts — культовый бренд, известный своими уникальными аксессуарами и ювелирными изделиями.",
        tags: [],
        isFeatured: false,
      },
      {
        name: "Stone Island",
        slug: "stone-island",
        logoUrl: "/img/brands/stoneisland.png",
        description: "Итальянский бренд одежды",
        aboutLong: "Stone Island — известен инновационным подходом к материалам и технологиям в производстве одежды.",
        tags: [],
        isFeatured: false,
      },
      {
        name: "Converse",
        slug: "converse",
        logoUrl: "/img/brands/converse.png",
        description: "Американский бренд обуви",
        aboutLong: "Converse — легендарный производитель кед и спортивной обуви.",
        tags: [],
        isFeatured: false,
      },
      {
        name: "Louis Vuitton",
        slug: "louis-vuitton",
        logoUrl: "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761174359/LV_khvkyh.svg",
        description: "Французский дом высокой моды",
        aboutLong: "Louis Vuitton — символ роскоши, стиля и элегантности. Дом моды, основанный в 1854 году, предлагает эксклюзивные аксессуары и одежду.",
        tags: ["Премиум", "Эксклюзив"],
        isFeatured: true,
      },
      {
        name: "Supreme",
        slug: "supreme",
        logoUrl: "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761176286/idiZv-aD8G_logos_qrn7qg.png",
        description: "Культовый бренд уличной моды из Нью-Йорка",
        aboutLong: "Supreme — король уличной культуры, известный своими лимитированными релизами и коллаборациями с Nike, Louis Vuitton и другими.",
        tags: ["Хит"],
        isFeatured: true,
      },
    ],
    skipDuplicates: true,
  });

  await prisma.brand.updateMany({
    where: { name: "Louis Vuitton" },
    data: {
      slug: "louis-vuitton",
      isFeatured: true,
      isPremium: true,
      logoUrl: "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761174359/LV_khvkyh.svg",
      description: "Французский дом высокой моды",
      aboutLong: "Louis Vuitton — символ роскоши, стиля и элегантности. Дом моды, основанный в 1854 году, предлагает эксклюзивные аксессуары и одежду.",
      tags: ["Премиум", "Эксклюзив"],
    },
  });

  // Backfill slug for any existing brands where it's empty
  const brandsWithoutSlug = await prisma.brand.findMany({
    where: { slug: '' },
  });
  if (brandsWithoutSlug.length) {
    await Promise.all(
      brandsWithoutSlug.map((b) =>
        prisma.brand.update({
          where: { id: b.id },
          data: { slug: slugify(b.name) },
        })
      )
    );
  }

  // Цвета
  await prisma.color.createMany({
    data: [
      { name: "Black" },
      { name: "White" },
      { name: "Red" },
      { name: "Blue" },
      { name: "Gray" },
      { name: "Green" },
    ],
    skipDuplicates: true,
  });

  // Получаем brandId и colorId для использования ниже
  const nike = await prisma.brand.findFirst({ where: { name: "Nike" } });
  const adidas = await prisma.brand.findFirst({ where: { name: "Adidas" } });
  const puma = await prisma.brand.findFirst({ where: { name: "Puma" } });
  const reebok = await prisma.brand.findFirst({ where: { name: "Reebok" } });
  const newBalance = await prisma.brand.findFirst({ where: { name: "New Balance" } });
  const louisVuitton = await prisma.brand.findFirst({ where: { name: "Louis Vuitton" } });
  const ChromeHearts = await prisma.brand.findFirst({ where: { name: "Chrome Hearts" } });
  const Supreme = await prisma.brand.findFirst({ where: { name: "Supreme" } });
  const StoneIsland = await prisma.brand.findFirst({ where: { name: "Stone Island" } });
  const Converse = await prisma.brand.findFirst({ where: { name: "Converse" } });

  const black = await prisma.color.findFirst({ where: { name: "Black" } });
  const white = await prisma.color.findFirst({ where: { name: "White" } });
  const red = await prisma.color.findFirst({ where: { name: "Red" } });
  const blue = await prisma.color.findFirst({ where: { name: "Blue" } });
  const gray = await prisma.color.findFirst({ where: { name: "Gray" } });
  const green = await prisma.color.findFirst({ where: { name: "Green" } });

  // Продукты с корректными брендами
  const product1 = await prisma.product.create({
    data: {
      name: "Jordan 1 Travis Scott",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1727089487/travis_ytdydd.jpg",
      available: true,
      gender: "unisex",
      categoryId: 1,
      sizeType: "SHOE",
      sizes: {
        connect: sizes.slice(0, 5).map((s) => ({ id: s.id })),
      },
      dewuSpuId: "1000438",
      brandId: nike?.id,      // Jordan — бренд Nike
      colorId: black?.id,
      price: 49000,
      oldPrice: 52000,
      badge: "EXCLUSIVE",
      premium: true,
      popularity: 500,
      subcategory: "sneakers",
      stock: 3,
    },
  });
  await addImages(product1, [
    "https://res.cloudinary.com/dc57mpiao/image/upload/v1727089487/travis_ytdydd.jpg",
    "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761081450/travis_side.jpg",
    "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761081450/travis_back.jpg",
  ]);

  const product2 = await prisma.product.create({
    data: {
      name: "Yeezy Boost 500",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1727089427/500_i35k6u.jpg",
      available: true,
      gender: "unisex",
      categoryId: 1,
      sizeType: "SHOE",
      sizes: {
        connect: sizes.slice(5, 10).map((s) => ({ id: s.id })),
      },
      dewuSpuId: "9551018",
      brandId: adidas?.id,    // Yeezy — Adidas
      colorId: white?.id,
      price: 15000,
      oldPrice: 18000,
      badge: "SALE",
      premium: false,
      popularity: 320,
      subcategory: "sneakers",
      stock: 5,
    },
  });
  await addImages(product2, [
    "https://res.cloudinary.com/dc57mpiao/image/upload/v1727089427/500_i35k6u.jpg",
    "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761081450/yeezy_side.jpg",
    "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761081450/yeezy_back.jpg",
  ]);

  const product3 = await prisma.product.create({
    data: {
      name: "Off-White x Nike Dunk",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1727089460/dunk3_u6y9lh.jpg",
      available: true,
      gender: "unisex",
      categoryId: 1,
      sizeType: "SHOE",
      sizes: {
        connect: sizes.slice(10, 22).map((s) => ({ id: s.id })),
      },
      dewuSpuId: "1058786",
      brandId: nike?.id,     // Dunk — Nike, в коллаборации с Off-White
      colorId: red?.id,
      price: 7990,
      oldPrice: 9990,
      badge: "HIT",
      premium: false,
      popularity: 450,
      subcategory: "sneakers",
      stock: 2,
    },
  });
  await addImages(product3, [
    "https://res.cloudinary.com/dc57mpiao/image/upload/v1727089460/dunk3_u6y9lh.jpg",
    "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761081450/dunk_side.jpg",
    "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761081450/dunk_top.jpg",
  ]);
  const product4 = await prisma.product.create({
    data: {
      name: "Толстовка False Perception",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1743805481/%D0%A1%D0%BD%D0%B8%D0%BC%D0%BE%D0%BA_%D1%8D%D0%BA%D1%80%D0%B0%D0%BD%D0%B0_2025-04-04_%D0%B2_15.58.33_owr932.png",
      available: true,
      gender: "unisex",
      categoryId: 2,
      sizeType: "CLOTH",
      sizeCls: {
        connect: sizecl.slice(0, 5).map((s) => ({ id: s.id })),
      },
      dewuSpuId: "1058449",
      brandId: puma?.id,     // заменил бренд на Puma
      colorId: black?.id,
      price: 4999.99,
      oldPrice: 6999.99,
      badge: "NEW",
      premium: false,
      popularity: 210,
      subcategory: "hoodie",
      stock: 4,
    },
  });
  await addImages(product4, [product4.imageUrl]);


  const product5 = await prisma.product.create({
    data: {
      name: "Толстовка Travis Scott MasterMind",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1727089470/mind_aqx327.png",
      available: true,
      gender: "unisex",
      categoryId: 2,
      sizeType: "CLOTH",
      sizeCls: {
        connect: sizecl.slice(0, 5).map((s) => ({ id: s.id })),
      },
      dewuSpuId: "1058449",
      brandId: adidas?.id,     
      colorId: white?.id,
      price: 7900,
      oldPrice: 8900,
      badge: "SALE",
      premium: false,
      popularity: 180,
      subcategory: "hoodie",
      stock: 6,
    },
  });
  await addImages(product5, [product5.imageUrl]);

  const product6 = await prisma.product.create({
    data: {
      name: "LV x Takashi Murakami pop-up",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1748100553/LV-x-TM-SUperflat-Panda-Cardholder_oat4tx.jpg",
      available: true,
      categoryId: 6,
      sizeType: "NONE",
      brandId: louisVuitton?.id, // бренд Louis Vuitton
      colorId: black?.id,
      price: 69000,
      oldPrice: 75000,
      badge: "EXCLUSIVE",
      premium: true,
      popularity: 150,
      subcategory: "cardholder",
      stock: 1,
    },
  });
  await addImages(product6, [product6.imageUrl]);

  const product7 = await prisma.product.create({
    data: {
      name: "Yeezy Boost 500",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1754860960/%D0%A1%D0%BD%D0%B8%D0%BC%D0%BE%D0%BA_%D1%8D%D0%BA%D1%80%D0%B0%D0%BD%D0%B0_2025-08-10_%D0%B2_15.29.55_dlwerd.png",
      available: true,
      gender: "unisex",
      categoryId: 1,
      sizeType: "SHOE",
      sizes: {
        connect: sizes.slice(10, 22).map((s) => ({ id: s.id })),
      },
      brandId: adidas?.id, 
      colorId: gray?.id,
      price: 18900,
      oldPrice: 21900,
      badge: "SALE",
      premium: false,
      popularity: 260,
      subcategory: "sneakers",
      stock: 5,
    },
  });
  await addImages(product7, [product7.imageUrl]);

  const product8 = await prisma.product.create({
    data: {
      name: "Jordan 1 Travis Scott",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1754864149/%D0%A1%D0%BD%D0%B8%D0%BC%D0%BE%D0%BA_%D1%8D%D0%BA%D1%80%D0%B0%D0%BD%D0%B0_2025-08-10_%D0%B2_16.27.28_c14deg.png",
      available: true,
      gender: "unisex",
      categoryId: 1,
      sizeType: "SHOE",
      sizes: {
        connect: sizes.slice(10, 22).map((s) => ({ id: s.id })),
      },
      brandId: nike?.id, 
      colorId: black?.id,
      price: 79000,
      oldPrice: 89000,
      badge: "EXCLUSIVE",
      premium: true,
      popularity: 400,
      subcategory: "sneakers",
      stock: 2,
    },
  });
  await addImages(product8, [
    "https://res.cloudinary.com/dc57mpiao/image/upload/v1754864149/%D0%A1%D0%BD%D0%B8%D0%BC%D0%BE%D0%BA_%D1%8D%D0%BA%D1%80%D0%B0%D0%BD%D0%B0_2025-08-10_%D0%B2_16.27.28_c14deg.png",
    "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761081450/jordan_side.jpg",
    "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761081450/jordan_outsole.jpg",
  ]);

  const product9 = await prisma.product.create({
    data: {
      name: "Yeezy Boost 350",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1727088798/3_qfjzul.jpg",
      available: true,
      gender: "unisex",
      categoryId: 1,
      sizeType: "SHOE",
      brandId: adidas?.id, 
      colorId: white?.id,
      price: 18700,
      oldPrice: 20900,
      badge: "SALE",
      premium: false,
      popularity: 340,
      subcategory: "sneakers",
      stock: 6,
    },
  });
  await addImages(product9, [product9.imageUrl]);

  const product10 = await prisma.product.create({
    data: {
      name: "Yeezy x Gosha Vultures",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1754864305/%D0%A1%D0%BD%D0%B8%D0%BC%D0%BE%D0%BA_%D1%8D%D0%BA%D1%80%D0%B0%D0%BD%D0%B0_2025-08-10_%D0%B2_16.30.57_x2deid.png",
      available: true,
      gender: "unisex",
      categoryId: 2,
      sizeType: "CLOTH",
      sizeCls: {
        connect: sizecl.slice(0, 5).map((s) => ({ id: s.id })),
      },
      brandId: adidas?.id, 
      colorId: white?.id,
      price: 4999.99,
      oldPrice: 5999.99,
      badge: "NEW",
      premium: false,
      popularity: 120,
      subcategory: "hoodie",
      stock: 3,
    },
  });
  await addImages(product10, [product10.imageUrl]);

  const product11 = await prisma.product.create({
    data: {
      name: "Рюкзак Carhartt",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1754860960/%D0%A1%D0%BD%D0%B8%D0%BC%D0%BE%D0%BA_%D1%8D%D0%BA%D1%80%D0%B0%D0%BD%D0%B0_2025-08-10_%D0%B2_15.27.37_fcp6jl.png",
      available: true,
      categoryId: 5,
      sizeType: "NONE",
      brandId: Converse?.id, 
      colorId: black?.id,
      price: 8600,
      oldPrice: 9600,
      badge: "HIT",
      premium: false,
      popularity: 110,
      subcategory: "backpack",
      stock: 7,
    },
  });
  await addImages(product11, [product11.imageUrl]);
  
  const product12 = await prisma.product.create({
    data: {
      name: "Louis Vuitton",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1754860961/%D0%A1%D0%BD%D0%B8%D0%BC%D0%BE%D0%BA_%D1%8D%D0%BA%D1%80%D0%B0%D0%BD%D0%B0_2025-08-10_%D0%B2_15.33.55_wualrp.png",
      available: true,
      categoryId: 5,
      sizeType: "NONE",
      brandId: louisVuitton?.id,
      colorId: black?.id,
      price: 290000,
      oldPrice: 310000,
      badge: "EXCLUSIVE",
      premium: true,
      popularity: 90,
      subcategory: "bag",
      stock: 1,
    },
  });
  await addImages(product12, [
    "https://res.cloudinary.com/dc57mpiao/image/upload/v1754860961/%D0%A1%D0%BD%D0%B8%D0%BC%D0%BE%D0%BA_%D1%8D%D0%BA%D1%80%D0%B0%D0%BD%D0%B0_2025-08-10_%D0%B2_15.33.55_wualrp.png",
    "https://res.cloudinary.com/dhufbfxcy/image/upload/v1761081347/%D0%A1%D0%BD%D0%B8%D0%BC%D0%BE%D0%BA_%D1%8D%D0%BA%D1%80%D0%B0%D0%BD%D0%B0_2025-10-22_%D0%B2_00.15.38_ksrwfi.png",
  ]);
  const product13 = await prisma.product.create({
    data: {
      name: "Духи Maison Margiela Replica",
      imageUrl: "https://res.cloudinary.com/dc57mpiao/image/upload/v1727108286/2024-09-23_19.17.04_jpnpnv.jpg",
      available: true,
      gender: "unisex",
      volume: 100,
      categoryId: 4,
      sizeType: "NONE",
      brandId: Supreme?.id, 
      colorId: black?.id,
      price: 7000,
      oldPrice: 9000,
      badge: "NEW",
      premium: false,
      popularity: 140,
      subcategory: "fragrance",
      stock: 10,
    },
  });
  await addImages(product13, [product13.imageUrl]);


  // ProductItems для обуви
  for (const size of sizes.slice(0, 5)) {
    await prisma.productItem.create({
      data: {
        productId: product1.id,
        sizeId: size.id,
        price: product9.price!,
      },
    });
  }

  for (const size of sizes.slice(0, 5)) {
    await prisma.productItem.create({
      data: {
        productId: product9.id,
        sizeId: size.id,
        price: product9.price!,
      },
    });
  }

  for (const size of sizes.slice(0, 5)) {
    await prisma.productItem.create({
      data: {
        productId: product8.id,
        sizeId: size.id,
        price: product8.price!,
      },
    });
  }

  for (const size of sizes.slice(5, 10)) {
    await prisma.productItem.create({
      data: {
        productId: product2.id,
        sizeId: size.id,
        price: product2.price!,
      },
    });
  }

  for (const size of sizes.slice(10, 22)) {
    await prisma.productItem.create({
      data: {
        productId: product3.id,
        sizeId: size.id,
        price: product3.price!,
      },
    });
  }


  // ProductItems для одежды
  for (const cl of sizecl.slice(0, 5)) {
    await prisma.productItem.create({
      data: {
        productId: product4.id,
        sizeClId: cl.id,
        price: product4.price!,
      },
    });
  }
  for (const cl of sizecl.slice(0, 5)) {
    await prisma.productItem.create({
      data: {
        productId: product10.id,
        sizeClId: cl.id,
        price: product10.price!,
      },
    });
  }

  for (const cl of sizecl.slice(0, 5)) {
    await prisma.productItem.create({
      data: {
        productId: product5.id,
        sizeClId: cl.id,
        price: product5.price!,
      },
    });
  }
   //ProductItems для аксессуаров и духов
  for (let i = 0; i < 5; i++) {
    await prisma.productItem.create({
      data: {
        productId: product6.id,
        price: product6.price!,
      },
    });
  }

  for (let i = 0; i < 5; i++) {
    await prisma.productItem.create({
      data: {
        productId: product7.id,
        price: product7.price!,
      },
    });
  }
  for (let i = 0; i < 5; i++) {
    await prisma.productItem.create({
      data: {
        productId: product13.id,
        price: product13.price!,
      },
    });
  }

  for (let i = 0; i < 5; i++) {
    await prisma.productItem.create({
      data: {
        productId: product11.id,
        price: product11.price!,
      },
    });
  }


  for (let i = 0; i < 5; i++) {
    await prisma.productItem.create({
      data: {
        productId: product12.id,
        price: product12.price!,
      },
    });
  }


  // Корзины
  await prisma.cart.createMany({
    data: [
      { userId: 1, totalAmount: 0, token: "123221" },
      { userId: 2, totalAmount: 0, token: "122321" },
    ],
  });

  // Товар в корзину
  const productItem1 = await prisma.productItem.findFirst({
    where: { productId: product1.id },
  });

  if (productItem1) {
    await prisma.cartItem.create({
      data: {
        cartId: 1,
        productItemId: productItem1.id,
        quantity: 2,
      },
    });
  }
}
async function down() {
  await prisma.$executeRaw`TRUNCATE TABLE "PromoRedemption" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "PromoCode" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "CartItem" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "Cart" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "ProductItem" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "Product" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "Color" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "Brand" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "Size" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "SizeCl" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "Category" RESTART IDENTITY CASCADE`;
  await prisma.$executeRaw`TRUNCATE TABLE "User" RESTART IDENTITY CASCADE`;
}

async function main() {
  try {
    await down();
    await up();
  } catch (e) {
    console.error(e);
  } finally {
    await prisma.$disconnect();
  }
}

main();