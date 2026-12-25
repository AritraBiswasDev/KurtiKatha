import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await db.execute(sql`SELECT 1`);
    return NextResponse.json(
      {
        status: 'ok',
        service: 'kurtikatha-v2',
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (err) {
    logger.error({ err }, 'Health check database probe failed');
    return NextResponse.json(
      {
        status: 'degraded',
        service: 'kurtikatha-v2',
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
