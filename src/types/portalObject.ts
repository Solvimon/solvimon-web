import type { PayInvoicePortalUrl, PortalUrl } from '@solvimon/solvimon-types';
import type { CheckoutSessionPortalObject } from '@/types/checkoutSession';

/** A portal_url for viewing and paying one invoice, with the same scope as a `PAY_INVOICE` one. */
export interface InvoicePortalUrl extends Omit<PayInvoicePortalUrl, 'type'> {
    type: 'INVOICE';
}

/** Every portal object an element can be given. */
export type PortalObject =
    | PortalUrl
    | PayInvoicePortalUrl
    | InvoicePortalUrl
    | CheckoutSessionPortalObject;
