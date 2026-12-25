import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const STATE_CODE_REGEX = /^(0[1-9]|[12][0-9]|3[0-8])$/;
const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

export const env = createEnv({
  server: {
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.string().url('DATABASE_URL must be a valid PostgreSQL connection URL'),

    // Better Auth
    BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
    BETTER_AUTH_URL: z.string().url(),
    GOOGLE_CLIENT_ID: z.string().min(1),
    GOOGLE_CLIENT_SECRET: z.string().min(1),

    // Upstash Redis
    UPSTASH_REDIS_REST_URL: z.string().url(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1),

    // Media Storage (Cloudinary)
    CLOUDINARY_CLOUD_NAME: z.string().min(1),
    CLOUDINARY_API_KEY: z.string().min(1),
    CLOUDINARY_API_SECRET: z.string().min(1),

    // Razorpay
    RAZORPAY_KEY_ID: z.string().min(1),
    RAZORPAY_KEY_SECRET: z.string().min(1),
    RAZORPAY_WEBHOOK_SECRET: z.string().min(8),

    // Delhivery B2C Express
    DELHIVERY_ENV: z.enum(['staging', 'production']).default('staging'),
    DELHIVERY_API_TOKEN: z.string().min(1),
    DELHIVERY_ORIGIN_PINCODE: z.string().regex(PINCODE_REGEX, 'Must be a valid 6-digit Indian pincode'),
    DELHIVERY_PICKUP_WAREHOUSE: z.string().min(2),
    DELHIVERY_WEBHOOK_SECRET: z.string().min(16, 'DELHIVERY_WEBHOOK_SECRET must be at least 16 characters'),

    // Store Legal & Indian GST Identity
    STORE_LEGAL_NAME: z.string().min(2),
    STORE_GSTIN: z
      .string()
      .regex(GSTIN_REGEX, 'STORE_GSTIN must be a valid 15-character Indian GSTIN'),
    STORE_REGISTERED_ADDRESS: z.string().min(5),
    STORE_GST_STATE_CODE: z
      .string()
      .regex(STATE_CODE_REGEX, 'STORE_GST_STATE_CODE must be a valid 2-digit GST state code (01-38)'),
    INVOICE_PREFIX: z
      .string()
      .regex(/^[A-Z0-9-]{2,10}$/, 'INVOICE_PREFIX must be 2-10 uppercase alphanumeric characters')
      .default('KK'),
    APPAREL_GST_THRESHOLD_PAISE: z.coerce.number().int().positive().default(100_000),
  },

  client: {
    NEXT_PUBLIC_APP_URL: z.string().url(),
    NEXT_PUBLIC_RAZORPAY_KEY_ID: z.string().min(1),
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: z.string().min(1),
  },

  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
    DELHIVERY_ENV: process.env.DELHIVERY_ENV,
    DELHIVERY_API_TOKEN: process.env.DELHIVERY_API_TOKEN,
    DELHIVERY_ORIGIN_PINCODE: process.env.DELHIVERY_ORIGIN_PINCODE,
    DELHIVERY_PICKUP_WAREHOUSE: process.env.DELHIVERY_PICKUP_WAREHOUSE,
    DELHIVERY_WEBHOOK_SECRET: process.env.DELHIVERY_WEBHOOK_SECRET,
    STORE_LEGAL_NAME: process.env.STORE_LEGAL_NAME,
    STORE_GSTIN: process.env.STORE_GSTIN,
    STORE_REGISTERED_ADDRESS: process.env.STORE_REGISTERED_ADDRESS,
    STORE_GST_STATE_CODE: process.env.STORE_GST_STATE_CODE,
    INVOICE_PREFIX: process.env.INVOICE_PREFIX,
    APPAREL_GST_THRESHOLD_PAISE: process.env.APPAREL_GST_THRESHOLD_PAISE,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_RAZORPAY_KEY_ID: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  },

  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  emptyStringAsUndefined: true,
});

// Cross-field GSTIN state code verification on server startup
if (typeof window === 'undefined' && !process.env.SKIP_ENV_VALIDATION) {
  if (!env.STORE_GSTIN.startsWith(env.STORE_GST_STATE_CODE)) {
    throw new Error(
      `Invalid GST configuration: STORE_GSTIN (${env.STORE_GSTIN}) does not start with STORE_GST_STATE_CODE (${env.STORE_GST_STATE_CODE})`
    );
  }
}
