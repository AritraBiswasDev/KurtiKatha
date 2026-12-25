import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { env } from '@/env';
import { logger } from './logger';

export const redis = new Redis({
  url: env.UPSTASH_REDIS_REST_URL,
  token: env.UPSTASH_REDIS_REST_TOKEN,
});

export const authLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '1 m'),
  prefix: 'kk:rl:auth',
  analytics: true,
});

export const pincodeLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(30, '1 m'),
  prefix: 'kk:rl:pincode',
  analytics: true,
});

export const invoiceLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(15, '1 m'),
  prefix: 'kk:rl:invoice',
  analytics: true,
});

export const checkoutLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '1 m'),
  prefix: 'kk:rl:checkout',
  analytics: true,
});

export const catalogLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(60, '1 m'),
  prefix: 'kk:rl:catalog',
  analytics: true,
});

export async function getClientIp(req?: Request): Promise<string> {
  if (req) {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) return forwarded.split(',')[0]?.trim() || '127.0.0.1';
    const realIp = req.headers.get('x-real-ip');
    if (realIp) return realIp.trim();
  }
  try {
    const hdrs = await headers();
    const forwarded = hdrs.get('x-forwarded-for');
    if (forwarded) return forwarded.split(',')[0]?.trim() || '127.0.0.1';
    return hdrs.get('x-real-ip')?.trim() || '127.0.0.1';
  } catch {
    return '127.0.0.1';
  }
}

export interface RateLimitResult {
  allowed: boolean;
  response: NextResponse | null;
  headers: Record<string, string>;
}

export async function enforceRateLimit(
  limiter: Ratelimit,
  identifier: string
): Promise<RateLimitResult> {
  try {
    const { success, limit, remaining, reset } = await limiter.limit(identifier);
    const retryAfterSec = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
    const rlHeaders = {
      'X-RateLimit-Limit': String(limit),
      'X-RateLimit-Remaining': String(remaining),
      'X-RateLimit-Reset': String(reset),
    };

    if (!success) {
      logger.warn({ identifier, limit, reset }, 'Rate limit exceeded');
      return {
        allowed: false,
        headers: rlHeaders,
        response: NextResponse.json(
          { error: 'Too many requests. Please wait a moment and try again.', code: 'RATE_LIMITED' },
          {
            status: 429,
            headers: {
              ...rlHeaders,
              'Retry-After': String(retryAfterSec),
            },
          }
        ),
      };
    }

    return { allowed: true, response: null, headers: rlHeaders };
  } catch (err) {
    // Log Redis outage without taking down core customer storefront requests
    logger.error({ err }, 'Upstash rate limiter unreachable; failing open');
    return { allowed: true, response: null, headers: {} };
  }
}
