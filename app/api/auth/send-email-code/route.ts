// app/api/auth/send-email-code/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '../../../../prisma/prisma-client';

export const runtime = 'nodejs';

function generateCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString(); // 6 digits
}

export async function POST(req: Request) {
  try {
    const { email } = await req.json();
    if (!email) {
      return NextResponse.json({ success: false, message: 'Email обязателен' }, { status: 400 });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    
    const user = await prisma.user.upsert({
      where: { email: normalizedEmail },
      update: {},
      create: {
        email: normalizedEmail,
        fullName: '',
        password: '',
        role: 'USER' as any,
        // verified у тебя типа Date (не nullable) — ставим минимальную дату, означающую «ещё не подтверждён»
        verified: new Date(0),
      },
    });

    const code = generateCode();

    // Сохраняем/обновляем код в отдельной таблице VerificationCode, связанной по userId
    await prisma.verificationCode.upsert({
      where: { userId: user.id },
      update: { code, createdAt: new Date() },
      create: { userId: user.id, code },
    });

    // Здесь можно интегрировать реальную отправку письма.
    console.log('[send-email-code] code for', normalizedEmail, ':', code);

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error('[send-email-code] error', e);
    return NextResponse.json({ success: false, message: 'Ошибка сервера' }, { status: 500 });
  }
}