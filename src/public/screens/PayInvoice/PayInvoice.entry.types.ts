import type { CustomerPortalUrl, PayInvoicePortalUrl } from '@solvimon/solvimon-types';
import type { PayInvoiceConfiguration } from './PayInvoice.types';
import type { EntryBaseProps } from '@/types/EntryBaseProps';

export type SolvimonPayInvoiceEntryProps = EntryBaseProps<
    CustomerPortalUrl | PayInvoicePortalUrl
> & {
    /** Required for a `CUSTOMER` portal_url. Ignored for a `PAY_INVOICE` one, which names its invoice. */
    configuration?: Partial<PayInvoiceConfiguration>;
};
