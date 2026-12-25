import { NextRequest, NextResponse } from 'next/server';
import {
  checkPincodeServiceability,
  DelhiveryError,
  indianPincodeSchema,
} from '@/lib/delhivery';
import { enforceRateLimit, getClientIp, pincodeLimiter } from '@/lib/ratelimit';

export const runtime = 'nodejs';
export const maxDuration = 15;

export async function GET(req: NextRequest) {
  const ip = await getClientIp(req);
  const rl = await enforceRateLimit(pincodeLimiter, ip);
  if (!rl.allowed && rl.response) {
    return rl.response;
  }

  const rawPin = req.nextUrl.searchParams.get('pincode') ?? '';
  const parsed = indianPincodeSchema.safeParse(rawPin);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid 6-digit Indian pincode' },
      { status: 400, headers: rl.headers }
    );
  }

  try {
    const result = await checkPincodeServiceability(parsed.data);
    return NextResponse.json(result, {
      status: 200,
      headers: {
        ...rl.headers,
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (err) {
    if (err instanceof DelhiveryError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode, headers: rl.headers }
      );
    }
    return NextResponse.json(
      { error: 'Unable to check pincode serviceability right now.' },
      { status: 500, headers: rl.headers }
    );
  }
}
