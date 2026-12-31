import type { CustomerPortalUrl, PayInvoicePortalUrl } from '@solvimon/solvimon-types';
import type { PayInvoiceConfiguration } from './PayInvoice.types';
import type { EntryBaseProps } from '@/types/EntryBaseProps';

export type SolvimonPayInvoiceEntryProps =
    | (EntryBaseProps<CustomerPortalUrl> & { configuration: PayInvoiceConfiguration })
    | (EntryBaseProps<PayInvoicePortalUrl> & {
          /** Ignored: the portal_url names its own invoice. */
          configuration?: Partial<PayInvoiceConfiguration>;
      });
