import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cookies, headers } from "next/headers";

/**
 * Получить next-auth сессию (если используется next-auth).
 */
export async function getAuthSession() {
  return await getServerSession(authOptions as any);
}

/**
 * Аккуратно парсим возможный JSON/номер в строке.
 */
function parseIdLike(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  try {
    // сначала пробуем как есть
    const str = String(raw).trim();
    if (!str) return null;

    // если это число
    const asNum = Number(str);
    if (Number.isFinite(asNum)) return asNum;

    // пробуем decodeURIComponent + JSON
    const decoded = decodeURIComponent(str);
    try {
      const obj = JSON.parse(decoded);
      // популярные ключи
      const guess =
        (obj && (obj.id ?? obj.userId ?? obj.uid ?? obj.user?.id)) ?? null;
      const n = Number(guess);
      return Number.isFinite(n) ? n : null;
    } catch {
      // возможно это сразу JSON
      const obj = JSON.parse(str);
      const guess =
        (obj && (obj.id ?? obj.userId ?? obj.uid ?? obj.user?.id)) ?? null;
      const n = Number(guess);
      return Number.isFinite(n) ? n : null;
    }
  } catch {
    return null;
  }
}

/**
 * Достаём guest token из кук/заголовков.
 */
export async function getGuestToken(): Promise<string | undefined> {
  // cookies() может вернуть промис в ряде сред — нормализуем.
  const maybe = cookies() as any;
  const jar = typeof maybe?.then === "function" ? await maybe : maybe;

  // приоритетные имена куки
  const cookieNames = [
    "guest_order_token",
    "order_token",
    "guestToken",
    "orderToken",
    "token",
  ];

  for (const name of cookieNames) {
    const val = jar?.get?.(name)?.value;
    if (val) return val;
  }

  // попробуем заголовки
  const maybeH = headers() as any;
  const h = typeof maybeH?.then === "function" ? await maybeH : maybeH;
  const hdrKeys = ["x-guest-token", "x-order-token", "x-token"];
  for (const key of hdrKeys) {
    const v = h.get(key);
    if (v) return v;
  }

  // Authorization: Bearer <token>
  const auth = h.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }

  return undefined;
}

/**
 * Универсально достаёт числовой userId из:
 * 1) next-auth (если подключён)
 * 2) httpOnly-кук (несколько популярных имён + JSON в одной куке)
 * 3) заголовков (на случай SSR-прокси/дебага)
 */
export async function getUserIdFromRequest(): Promise<number | null> {
  // 1) next-auth
  try {
    const session = await getServerSession(authOptions as any);
    // подстраховка на случай иной структуры user
    // @ts-ignore
    const sid = session?.user?.id ?? session?.id;
    if (sid !== undefined && sid !== null) {
      const n = Number(sid);
      if (Number.isFinite(n)) return n;
    }
  } catch {}

  // 2) кастомные httpOnly-куки
  try {
    const maybe = cookies() as any;
    const jar = typeof maybe?.then === "function" ? await maybe : maybe;

    // возможные варианты названий
    const candidates = [
      "session_user_id",
      "sessionUserId",
      "userId",
      "user_id",
      "uid",
      "auth_user_id",
      "auth_user",
      "session", // может быть JSON
    ];

    for (const name of candidates) {
      const val = jar?.get?.(name)?.value;
      const n = parseIdLike(val);
      if (n !== null) return n;
    }
  } catch {}

  // 3) заголовки (для SSR/прокси/дебага)
  try {
    const maybeH = headers() as any;
    const h = typeof maybeH?.then === "function" ? await maybeH : maybeH;
    const hdrCandidates = ["x-user-id", "x-uid", "x-user"];
    for (const key of hdrCandidates) {
      const n = parseIdLike(h.get(key));
      if (n !== null) return n;
    }
  } catch {}

  return null;
}

/**
 * Удобный комбайн: кто смотрит (юзер/гость).
 */
export async function getViewerIdentity() {
  const userId = await getUserIdFromRequest();
  const guestToken = await getGuestToken();
  return { userId, guestToken };
}