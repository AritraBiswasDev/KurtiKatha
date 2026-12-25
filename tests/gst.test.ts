import { describe, expect, it } from 'vitest';
import {
  INDIAN_STATES,
  calculateOrderGst,
  determineApparelGstRateBps,
  determineSupplyType,
  isValidGstStateCode,
  paiseToIndianWords,
  splitInclusiveTaxPaise,
} from '@/lib/gst';

describe('Indian GST Engine (src/lib/gst.ts)', () => {
  it('contains all 36 canonical Indian States/UTs and rejects invalid codes', () => {
    expect(INDIAN_STATES).toHaveLength(36);
    expect(isValidGstStateCode('19')).toBe(true); // West Bengal
    expect(isValidGstStateCode('27')).toBe(true); // Maharashtra
    expect(isValidGstStateCode('38')).toBe(true); // Ladakh
    expect(isValidGstStateCode('00')).toBe(false);
    expect(isValidGstStateCode('99')).toBe(false);
  });

  it('assigns 5% GST (500 bps) for ₹999 and ₹1,050 inclusive MRP', () => {
    expect(determineApparelGstRateBps(99_900)).toBe(500);
    expect(determineApparelGstRateBps(105_000)).toBe(500);
  });

  it('assigns 12% GST (1200 bps) for ₹1,051 and ₹1,499 inclusive MRP', () => {
    expect(determineApparelGstRateBps(105_100)).toBe(1200);
    expect(determineApparelGstRateBps(149_900)).toBe(1200);
  });

  it('splits INTRA_STATE GST into CGST + SGST and INTER_STATE into IGST', () => {
    expect(determineSupplyType('19', '19')).toBe('INTRA_STATE');
    expect(determineSupplyType('19', '27')).toBe('INTER_STATE');

    const intra = splitInclusiveTaxPaise(99_900, 500, 'INTRA_STATE');
    expect(intra.igstPaise).toBe(0);
    expect(intra.cgstPaise + intra.sgstPaise).toBe(intra.totalTaxPaise);
    expect(intra.taxableValuePaise + intra.cgstPaise + intra.sgstPaise).toBe(99_900);

    const inter = splitInclusiveTaxPaise(149_900, 1200, 'INTER_STATE');
    expect(inter.cgstPaise).toBe(0);
    expect(inter.sgstPaise).toBe(0);
    expect(inter.igstPaise).toBe(inter.totalTaxPaise);
    expect(inter.taxableValuePaise + inter.igstPaise).toBe(149_900);
  });

  it('guarantees zero 1-paisa rounding drift across arbitrary inclusive amounts', () => {
    const sampleAmounts = [101, 79_900, 84_933, 99_900, 105_000, 105_100, 149_900, 249_999];
    for (const amount of sampleAmounts) {
      for (const rate of [500, 1200] as const) {
        for (const supply of ['INTRA_STATE', 'INTER_STATE'] as const) {
          const split = splitInclusiveTaxPaise(amount, rate, supply);
          expect(
            split.taxableValuePaise + split.cgstPaise + split.sgstPaise + split.igstPaise
          ).toBe(amount);
        }
      }
    }
  });

  it('calculates mixed-slab carts and applies highest item GST slab (12%) to shipping SAC 996812', () => {
    const summary = calculateOrderGst({
      buyerStateCode: '27', // Maharashtra -> Inter-State from WB (19)
      sellerStateCode: '19',
      shippingPaise: 7_900, // ₹79 shipping
      items: [
        {
          productId: 'p1',
          variantId: 'v1',
          title: 'Cotton Kurti 5%',
          size: 'M',
          hsnCode: '6206',
          unitPricePaise: 99_900,
          weightGrams: 300,
          quantity: 1,
        },
        {
          productId: 'p2',
          variantId: 'v2',
          title: 'Festive Silk Kurti 12%',
          size: 'L',
          hsnCode: '6206',
          unitPricePaise: 149_900,
          weightGrams: 450,
          quantity: 1,
        },
      ],
    });

    expect(summary.supplyType).toBe('INTER_STATE');
    expect(summary.items[0]!.gstRateBps).toBe(500);
    expect(summary.items[1]!.gstRateBps).toBe(1200);
    expect(summary.shippingGstRateBps).toBe(1200); // Composite supply highest slab
    expect(summary.shippingTaxablePaise + summary.shippingIgstPaise).toBe(7_900);
    expect(summary.subtotalPaise).toBe(249_800);
    expect(summary.totalPaise).toBe(257_700);
    expect(summary.hsnSummary).toHaveLength(3); // 6206@5%, 6206@12%, 996812@12%
  });

  it('converts integer paise to Indian currency words accurately', () => {
    expect(paiseToIndianWords(149_900)).toBe('Rupees One Thousand Four Hundred Ninety Nine Only');
    expect(paiseToIndianWords(250_050)).toBe(
      'Rupees Two Thousand Five Hundred and Fifty Paise Only'
    );
  });
});
