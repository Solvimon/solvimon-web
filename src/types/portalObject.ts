import type { PayInvoicePortalUrl, PortalUrl } from '@solvimon/solvimon-types';
import type { CheckoutSessionPortalObject } from '@/types/checkoutSession';

/** Every portal object an element can be given. */
export type PortalObject = PortalUrl | PayInvoicePortalUrl | CheckoutSessionPortalObject;
