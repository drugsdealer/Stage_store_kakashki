import { NextResponse } from 'next/server';

type AuditRecord = {
  timestamp: string;
  action: string;
  user: string;
  details?: Record<string, any>;
};

// Простое in-memory хранилище (при перезапуске сервера очищается)
const auditLog: AuditRecord[] = [];

// POST — добавление записи в журнал
export async function POST(req: Request) {
  try {
    const body = await req.json();

    if (!body.action) {
      return NextResponse.json({ success: false, message: 'Не указано действие' }, { status: 400 });
    }

    const user = body.user || 'unknown';

    const record: AuditRecord = {
      timestamp: new Date().toISOString(),
      action: body.action,
      user,
      details: body.details || {},
    };

    auditLog.push(record);

    return NextResponse.json({ success: true, record });
  } catch (error) {
    console.error('[audit.POST] error', error);
    return NextResponse.json({ success: false, message: 'Ошибка при записи аудита' }, { status: 500 });
  }
}

// GET — просмотр всех записей (например, для админки)
export async function GET() {
  return NextResponse.json({ success: true, audit: auditLog });
}