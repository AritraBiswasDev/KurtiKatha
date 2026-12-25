// Pure server-side Indian GST Engine (integer paise only, zero floating-point drift)

export interface IndianStateInfo {
  code: string;
  name: string;
}

/**
 * Canonical 36 Indian States & Union Territories mapped to official 2-digit GST codes.
 */
export const INDIAN_STATES: readonly IndianStateInfo[] = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
] as const;

export const INDIAN_STATE_MAP: ReadonlyMap<string, IndianStateInfo> = new Map(
  INDIAN_STATES.map((s) => [s.code, s])
);

export type GstSupplyType = 'INTRA_STATE' | 'INTER_STATE';

export interface GstLineInput {
  productId: string;
  variantId: string;
  title: string;
  size: string;
  hsnCode: string;
  unitPricePaise: number;
  weightGrams: number;
  quantity: number;
}

export interface GstLineComputed extends GstLineInput {
  gstRateBps: 500 | 1200;
  lineTotalPaise: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
}

export interface GstOrderSummary {
  placeOfSupplyStateCode: string;
  placeOfSupplyStateName: string;
  supplyType: GstSupplyType;
  items: GstLineComputed[];
  subtotalPaise: number;
  taxableSubtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  shippingPaise: number;
  shippingGstRateBps: 500 | 1200;
  shippingTaxablePaise: number;
  shippingCgstPaise: number;
  shippingSgstPaise: number;
  shippingIgstPaise: number;
  totalPaise: number;
  totalTaxPaise: number;
  totalWeightGrams: number;
  hsnSummary: Array<{
    hsnCode: string;
    description: string;
    gstRateBps: number;
    taxableValuePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    totalTaxPaise: number;
    totalValuePaise: number;
  }>;
}

export function isValidGstStateCode(stateCode: string): boolean {
  return INDIAN_STATE_MAP.has(stateCode);
}

export function getStateNameByCode(stateCode: string): string {
  const found = INDIAN_STATE_MAP.get(stateCode);
  if (!found) {
    throw new Error(`Invalid Indian GST state code: ${stateCode}`);
  }
  return found.name;
}

export function determineSupplyType(sellerStateCode: string, buyerStateCode: string): GstSupplyType {
  if (!isValidGstStateCode(sellerStateCode)) {
    throw new Error(`Invalid seller GST state code: ${sellerStateCode}`);
  }
  if (!isValidGstStateCode(buyerStateCode)) {
    throw new Error(`Invalid buyer GST state code: ${buyerStateCode}`);
  }
  return sellerStateCode === buyerStateCode ? 'INTRA_STATE' : 'INTER_STATE';
}

/**
 * Determines 5% (500 bps) vs 12% (1200 bps) apparel GST slab from GST-inclusive unit MRP.
 * Back-calculates 5% taxable value: if <= thresholdPaise (₹1,000 -> inclusive ₹1,050), applies 5%.
 */
export function determineApparelGstRateBps(
  unitMrpPaise: number,
  thresholdPaise = 100_000
): 500 | 1200 {
  if (!Number.isInteger(unitMrpPaise) || unitMrpPaise <= 0) {
    throw new Error('Unit MRP in paise must be a positive integer');
  }
  const taxableAt5Pct = Math.round(unitMrpPaise / 1.05);
  return taxableAt5Pct <= thresholdPaise ? 500 : 1200;
}

/**
 * Splits a GST-inclusive integer paise amount into exact integer taxable + CGST/SGST or IGST
 * guaranteeing: taxableValuePaise + cgstPaise + sgstPaise + igstPaise === inclusiveTotalPaise.
 */
export function splitInclusiveTaxPaise(
  inclusiveTotalPaise: number,
  gstRateBps: 500 | 1200,
  supplyType: GstSupplyType
): {
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
} {
  if (!Number.isInteger(inclusiveTotalPaise) || inclusiveTotalPaise < 0) {
    throw new Error('Inclusive total paise must be a non-negative integer');
  }
  if (inclusiveTotalPaise === 0) {
    return {
      taxableValuePaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0,
    };
  }

  const taxableValuePaise = Math.round((inclusiveTotalPaise * 10_000) / (10_000 + gstRateBps));
  const totalTaxPaise = inclusiveTotalPaise - taxableValuePaise;

  if (supplyType === 'INTRA_STATE') {
    const cgstPaise = Math.floor(totalTaxPaise / 2);
    const sgstPaise = totalTaxPaise - cgstPaise;
    return {
      taxableValuePaise,
      cgstPaise,
      sgstPaise,
      igstPaise: 0,
      totalTaxPaise,
    };
  }

  return {
    taxableValuePaise,
    cgstPaise: 0,
    sgstPaise: 0,
    igstPaise: totalTaxPaise,
    totalTaxPaise,
  };
}

/**
 * Full order GST calculation (lines + composite-supply shipping SAC 996812 + HSN summary).
 */
