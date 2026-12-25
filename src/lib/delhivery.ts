import { z } from 'zod';
import { env } from '@/env';
import { logger } from './logger';
import { redis } from './ratelimit';
import type { TrackingScan } from '@/db/schema';

const PINCODE_CACHE_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const RATE_CACHE_TTL_SECONDS = 60 * 60 * 6; // 6 hours
export const FREE_SHIPPING_THRESHOLD_PAISE = 99_900; // ₹999

export const indianPincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, 'Please enter a valid 6-digit Indian pincode');

const delhiveryPostalCodeSchema = z.object({
  pin: z.union([z.number(), z.string()]).optional(),
  city: z.string().optional().default(''),
  district: z.string().optional().default(''),
  state_code: z.string().optional().default(''),
  pre_paid: z.string().optional().default('N'),
  cash: z.string().optional().default('N'),
  cod: z.string().optional().default('N'),
  pickup: z.string().optional().default('N'),
  is_oda: z.string().optional().default('N'),
  remarks: z.string().optional().default(''),
});

const delhiveryPincodeResponseSchema = z.object({
  delivery_codes: z
    .array(
      z.object({
        postal_code: delhiveryPostalCodeSchema,
      })
    )
    .default([]),
});

const delhiveryRateItemSchema = z.object({
  total_amount: z.coerce.number().nonnegative(),
  gross_amount: z.coerce.number().nonnegative().optional(),
  charged_weight: z.coerce.number().nonnegative().optional(),
});

const delhiveryRateResponseSchema = z.array(delhiveryRateItemSchema).min(1);

const delhiveryManifestResponseSchema = z.object({
  success: z.boolean().optional(),
  packages: z
    .array(
      z.object({
        waybill: z.string().min(1),
        status: z.string().optional().default('Success'),
        remarks: z.array(z.string()).optional().default([]),
      })
    )
    .optional()
    .default([]),
  rmk: z.string().optional(),
});

const delhiveryTrackingResponseSchema = z.object({
  ShipmentData: z
    .array(
      z.object({
        Shipment: z.object({
          AWB: z.string().optional(),
          Status: z
            .object({
              Status: z.string().optional().default('In Transit'),
              StatusCode: z.string().optional(),
              StatusLocation: z.string().optional().default(''),
              Instructions: z.string().optional().default(''),
              StatusDateTime: z.string().optional(),
            })
            .optional(),
          ExpectedDeliveryDate: z.string().nullable().optional(),
          Scans: z
            .array(
              z.object({
                ScanDetail: z.object({
                  Scan: z.string().optional().default('Update'),
                  ScanType: z.string().optional(),
                  ScannedLocation: z.string().optional().default(''),
                  Instructions: z.string().optional().default(''),
                  ScanDateTime: z.string().optional().default(''),
                }),
              })
            )
            .optional()
            .default([]),
        }),
      })
    )
    .default([]),
});

const delhiveryPackingSlipResponseSchema = z.object({
  packages: z
    .array(
      z.object({
        wbn: z.string(),
        oid: z.string().optional().default(''),
        name: z.string().optional().default(''),
        address: z.string().optional().default(''),
        pin: z.union([z.string(), z.number()]).optional(),
        destination_city: z.string().optional().default(''),
        sort_code: z.string().optional().default(''),
        pt: z.string().optional().default('Pre-paid'),
        cod: z.union([z.string(), z.number()]).optional().default(0),
        cl: z.string().optional().default('KurtiKatha'),
        origin: z.string().optional().default('Kolkata'),
        barcode: z.string().optional(),
      })
    )
    .default([]),
});

export interface PincodeServiceability {
  pincode: string;
  serviceable: boolean;
  prepaid: boolean;
  cod: boolean;
  pickup: boolean;
  isOda: boolean;
  city: string;
  stateCode: string;
  estimatedDays: string;
  reason?: string;
}

