import { NextRequest, NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { addresses } from '@/db/schema';
import { authErrorResponse, requireAuth } from '@/lib/auth-guard';
import { addressInputSchema } from '@/lib/order-service';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const session = await requireAuth();
    const list = await db
      .select()
      .from(addresses)
      .where(eq(addresses.userId, session.user.id))
      .orderBy(desc(addresses.isDefault));

    return NextResponse.json({ addresses: list }, { status: 200 });
  } catch (err) {
    const authRes = authErrorResponse(err);
    if (authRes) return authRes;
    logger.error({ err }, 'Failed to fetch user addresses');
    return NextResponse.json({ error: 'Unable to fetch addresses' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth();
    const body: unknown = await req.json().catch(() => null);
    const parsed = addressInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid address input' },
        { status: 400 }
      );
    }

    const created = await db.transaction(async (tx) => {
      if (parsed.data.isDefault) {
        await tx
          .update(addresses)
          .set({ isDefault: false })
          .where(eq(addresses.userId, session.user.id));
      }

      const [row] = await tx
        .insert(addresses)
        .values({
          userId: session.user.id,
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          line1: parsed.data.line1,
          line2: parsed.data.line2 ?? null,
          city: parsed.data.city,
          state: parsed.data.state,
          stateCode: parsed.data.stateCode,
          pincode: parsed.data.pincode,
          isDefault: parsed.data.isDefault,
        })
        .returning();

      return row;
    });

    return NextResponse.json({ address: created }, { status: 201 });
  } catch (err) {
    const authRes = authErrorResponse(err);
    if (authRes) return authRes;
    logger.error({ err }, 'Failed to save user address');
    return NextResponse.json({ error: 'Unable to save address' }, { status: 500 });
  }
}
