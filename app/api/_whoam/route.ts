import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getUserIdFromRequest } from "@/lib/session";

export async function GET() {
  // универсально достаём cookies независимо от типа
  const maybe = cookies() as any;
  const jar = typeof maybe?.then === "function" ? await maybe : maybe;
  const all = jar?.getAll?.() ?? [];

  const uid = await getUserIdFromRequest();

  return NextResponse.json({
    uid,
    cookies: all.map((c: any) => ({
      name: c.name,
      value: c.value,
      httpOnly: c.httpOnly,
      sameSite: c.sameSite,
      path: c.path,
      secure: c.secure,
    })),
  });
}