export interface DelhiveryRateResult {
  carrierFeePaise: number;
  customerShippingPaise: number;
  freeShippingApplied: boolean;
  mode: 'EXPRESS' | 'SURFACE';
}

export type NormalizedOrderStatus =
  | 'MANIFESTED'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'RTO_INITIATED'
  | 'RTO_DELIVERED';

export class DelhiveryError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'DelhiveryError';
    this.statusCode = statusCode;
  }
}

export function getDelhiveryBaseUrl(): string {
  return env.DELHIVERY_ENV === 'production'
    ? 'https://track.delhivery.com'
    : 'https://staging-express.delhivery.com';
}

/**
 * Strips characters disallowed by Delhivery manifestation API (&, #, %, ;, \)
 * and collapses whitespace.
 */
export function sanitizeDelhiveryString(value: string, maxLength = 200): string {
  return value
    .replace(/[&#%;\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Maps Delhivery scan status strings into normalized KurtiKatha order statuses.
 */
export function mapDelhiveryStatusToOrderStatus(rawStatus: string): NormalizedOrderStatus {
  const s = rawStatus.trim().toLowerCase();
  if (s.includes('rto') && (s.includes('deliver') || s.includes('dto'))) {
    return 'RTO_DELIVERED';
  }
  if (s.includes('rto') || s.includes('return')) {
    return 'RTO_INITIATED';
  }
  if (s.includes('deliver')) {
    return 'DELIVERED';
  }
  if (s.includes('dispatched') || s.includes('out for delivery')) {
    return 'OUT_FOR_DELIVERY';
  }
  if (s.includes('transit') || s.includes('pending') || s.includes('reached')) {
    return 'IN_TRANSIT';
  }
  return 'MANIFESTED';
}

/**
 * Checks 6-digit Indian pincode serviceability via Delhivery B2C API with 24h Redis caching.
 */
export async function checkPincodeServiceability(rawPincode: string): Promise<PincodeServiceability> {
  const parsedPin = indianPincodeSchema.safeParse(rawPincode);
  if (!parsedPin.success) {
    throw new DelhiveryError(parsedPin.error.issues[0]?.message || 'Invalid pincode', 400);
  }

  const pincode = parsedPin.data;
  const cacheKey = `kk:delhivery:pin:${pincode}`;

  try {
    const cached = await redis.get<PincodeServiceability>(cacheKey);
    if (cached && typeof cached.serviceable === 'boolean') {
      return cached;
    }
  } catch (err) {
    logger.warn({ err, pincode }, 'Redis pincode cache read failed; querying Delhivery directly');
  }

  const url = `${getDelhiveryBaseUrl()}/c/api/pin-codes/json/?filter_codes=${encodeURIComponent(pincode)}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Token ${env.DELHIVERY_API_TOKEN}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
  } catch (err) {
    logger.error({ err, pincode }, 'Delhivery pincode API network/timeout error');
    throw new DelhiveryError(
      'Unable to reach courier serviceability service right now. Please try again shortly.',
      504
    );
  }

  if (!response.ok) {
    logger.error({ status: response.status, pincode }, 'Delhivery pincode API returned non-200');
    throw new DelhiveryError(
      'Courier serviceability check is temporarily unavailable. Please try again shortly.',
      502
    );
  }

  const json: unknown = await response.json().catch(() => null);
  const parsed = delhiveryPincodeResponseSchema.safeParse(json);
  if (!parsed.success) {
    logger.error({ issues: parsed.error.issues, pincode }, 'Unexpected Delhivery pincode payload');
    throw new DelhiveryError('Invalid response received from courier service.', 502);
  }

  const entry = parsed.data.delivery_codes[0]?.postal_code;
  if (!entry) {
    const notServiceable: PincodeServiceability = {
      pincode,
      serviceable: false,
      prepaid: false,
      cod: false,
      pickup: false,
      isOda: false,
      city: '',
      stateCode: '',
      estimatedDays: '',
      reason: 'Currently non-serviceable (NSZ) by Delhivery',
    };

    try {
      await redis.set(cacheKey, notServiceable, { ex: PINCODE_CACHE_TTL_SECONDS });
    } catch (err) {
      logger.warn({ err, pincode }, 'Redis pincode cache write failed');
    }

    return notServiceable;
  }

  const remarks = entry.remarks.trim().toUpperCase();
  const isNsz = remarks.includes('NSZ');
  const prepaid = !isNsz && entry.pre_paid.toUpperCase() === 'Y';
  const cod = !isNsz && entry.cash.toUpperCase() === 'Y';
  const pickup = !isNsz && entry.pickup.toUpperCase() === 'Y';
  const isOda = entry.is_oda.toUpperCase() === 'Y';
  const serviceable = prepaid || cod;

  const result: PincodeServiceability = {
    pincode,
    serviceable,
    prepaid,
    cod,
    pickup,
    isOda,
    city: entry.city || entry.district || '',
    stateCode: entry.state_code || '',
    estimatedDays: serviceable ? (isOda ? '5-7 business days' : '3-5 business days') : '',
    reason: serviceable ? undefined : 'Pincode not serviceable for delivery',
  };

  try {
    await redis.set(cacheKey, result, { ex: PINCODE_CACHE_TTL_SECONDS });
  } catch (err) {
    logger.warn({ err, pincode }, 'Redis pincode cache write failed');
  }

  return result;
}

/**
 * Server-side Delhivery invoice/charges calculation cached 6h per (d_pin, 500g bucket, mode).
 * Free shipping rule (>= ₹999 subtotal) enforced strictly on the server.
 */
export async function calculateDelhiveryShippingRate(params: {
  destinationPincode: string;
  totalWeightGrams: number;
  subtotalPaise: number;
  mode?: 'EXPRESS' | 'SURFACE';
}): Promise<DelhiveryRateResult> {
  const mode = params.mode ?? 'EXPRESS';
  const freeShippingApplied = params.subtotalPaise >= FREE_SHIPPING_THRESHOLD_PAISE;
  if (freeShippingApplied) {
    return {
      carrierFeePaise: 0,
      customerShippingPaise: 0,
      freeShippingApplied: true,
      mode,
    };
  }

  const parsedPin = indianPincodeSchema.safeParse(params.destinationPincode);
  if (!parsedPin.success) {
    throw new DelhiveryError('Invalid destination pincode', 400);
  }

  const weightBucket = Math.max(500, Math.ceil(params.totalWeightGrams / 500) * 500);
  const md = mode === 'EXPRESS' ? 'E' : 'S';
  const cacheKey = `kk:delhivery:rate:${parsedPin.data}:${weightBucket}:${md}`;

  try {
    const cachedPaise = await redis.get<number>(cacheKey);
    if (typeof cachedPaise === 'number' && cachedPaise > 0) {
      return {
        carrierFeePaise: cachedPaise,
        customerShippingPaise: cachedPaise,
        freeShippingApplied: false,
        mode,
      };
    }
  } catch (err) {
    logger.warn({ err, cacheKey }, 'Redis rate cache read failed');
  }

  const query = new URLSearchParams({
    md,
    cgm: String(weightBucket),
    o_pin: env.DELHIVERY_ORIGIN_PINCODE,
    d_pin: parsedPin.data,
    ss: 'Delivered',
  });

  const url = `${getDelhiveryBaseUrl()}/api/kinko/v1/invoice/charges/.json?${query.toString()}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Token ${env.DELHIVERY_API_TOKEN}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
  } catch (err) {
    logger.error({ err, pincode: parsedPin.data }, 'Delhivery rate API timeout/network failure');
    throw new DelhiveryError('Unable to fetch shipping charges from Delhivery.', 504);
  }

  if (!response.ok) {
    logger.error({ status: response.status, pincode: parsedPin.data }, 'Delhivery rate API error');
    throw new DelhiveryError('Shipping rate calculation temporarily unavailable.', 502);
  }

  const json: unknown = await response.json().catch(() => null);
  const parsed = delhiveryRateResponseSchema.safeParse(json);
  if (!parsed.success) {
    logger.error({ issues: parsed.error.issues }, 'Invalid Delhivery rate payload');
    throw new DelhiveryError('Invalid shipping quote received from courier.', 502);
  }

  const feePaise = Math.max(0, Math.round(parsed.data[0]!.total_amount * 100));
  try {
    await redis.set(cacheKey, feePaise, { ex: RATE_CACHE_TTL_SECONDS });
  } catch (err) {
    logger.warn({ err, cacheKey }, 'Redis rate cache write failed');
  }

  return {
    carrierFeePaise: feePaise,
    customerShippingPaise: feePaise,
    freeShippingApplied: false,
    mode,
  };
}

export interface ManifestShipmentInput {
  orderNumber: string;
  invoiceNumber: string;
  paymentMode: 'Pre-paid' | 'COD' | 'Pickup';
  codAmountRupees: number;
  totalAmountRupees: number;
  hsnCode: string;
  weightGrams: number;
  quantity: number;
  productDesc: string;
  shippingMode: 'EXPRESS' | 'SURFACE';
  customerName: string;
  customerPhone: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
}

/**
 * Manifests a forward shipment or reverse pickup via Delhivery CMU create endpoint.
 */
export async function manifestDelhiveryShipment(input: ManifestShipmentInput): Promise<{
  waybill: string;
  rawStatus: string;
}> {
  const shipmentPayload = {
    shipments: [
      {
        name: sanitizeDelhiveryString(input.customerName, 80),
        add: sanitizeDelhiveryString(input.addressLine, 180),
        pin: input.pincode,
        city: sanitizeDelhiveryString(input.city, 60),
        state: sanitizeDelhiveryString(input.state, 60),
        country: 'India',
        phone: sanitizeDelhiveryString(input.customerPhone, 15),
        order: input.orderNumber,
        payment_mode: input.paymentMode,
        return_pin: env.DELHIVERY_ORIGIN_PINCODE,
        return_city: 'Kolkata',
        return_phone: '8697449885',
        return_add: sanitizeDelhiveryString(env.STORE_REGISTERED_ADDRESS, 180),
        return_state: 'West Bengal',
        return_country: 'India',
        products_desc: sanitizeDelhiveryString(input.productDesc, 150),
        hsn_code: input.hsnCode,
        cod_amount: input.paymentMode === 'COD' ? String(input.codAmountRupees) : '0',
        order_date: new Date().toISOString().slice(0, 10),
        total_amount: String(input.totalAmountRupees),
        seller_add: sanitizeDelhiveryString(env.STORE_REGISTERED_ADDRESS, 180),
        seller_name: sanitizeDelhiveryString(env.STORE_LEGAL_NAME, 80),
        seller_inv: sanitizeDelhiveryString(input.invoiceNumber, 32),
        seller_gst_tin: env.STORE_GSTIN,
        quantity: String(input.quantity),
        waybill: '',
        shipment_width: '25',
        shipment_height: '5',
        weight: String(Math.max(50, input.weightGrams)),
        shipping_mode: input.shippingMode === 'EXPRESS' ? 'Express' : 'Surface',
        address_type: 'home',
      },
    ],
    pickup_location: {
      name: env.DELHIVERY_PICKUP_WAREHOUSE,
    },
  };

  const body = new URLSearchParams({
    format: 'json',
    data: JSON.stringify(shipmentPayload),
  });

  const url = `${getDelhiveryBaseUrl()}/api/cmu/create.json`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Token ${env.DELHIVERY_API_TOKEN}`,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
  } catch (err) {
    logger.error({ err, orderNumber: input.orderNumber }, 'Delhivery CMU manifestation network error');
    throw new DelhiveryError('Courier manifestation request timed out.', 504);
  }

  const json: unknown = await response.json().catch(() => null);
  const parsed = delhiveryManifestResponseSchema.safeParse(json);

  if (!response.ok || !parsed.success || parsed.data.packages.length === 0) {
    logger.error(
      { status: response.status, orderNumber: input.orderNumber, rmk: parsed.success ? parsed.data.rmk : undefined },
      'Delhivery manifestation failed'
    );
    throw new DelhiveryError(
      (parsed.success && parsed.data.rmk) || 'Failed to generate Delhivery AWB waybill.',
      502
    );
  }

  const pkg = parsed.data.packages[0]!;
  return {
    waybill: pkg.waybill,
    rawStatus: pkg.status,
  };
}

/**
 * Fetches live package tracking scans from Delhivery by AWB waybill.
 */
export async function fetchDelhiveryTracking(waybill: string): Promise<{
  carrierStatus: string;
  normalizedStatus: NormalizedOrderStatus;
  estimatedDelivery: Date | null;
  scans: TrackingScan[];
}> {
  const cleanWaybill = sanitizeDelhiveryString(waybill, 64);
  const url = `${getDelhiveryBaseUrl()}/api/v1/packages/json/?waybill=${encodeURIComponent(cleanWaybill)}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Token ${env.DELHIVERY_API_TOKEN}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
  } catch (err) {
    logger.error({ err, waybill: cleanWaybill }, 'Delhivery tracking fetch timeout/error');
    throw new DelhiveryError('Unable to fetch live Delhivery tracking right now.', 504);
  }

  if (!response.ok) {
    throw new DelhiveryError('Delhivery tracking endpoint returned an error.', 502);
  }

  const json: unknown = await response.json().catch(() => null);
  const parsed = delhiveryTrackingResponseSchema.safeParse(json);
  if (!parsed.success || parsed.data.ShipmentData.length === 0) {
    throw new DelhiveryError('Tracking details not yet available for this waybill.', 404);
  }

  const shipment = parsed.data.ShipmentData[0]!.Shipment;
  const carrierStatus = shipment.Status?.Status || 'Manifested';
  const normalizedStatus = mapDelhiveryStatusToOrderStatus(carrierStatus);

  const estimatedDelivery = shipment.ExpectedDeliveryDate
    ? new Date(shipment.ExpectedDeliveryDate)
    : null;

  const scans: TrackingScan[] = shipment.Scans.map((s) => ({
    status: s.ScanDetail.Scan,
    statusCode: s.ScanDetail.ScanType,
    location: s.ScanDetail.ScannedLocation,
    instructions: s.ScanDetail.Instructions,
    timestamp: s.ScanDetail.ScanDateTime || new Date().toISOString(),
  }));

  return {
    carrierStatus,
    normalizedStatus,
    estimatedDelivery:
      estimatedDelivery && !Number.isNaN(estimatedDelivery.getTime()) ? estimatedDelivery : null,
    scans,
  };
}

/**
 * Fetches Delhivery packing slip JSON for printable A6 shipping label.
 */
export async function fetchDelhiveryPackingSlip(waybill: string) {
  const cleanWaybill = sanitizeDelhiveryString(waybill, 64);
  const url = `${getDelhiveryBaseUrl()}/api/p/packing_slip?wbns=${encodeURIComponent(cleanWaybill)}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Token ${env.DELHIVERY_API_TOKEN}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
  } catch {
    throw new DelhiveryError('Packing slip fetch from Delhivery timed out.', 504);
  }

  if (!response.ok) {
    throw new DelhiveryError('Delhivery packing slip API returned an error.', 502);
  }

  const json: unknown = await response.json().catch(() => null);
  const parsed = delhiveryPackingSlipResponseSchema.safeParse(json);
  if (!parsed.success || parsed.data.packages.length === 0) {
    throw new DelhiveryError('Packing slip data not returned by Delhivery.', 404);
  }

  return parsed.data.packages[0]!;
}