export function calculateOrderGst(params: {
  items: GstLineInput[];
  shippingPaise: number;
  buyerStateCode: string;
  sellerStateCode?: string;
  apparelThresholdPaise?: number;
}): GstOrderSummary {
  const sellerStateCode = params.sellerStateCode ?? '19';
  const thresholdPaise = params.apparelThresholdPaise ?? 100_000;

  if (params.items.length === 0) {
    throw new Error('Order must contain at least one item');
  }

  const supplyType = determineSupplyType(sellerStateCode, params.buyerStateCode);
  const placeOfSupplyStateName = getStateNameByCode(params.buyerStateCode);

  let subtotalPaise = 0;
  let taxableSubtotalPaise = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;
  let totalWeightGrams = 0;
  let highestGstRateBps: 500 | 1200 = 500;

  const hsnBucketMap = new Map<
    string,
    {
      hsnCode: string;
      description: string;
      gstRateBps: number;
      taxableValuePaise: number;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      totalTaxPaise: number;
      totalValuePaise: number;
    }
  >();

  const computedItems: GstLineComputed[] = params.items.map((item) => {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new Error(`Invalid quantity for ${item.title}`);
    }

    const gstRateBps = determineApparelGstRateBps(item.unitPricePaise, thresholdPaise);
    if (gstRateBps > highestGstRateBps) {
      highestGstRateBps = gstRateBps;
    }

    const lineTotalPaise = item.unitPricePaise * item.quantity;
    const split = splitInclusiveTaxPaise(lineTotalPaise, gstRateBps, supplyType);

    subtotalPaise += lineTotalPaise;
    taxableSubtotalPaise += split.taxableValuePaise;
    cgstPaise += split.cgstPaise;
    sgstPaise += split.sgstPaise;
    igstPaise += split.igstPaise;
    totalWeightGrams += item.weightGrams * item.quantity;

    const bucketKey = `${item.hsnCode}:${gstRateBps}`;
    const existingBucket = hsnBucketMap.get(bucketKey) ?? {
      hsnCode: item.hsnCode,
      description: 'Women Ethnic Apparel (Kurtis)',
      gstRateBps,
      taxableValuePaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0,
      totalValuePaise: 0,
    };

    existingBucket.taxableValuePaise += split.taxableValuePaise;
    existingBucket.cgstPaise += split.cgstPaise;
    existingBucket.sgstPaise += split.sgstPaise;
    existingBucket.igstPaise += split.igstPaise;
    existingBucket.totalTaxPaise += split.totalTaxPaise;
    existingBucket.totalValuePaise += lineTotalPaise;
    hsnBucketMap.set(bucketKey, existingBucket);

    return {
      ...item,
      gstRateBps,
      lineTotalPaise,
      taxableValuePaise: split.taxableValuePaise,
      cgstPaise: split.cgstPaise,
      sgstPaise: split.sgstPaise,
      igstPaise: split.igstPaise,
      totalTaxPaise: split.totalTaxPaise,
    };
  });

  // Shipping GST follows composite supply principle (highest item GST rate, SAC 996812)
  const shippingSplit = splitInclusiveTaxPaise(
    params.shippingPaise,
    highestGstRateBps,
    supplyType
  );

  if (params.shippingPaise > 0) {
    const shipKey = `996812:${highestGstRateBps}`;
    hsnBucketMap.set(shipKey, {
      hsnCode: '996812',
      description: 'Courier & Delivery Charges',
      gstRateBps: highestGstRateBps,
      taxableValuePaise: shippingSplit.taxableValuePaise,
      cgstPaise: shippingSplit.cgstPaise,
      sgstPaise: shippingSplit.sgstPaise,
      igstPaise: shippingSplit.igstPaise,
      totalTaxPaise: shippingSplit.totalTaxPaise,
      totalValuePaise: params.shippingPaise,
    });
  }

  const totalPaise = subtotalPaise + params.shippingPaise;
  const totalTaxPaise =
    cgstPaise +
    sgstPaise +
    igstPaise +
    shippingSplit.cgstPaise +
    shippingSplit.sgstPaise +
    shippingSplit.igstPaise;

  return {
    placeOfSupplyStateCode: params.buyerStateCode,
    placeOfSupplyStateName,
    supplyType,
    items: computedItems,
    subtotalPaise,
    taxableSubtotalPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    shippingPaise: params.shippingPaise,
    shippingGstRateBps: highestGstRateBps,
    shippingTaxablePaise: shippingSplit.taxableValuePaise,
    shippingCgstPaise: shippingSplit.cgstPaise,
    shippingSgstPaise: shippingSplit.sgstPaise,
    shippingIgstPaise: shippingSplit.igstPaise,
    totalPaise,
    totalTaxPaise,
    totalWeightGrams,
    hsnSummary: Array.from(hsnBucketMap.values()),
  };
}

/**
 * Returns Indian Financial Year code in Asia/Kolkata timezone (e.g., "26-27" for Apr 1 2026 - Mar 31 2027).
 */
export function getIndianFinancialYear(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);

  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;

  const yyStart = String(startYear % 100).padStart(2, '0');
  const yyEnd = String(endYear % 100).padStart(2, '0');
  return `${yyStart}-${yyEnd}`;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n]!;
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t]!;
}

function numberToIndianWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];

  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1_000);
  const hundred = Math.floor((n % 1_000) / 100);
  const remainder = n % 100;

  if (crore > 0) parts.push(`${numberToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (remainder > 0) parts.push(twoDigitsToWords(remainder));

  return parts.join(' ');
}

export function paiseToIndianWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const remPaise = paise % 100;
  if (remPaise > 0) {
    return `Rupees ${numberToIndianWords(rupees)} and ${twoDigitsToWords(remPaise)} Paise Only`;
  }
  return `Rupees ${numberToIndianWords(rupees)} Only`;
}
