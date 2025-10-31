import { NextRequest, NextResponse } from "next/server";
import { redeemPromo, validatePromo } from "@/lib/promos";

function getUserIdFromRequest(req: NextRequest): number | undefined {
  try {
    const idFromHeader = req.headers.get("x-user-id") || req.headers.get("X-User-Id");
    if (idFromHeader) {
      const n = Number(idFromHeader);
      if (Number.isFinite(n)) return n;
    }
  } catch {}
  try {
    const idFromCookie = req.cookies.get("userId")?.value || req.cookies.get("uid")?.value;
    if (idFromCookie) {
      const n = Number(idFromCookie);
      if (Number.isFinite(n)) return n;
    }
  } catch {}
  return undefined;
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const code = String(body?.code || "");

  const userId = getUserIdFromRequest(req);
  if (!userId) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });

  // быстрая ревалидация
  const v = await validatePromo({ code, userId });
  if (!v.ok) return NextResponse.json(v, { status: 400 });
  if (v.alreadyUsed) return NextResponse.json({ ok: false, error: "Уже использован" }, { status: 400 });

  await redeemPromo(code, userId);
  return NextResponse.json({ ok: true });
}