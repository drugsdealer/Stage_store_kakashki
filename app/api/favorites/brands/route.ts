// app/api/favorites/brands/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ---- helpers ----
function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const escaped = name.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
  const m = cookieHeader.match(new RegExp('(?:^|;\\s*)' + escaped + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}

function readReqCookie(req: NextRequest, name: string): string | null {
  try {
    // NextRequest in route handlers exposes cookies()
    const v = (req as any).cookies?.get?.(name)?.value;
    return v ?? null;
  } catch {
    return null;
  }
}

function readAuthUserId(h: Headers): number | null {
  const auth = h.get('authorization');
  if (!auth) return null;
  // Support: "Bearer 123", "User 123", "user 123"
  const m = auth.match(/^(?:Bearer|User)\s+(\d+)$/i);
  return m ? parseInt(m[1], 10) : null;
}

/**
 * Extract userId from (priority):
 * 1) body.userId
 * 2) request headers: Authorization Bearer/User, x-user-id / x-userid / x-uid
 * 3) cookies: userId / uid / userid
 */
function getUserId(req: NextRequest, body?: any): number | null {
  // 1) body.userId
  if (body?.userId && /^\d+$/.test(String(body.userId))) {
    return parseInt(String(body.userId), 10);
  }

  const h = req.headers;

  // 2) Authorization header (Bearer 123 / User 123)
  const authId = readAuthUserId(h);
  if (authId) return authId;

  // 3) explicit headers
  const headerId = h.get('x-user-id') || h.get('x-userid') || h.get('x-uid');
  if (headerId && /^\d+$/.test(headerId)) return parseInt(headerId, 10);

  // 4) cookies via NextRequest.cookies
  const directCookieId =
    readReqCookie(req, 'userId') || readReqCookie(req, 'uid') || readReqCookie(req, 'userid');
  if (directCookieId && /^\d+$/.test(directCookieId)) return parseInt(directCookieId, 10);

  // 5) cookie header fallback (works in both node/edge)
  const cookieHeader = h.get('cookie') || '';
  const cookieId =
    readCookie(cookieHeader, 'userId') ||
    readCookie(cookieHeader, 'uid') ||
    readCookie(cookieHeader, 'userid');
  if (cookieId && /^\d+$/.test(cookieId)) return parseInt(cookieId, 10);

  return null;
}

// ---- GET: list favorite brands for current user ----
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const qsUser = url.searchParams.get('userId');
  const uid =
    (qsUser && /^\d+$/.test(qsUser) ? parseInt(qsUser, 10) : null) ??
    getUserId(req);

  if (!uid) {
    // не авторизован — вернём пусто (клиент сам подставит localStorage)
    return NextResponse.json({ items: [] }, {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
      },
    });
  }

  const rows = await prisma.favoriteBrand.findMany({
    where: { userId: uid },
    select: {
      brand: {
        select: {
          slug: true,
          name: true,
          logoUrl: true,
          description: true,
          isPremium: true,
          isOfficialBrand: true,
          tags: true,
        },
      },
    },
  });

  const items = rows.map((r) => r.brand);
  return NextResponse.json({ items }, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
    },
  });
}

// ---- POST: add/remove favorite brand ----
export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    // ignore
  }

  const slug: string = typeof body.slug === 'string' ? body.slug : '';
  const action: 'add' | 'remove' = body.action === 'remove' ? 'remove' : 'add';

  if (!slug) {
    return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } });
  }

  const uid = getUserId(req, body);
  if (!uid) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401, headers: { 'Access-Control-Allow-Origin': '*' } });
  }

  const brand = await prisma.brand.findUnique({ where: { slug } });
  if (!brand) {
    return NextResponse.json({ ok: false, error: 'brand_not_found' }, { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
  }

  if (action === 'add') {
    await prisma.favoriteBrand.upsert({
      where: { uniq_user_brand: { userId: uid, brandId: brand.id } }, // имя композитного уникального индекса в Prisma
      update: {},
      create: { userId: uid, brandId: brand.id },
    });
  } else {
    await prisma.favoriteBrand.deleteMany({
      where: { userId: uid, brandId: brand.id },
    });
  }

  return NextResponse.json({ ok: true }, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
    },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Id, X-Userid, X-Uid',
      'Access-Control-Max-Age': '86400',
    },
  });
}