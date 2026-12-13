import type { CustomerPortalUrl, PayInvoicePortalUrl } from '@solvimon/solvimon-types';
import type { PayInvoiceConfiguration } from './PayInvoice.types';
import type { EntryBaseProps } from '@/types/EntryBaseProps';

export type SolvimonPayInvoiceEntryProps = EntryBaseProps<
    CustomerPortalUrl | PayInvoicePortalUrl
> & {
    /**
     * Which invoice to pay. A `CUSTOMER` portal_url pays the invoice named here; a `PAY_INVOICE`
     * portal_url pays its own invoice, and needs no configuration.
     */
    configuration?: Partial<PayInvoiceConfiguration>;
};
