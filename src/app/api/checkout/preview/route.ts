import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authErrorResponse, requireAuth } from '@/lib/auth-guard';
import { DelhiveryError } from '@/lib/delhivery';
import {
  addressInputSchema,
  checkoutItemSchema,
  CheckoutValidationError,
  computeServerCheckoutSummary,
  resolveCheckoutAddress,
} from '@/lib/order-service';
import { checkoutLimiter, enforceRateLimit } from '@/lib/ratelimit';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const maxDuration = 30;

const previewRequestSchema = z.object({
  items: z.array(checkoutItemSchema).min(1),
  addressId: z.string().uuid().optional(),
  address: addressInputSchema.optional(),
  shippingMode: z.enum(['EXPRESS', 'SURFACE']).optional().default('EXPRESS'),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth();
    const rl = await enforceRateLimit(checkoutLimiter, `preview:${session.user.id}`);
    if (!rl.allowed && rl.response) {
      return rl.response;
    }

    const body: unknown = await req.json().catch(() => null);
    const parsed = previewRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid checkout preview payload' },
        { status: 400, headers: rl.headers }
      );
    }

    const address = await resolveCheckoutAddress({
      userId: session.user.id,
      addressId: parsed.data.addressId,
      addressInput: parsed.data.address,
    });

    const summary = await computeServerCheckoutSummary({
      items: parsed.data.items,
      address,
      shippingMode: parsed.data.shippingMode,
    });

    return NextResponse.json(
      {
        gst: summary.gst,
        codEligible: summary.pincodeInfo.cod,
        estimatedDays: summary.pincodeInfo.estimatedDays,
        freeShippingApplied: summary.freeShippingApplied,
      },
      { status: 200, headers: rl.headers }
    );
  } catch (err) {
    const authRes = authErrorResponse(err);
    if (authRes) return authRes;
    if (err instanceof CheckoutValidationError || err instanceof DelhiveryError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    logger.error({ err }, 'Checkout preview failed');
    return NextResponse.json({ error: 'Unable to calculate checkout summary' }, { status: 500 });
  }
}
