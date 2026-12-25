import { NextRequest } from 'next/server';
import { toNextJsHandler } from 'better-auth/next-js';
import { auth } from '@/lib/auth';
import { authLimiter, enforceRateLimit, getClientIp } from '@/lib/ratelimit';

export const runtime = 'nodejs';
export const maxDuration = 30;

const handler = toNextJsHandler(auth);

export const GET = handler.GET;

export async function POST(req: NextRequest) {
  const ip = await getClientIp(req);
  const rl = await enforceRateLimit(authLimiter, ip);
  if (!rl.allowed && rl.response) {
    return rl.response;
  }
  return handler.POST(req);
}
