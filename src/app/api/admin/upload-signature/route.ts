import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { env } from '@/env';
import { authErrorResponse, requireAdmin } from '@/lib/auth-guard';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const maxDuration = 15;

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const uploadRequestSchema = z.object({
  mimeType: z.enum(ALLOWED_MIME_TYPES, {
    message: 'Only JPEG, PNG, and WebP images are permitted.',
  }),
  fileSizeBytes: z
    .number()
    .int()
    .positive()
    .max(MAX_UPLOAD_BYTES, 'Image exceeds maximum allowed size of 5 MB.'),
});

export async function POST(req: NextRequest) {
  try {
    const adminSession = await requireAdmin();

    const body: unknown = await req.json().catch(() => null);
    const parsed = uploadRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid upload metadata' },
        { status: 400 }
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'kurtikatha/products';
    const allowedFormats = 'jpg,jpeg,png,webp';

    // Cloudinary SHA-1 parameter signature (sorted keys)
    const paramsToSign = `allowed_formats=${allowedFormats}&folder=${folder}&timestamp=${timestamp}${env.CLOUDINARY_API_SECRET}`;
    const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

    logger.info(
      { adminId: adminSession.user.id, mimeType: parsed.data.mimeType, size: parsed.data.fileSizeBytes },
      'Issued signed Cloudinary upload URL'
    );

    return NextResponse.json(
      {
        uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`,
        cloudName: env.CLOUDINARY_CLOUD_NAME,
        apiKey: env.CLOUDINARY_API_KEY,
        timestamp,
        signature,
        folder,
        allowedFormats,
        maxFileSizeBytes: MAX_UPLOAD_BYTES,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (err) {
    const authRes = authErrorResponse(err);
    if (authRes) return authRes;
    logger.error({ err }, 'Failed to generate upload signature');
    return NextResponse.json({ error: 'Failed to generate upload signature' }, { status: 500 });
  }
}
