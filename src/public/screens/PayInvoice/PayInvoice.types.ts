import type {
    Amount,
    Invoice,
    Payment,
    PaymentMethod,
    PaymentMethodOptionsResponse,
} from '@solvimon/solvimon-types';
import type { BaseScreenProps } from '@/public/screens/types';

export interface PayInvoiceConfiguration {
    /**
     * The ID of the invoice to render.
     */
    invoiceId: Invoice['id'];
}

export interface PayInvoiceProps extends BaseScreenProps {
    invoice?: Invoice;
    paymentMethodOptions?: PaymentMethodOptionsResponse;
    /** The scope left out options the API offered, so an empty list is not the gateway's doing. */
    hasOptionsHiddenByScope?: boolean;
    /** The customer's stored methods; those this invoice can be charged to are offered first. */
    paymentMethods?: PaymentMethod[];
    /**
     * The stored methods could not be read. Offering only the form would ask a customer who has a
     * card stored to type another one in.
     */
    hasPaymentMethodsError?: boolean;
    paymentAttempts?: Payment[];
    countryCode?: string;
    amount?: Amount;
    downloadService?: (invoice: Pick<Invoice, 'id' | 'invoice_number'>) => Promise<void>;
    /** Loads the invoice and its payments again, so a paid invoice reads as paid. */
    refresh?: () => Promise<unknown>;
    configuration: PayInvoiceConfiguration;
}
