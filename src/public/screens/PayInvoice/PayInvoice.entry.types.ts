import type { CustomerPortalUrl, PayInvoicePortalUrl } from '@solvimon/solvimon-types';
import type { PayInvoiceConfiguration } from './PayInvoice.types';
import type { EntryBaseProps } from '@/types/EntryBaseProps';
import type { InvoicePortalUrl } from '@/types/portalObject';

export type SolvimonPayInvoiceEntryProps =
    | (EntryBaseProps<CustomerPortalUrl> & { configuration: PayInvoiceConfiguration })
    | (EntryBaseProps<PayInvoicePortalUrl | InvoicePortalUrl> & {
          /** Ignored: the portal_url names its own invoice. */
          configuration?: Partial<PayInvoiceConfiguration>;
      });
