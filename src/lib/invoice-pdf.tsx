import React from 'react';
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer';
import type {
  InvoiceBuyerSnapshot,
  InvoiceHsnSummaryRow,
  InvoiceSellerSnapshot,
  InvoiceTotalsSnapshot,
} from '@/db/schema';

export interface InvoicePdfInput {
  invoiceNumber: string;
  issuedAt: Date;
  orderNumber: string;
  paymentMethod: 'RAZORPAY' | 'COD';
  seller: InvoiceSellerSnapshot;
  buyer: InvoiceBuyerSnapshot;
  items: Array<{
    titleSnapshot: string;
    sizeSnapshot: string;
    hsnCodeSnapshot: string;
    quantity: number;
    unitPricePaiseSnapshot: number;
    taxableValuePaise: number;
    gstRateBps: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    lineTotalPaise: number;
  }>;
  hsnSummary: InvoiceHsnSummaryRow[];
  totals: InvoiceTotalsSnapshot;
}

function fmtRs(paise: number): string {
  return `Rs. ${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtIstDate(d: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

const styles = StyleSheet.create({
  page: {
    padding: 28,
    fontSize: 8.5,
    fontFamily: 'Helvetica',
    color: '#1C1917',
    backgroundColor: '#FFFFFF',
  },
  headerBand: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1.5,
    borderBottomColor: '#8B1E24',
    paddingBottom: 10,
    marginBottom: 12,
  },
  brandTitle: {
    fontSize: 18,
    fontFamily: 'Helvetica-Bold',
    color: '#8B1E24',
  },
  taxInvoiceBadge: {
    fontSize: 13,
    fontFamily: 'Helvetica-Bold',
    color: '#1C1917',
    textAlign: 'right',
  },
  metaText: {
    fontSize: 8,
    color: '#57534E',
    marginTop: 2,
  },
  twoCol: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  box: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#E7DFD1',
    borderRadius: 4,
    padding: 8,
    backgroundColor: '#FAF6ED',
  },
  boxLabel: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: '#8B1E24',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  bold: {
    fontFamily: 'Helvetica-Bold',
  },
  table: {
    borderWidth: 1,
    borderColor: '#D6CFC2',
    marginBottom: 12,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#F5EFE4',
    borderBottomWidth: 1,
    borderBottomColor: '#D6CFC2',
    paddingVertical: 5,
    paddingHorizontal: 4,
    fontFamily: 'Helvetica-Bold',
    fontSize: 7.2,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.75,
    borderBottomColor: '#EFE9DD',
    paddingVertical: 5,
    paddingHorizontal: 4,
    fontSize: 7.5,
  },
  colItem: { width: '24%' },
  colHsn: { width: '8%', textAlign: 'center' },
  colQty: { width: '6%', textAlign: 'center' },
  colMrp: { width: '10%', textAlign: 'right' },
  colTaxable: { width: '12%', textAlign: 'right' },
  colRate: { width: '7%', textAlign: 'center' },
  colTax: { width: '10%', textAlign: 'right' },
  colTotal: { width: '13%', textAlign: 'right' },
  totalsWrapper: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
    marginBottom: 12,
  },
  wordsBox: {
    flex: 1.2,
    borderWidth: 1,
    borderColor: '#E7DFD1',
    padding: 8,
    borderRadius: 4,
    justifyContent: 'center',
  },
  summaryBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#D6CFC2',
    padding: 8,
    borderRadius: 4,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  grandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#8B1E24',
    paddingTop: 4,
    marginTop: 4,
    fontFamily: 'Helvetica-Bold',
    fontSize: 10,
    color: '#8B1E24',
  },
  footer: {
    marginTop: 18,
    borderTopWidth: 0.75,
    borderTopColor: '#D6CFC2',
    paddingTop: 8,
    textAlign: 'center',
    fontSize: 7.5,
    color: '#78716C',
  },
});

function TaxInvoiceDocument({ data }: { data: InvoicePdfInput }) {
  const shippingRatePct = data.hsnSummary.find((h) => h.hsnCode === '996812')?.gstRateBps ?? 500;

  return (
    <Document title={`Tax Invoice ${data.invoiceNumber}`} author={data.seller.legalName}>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.headerBand}>
          <View>
            <Text style={styles.brandTitle}>{data.seller.legalName}</Text>
            <Text style={styles.metaText}>{data.seller.registeredAddress}</Text>
            <Text style={styles.metaText}>
              GSTIN: {data.seller.gstin} | State: {data.seller.stateName} ({data.seller.stateCode})
            </Text>
          </View>
          <View>
            <Text style={styles.taxInvoiceBadge}>TAX INVOICE</Text>
            <Text style={[styles.metaText, { textAlign: 'right' }]}>
              Invoice No: {data.invoiceNumber}
            </Text>
            <Text style={[styles.metaText, { textAlign: 'right' }]}>
              Date (IST): {fmtIstDate(data.issuedAt)}
            </Text>
            <Text style={[styles.metaText, { textAlign: 'right' }]}>
              Order No: {data.orderNumber} ({data.paymentMethod})
            </Text>
          </View>
        </View>

        {/* Buyer & Place of Supply */}
        <View style={styles.twoCol}>
          <View style={styles.box}>
            <Text style={styles.boxLabel}>Billed & Shipped To</Text>
            <Text style={styles.bold}>{data.buyer.name}</Text>
            <Text>{data.buyer.shippingAddress.line1}</Text>
            {data.buyer.shippingAddress.line2 ? (
              <Text>{data.buyer.shippingAddress.line2}</Text>
            ) : null}
            <Text>
              {data.buyer.shippingAddress.city}, {data.buyer.shippingAddress.state} -{' '}
              {data.buyer.shippingAddress.pincode}
            </Text>
            <Text>Phone: {data.buyer.phone}</Text>
          </View>

          <View style={styles.box}>
            <Text style={styles.boxLabel}>GST Supply Details</Text>
            <Text>
              Place of Supply: {data.buyer.placeOfSupplyStateName} (
              {data.buyer.placeOfSupplyStateCode})
            </Text>
            <Text>
              Supply Type:{' '}
              {data.buyer.supplyType === 'INTRA_STATE'
                ? 'Intra-State (CGST + SGST)'
                : 'Inter-State (IGST)'}
            </Text>
            <Text>Reverse Charge Applicable: No</Text>
            <Text>Currency: INR</Text>
          </View>
        </View>

        {/* Itemized Table */}
        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={styles.colItem}>Item & Size</Text>
            <Text style={styles.colHsn}>HSN/SAC</Text>
            <Text style={styles.colQty}>Qty</Text>
            <Text style={styles.colMrp}>Unit MRP</Text>
            <Text style={styles.colTaxable}>Taxable</Text>
            <Text style={styles.colRate}>GST</Text>
            <Text style={styles.colTax}>CGST</Text>
            <Text style={styles.colTax}>SGST/IGST</Text>
            <Text style={styles.colTotal}>Total</Text>
          </View>

          {data.items.map((item, idx) => (
            <View key={idx} style={styles.tableRow}>
              <Text style={styles.colItem}>
                {item.titleSnapshot} (Size {item.sizeSnapshot})
              </Text>
              <Text style={styles.colHsn}>{item.hsnCodeSnapshot}</Text>
              <Text style={styles.colQty}>{item.quantity}</Text>
              <Text style={styles.colMrp}>{fmtRs(item.unitPricePaiseSnapshot)}</Text>
              <Text style={styles.colTaxable}>{fmtRs(item.taxableValuePaise)}</Text>
              <Text style={styles.colRate}>{(item.gstRateBps / 100).toFixed(0)}%</Text>
              <Text style={styles.colTax}>{fmtRs(item.cgstPaise)}</Text>
              <Text style={styles.colTax}>
                {data.buyer.supplyType === 'INTRA_STATE'
                  ? fmtRs(item.sgstPaise)
                  : fmtRs(item.igstPaise)}
              </Text>
              <Text style={styles.colTotal}>{fmtRs(item.lineTotalPaise)}</Text>
            </View>
          ))}

          {data.totals.shippingPaise > 0 && (
            <View style={styles.tableRow}>
              <Text style={styles.colItem}>Delhivery Courier & Handling Charges</Text>
              <Text style={styles.colHsn}>996812</Text>
              <Text style={styles.colQty}>1</Text>
              <Text style={styles.colMrp}>{fmtRs(data.totals.shippingPaise)}</Text>
              <Text style={styles.colTaxable}>{fmtRs(data.totals.shippingTaxablePaise)}</Text>
              <Text style={styles.colRate}>{(shippingRatePct / 100).toFixed(0)}%</Text>
              <Text style={styles.colTax}>{fmtRs(data.totals.shippingCgstPaise)}</Text>
              <Text style={styles.colTax}>
                {data.buyer.supplyType === 'INTRA_STATE'
                  ? fmtRs(data.totals.shippingSgstPaise)
                  : fmtRs(data.totals.shippingIgstPaise)}
              </Text>
              <Text style={styles.colTotal}>{fmtRs(data.totals.shippingPaise)}</Text>
            </View>
          )}
        </View>

        {/* HSN-wise Tax Summary Table */}
        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={{ width: '18%' }}>HSN / SAC</Text>
            <Text style={{ width: '24%' }}>Description</Text>
            <Text style={{ width: '10%', textAlign: 'center' }}>GST %</Text>
            <Text style={{ width: '16%', textAlign: 'right' }}>Taxable Val</Text>
            <Text style={{ width: '11%', textAlign: 'right' }}>CGST</Text>
            <Text style={{ width: '11%', textAlign: 'right' }}>SGST</Text>
            <Text style={{ width: '10%', textAlign: 'right' }}>IGST</Text>
          </View>
          {data.hsnSummary.map((row, idx) => (
            <View key={idx} style={styles.tableRow}>
              <Text style={{ width: '18%' }}>{row.hsnCode}</Text>
              <Text style={{ width: '24%' }}>{row.description}</Text>
              <Text style={{ width: '10%', textAlign: 'center' }}>
                {(row.gstRateBps / 100).toFixed(0)}%
              </Text>
              <Text style={{ width: '16%', textAlign: 'right' }}>{fmtRs(row.taxableValuePaise)}</Text>
              <Text style={{ width: '11%', textAlign: 'right' }}>{fmtRs(row.cgstPaise)}</Text>
              <Text style={{ width: '11%', textAlign: 'right' }}>{fmtRs(row.sgstPaise)}</Text>
              <Text style={{ width: '10%', textAlign: 'right' }}>{fmtRs(row.igstPaise)}</Text>
            </View>
          ))}
        </View>

        {/* Totals & Amount in Words */}
        <View style={styles.totalsWrapper}>
          <View style={styles.wordsBox}>
            <Text style={styles.boxLabel}>Total Invoice Value (in Words)</Text>
            <Text style={styles.bold}>{data.totals.amountInWords}</Text>
          </View>

          <View style={styles.summaryBox}>
            <View style={styles.summaryRow}>
              <Text>Total Taxable Value</Text>
              <Text>
                {fmtRs(data.totals.taxableSubtotalPaise + data.totals.shippingTaxablePaise)}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text>Total CGST</Text>
              <Text>{fmtRs(data.totals.cgstPaise + data.totals.shippingCgstPaise)}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text>Total SGST</Text>
              <Text>{fmtRs(data.totals.sgstPaise + data.totals.shippingSgstPaise)}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text>Total IGST</Text>
              <Text>{fmtRs(data.totals.igstPaise + data.totals.shippingIgstPaise)}</Text>
            </View>
            <View style={styles.grandRow}>
              <Text>Grand Total (INR)</Text>
              <Text>{fmtRs(data.totals.grandTotalPaise)}</Text>
            </View>
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text>
            Computer-generated tax invoice; no physical signature required.
          </Text>
          <Text style={{ marginTop: 2 }}>
            Thank you for shopping handcrafted Indian ethnic wear with {data.seller.legalName}.
          </Text>
        </View>
      </Page>
    </Document>
  );
}

export async function renderInvoicePdfBuffer(data: InvoicePdfInput): Promise<Buffer> {
  const pdfBuffer = await renderToBuffer(<TaxInvoiceDocument data={data} />);
  return Buffer.from(pdfBuffer);
}
