import type { Invoice } from '@solvimon/solvimon-types';

// Plain strings, because the installed types list neither EXTERNAL nor EXTERNAL_CREDIT.
const CREDIT_INVOICE_TYPES: readonly string[] = ['CREDIT', 'ONE_OFF_CREDIT', 'EXTERNAL_CREDIT'];
const EXTERNAL_INVOICE_TYPES: readonly string[] = ['EXTERNAL', 'EXTERNAL_CREDIT'];

export const isCreditInvoice = (invoice: Pick<Invoice, 'type'>): boolean =>
    CREDIT_INVOICE_TYPES.includes(invoice.type);

export const isExternalInvoice = (invoice: Pick<Invoice, 'type'>): boolean =>
    EXTERNAL_INVOICE_TYPES.includes(invoice.type);

// The API has no PDF of its own for an external invoice, only the original file if one was uploaded.
export const isInvoiceDownloadable = (
    invoice: Pick<Invoice, 'type'> & {
        external?: { document_id?: string | null } | null;
    },
): boolean => !isExternalInvoice(invoice) || !!invoice.external?.document_id;

export const isInvoicePaid = (invoice: Pick<Invoice, 'paid' | 'payment_status'>): boolean =>
    !!invoice.paid || invoice.payment_status === 'PAID' || invoice.payment_status === 'OVERPAID';

/**
 * Mirrors what the API accepts for a payment: it refuses any invoice that is not FINAL, one with
 * nothing left open, and an external one. A draft that is on hold is therefore never payable either.
 */
export const isInvoicePayable = (
    invoice: Pick<Invoice, 'status' | 'type' | 'open_invoice_amount' | 'paid' | 'payment_status'>,
): boolean =>
    invoice.status === 'FINAL' &&
    !isCreditInvoice(invoice) &&
    !isExternalInvoice(invoice) &&
    !isInvoicePaid(invoice) &&
    Number(invoice.open_invoice_amount?.quantity ?? 0) > 0;

/** The invoice's own dates are set in the timezone it was issued in, which the customer's can drift from. */
export const getInvoiceTimezone = (invoice: Pick<Invoice, 'timezone' | 'customer'>): string =>
    invoice.timezone || invoice.customer.timezone;

/**
 * For library components that date an invoice in `invoice.customer.timezone`: hands them the
 * invoice's own timezone there, so every date on one invoice agrees.
 */
export const withInvoiceTimezone = <T extends Pick<Invoice, 'timezone' | 'customer'>>(
    invoice: T,
): T => ({
    ...invoice,
    customer: { ...invoice.customer, timezone: getInvoiceTimezone(invoice) },
});
