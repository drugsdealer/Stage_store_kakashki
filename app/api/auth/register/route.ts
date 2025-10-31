import { NextResponse } from 'next/server';
export const runtime = 'nodejs';

import { prisma } from '../../../../prisma/prisma-client';
import bcrypt from 'bcryptjs';
import { setSession, attachUiCookies } from '../../_utils/session';

/**
 * Email+Password registration (direct, without OTP).
 * - normalizes email to lowercase
 * - checks for existing user (case-insensitive)
 * - hashes password with bcrypt
 * - creates a user record in Prisma
 * - sets unified auth session cookie and UI cookies
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({} as any));
    const rawEmail: string = body?.email ?? '';
    const password: string = body?.password ?? '';
    const nameInput: string = body?.name ?? body?.fullName ?? '';

    const email = rawEmail.trim().toLowerCase();
    const fullName = (nameInput || '').toString().trim() || 'Не указано';

    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { success: false, message: 'Некорректный email' },
        { status: 400 }
      );
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return NextResponse.json(
        { success: false, message: 'Пароль слишком короткий' },
        { status: 400 }
      );
    }

    // check existing (case-insensitive)
    const existing = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, message: 'Пользователь с таким email уже существует' },
        { status: 400 }
      );
    }

    const hash = await bcrypt.hash(password, 10);

    const created = await prisma.user.create({
      data: {
        email,
        fullName,
        password: hash,
        verified: new Date(), // помечаем как подтверждённого при прямой регистрации (подходит вашей схеме)
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        createdAt: true,
      },
    });

    // Создаём сессию и UI-куки
    await setSession(created.id);
    const res = NextResponse.json({ success: true, user: created }, { status: 200 });
    attachUiCookies(res, { id: created.id, email: created.email, fullName: created.fullName });
    return res;
  } catch (e) {
    console.error('[REGISTER] exception', e);
    return NextResponse.json(
      { success: false, message: 'Ошибка регистрации' },
      { status: 500 }
    );
  }
}